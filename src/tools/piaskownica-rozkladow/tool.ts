/**
 * Narzędzie „Piaskownica rozkładów”: wybór rozkładu z części 3, suwaki parametrów z opisem słownym,
 * płaski wykres (SVG skalowany do szerokości ekranu) — krzywa / szanse teoretyczne i histogram próby z ziarnem,
 * średnia i odchylenie z próby obok teoretycznych, wzory słowne z podstawionymi liczbami, odnośniki do lekcji.
 * Widok budowany przez h() i textContent — żadnego innerHTML z danymi.
 */
import './style.css';
import { Disposer, h, setChildren, uid } from '../../engine/dom';
import { fmtCount, fmtInt, fmtPct } from '../../engine/format';
import { niceTicks } from '../../engine/scales';
import type { Distribution, DistributionId } from '../../stats/dist';
import type { Tool, ToolContext } from '../types';
import {
  DEFAULT_ID,
  DEFAULT_N,
  DEFAULT_SEED,
  SAMPLE_SIZES,
  SANDBOX_IDS,
  SKIPPED_ENTRIES,
  buildDistribution,
  catalogEntry,
  compareMean,
  defaultParams,
  fmtSmart,
  formulaText,
  isSandboxId,
  normalizeParams,
  paramHint,
  parseSeed,
  plotData,
  sampleFormulas,
  sampleSummary,
  theoryMoments,
  drawSample,
  type PlotData,
  type SampleSummary,
} from './model';

/** Lekcje o wartości oczekiwanej, wariancji i prawie wielkich liczb oraz mapa rozkładów. */
const BASICS: ReadonlyArray<{ id: string; why: string }> = [
  { id: '2.9', why: 'wartość oczekiwana' },
  { id: '2.10', why: 'wariancja zmiennej losowej' },
  { id: '1.4', why: 'odchylenie z próby' },
  { id: '2.14', why: 'dlaczego średnia z próby zbliża się do teoretycznej' },
  { id: '3.19', why: 'mapa pokrewieństw rozkładów' },
];

const SVG_NS = 'http://www.w3.org/2000/svg';
function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, ...kids: Array<SVGElement | string>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const kid of kids) el.append(kid);
  return el;
}

let clipCounter = 0;

function mount(el: HTMLElement, ctx: ToolContext): () => void {
  const disposer = new Disposer();
  let id: DistributionId = ctx.arg && isSandboxId(ctx.arg) ? ctx.arg : DEFAULT_ID;
  let params = defaultParams(id);
  let n = DEFAULT_N;
  let seed = DEFAULT_SEED;
  let lastPlot: { plot: PlotData; mean: number; sample: SampleSummary } | null = null;

  const lessonLink = (lessonId: string, label?: string): HTMLElement => {
    const text = label ?? `${lessonId} ${ctx.lessonTitle(lessonId) ?? ''}`.trim();
    if (!ctx.lessonAvailable(lessonId)) return h('span', { class: 'pr-ref pr-ref-off' }, text);
    return h(
      'a',
      {
        class: 'pr-ref',
        href: `#/lekcja/${lessonId}`,
        onclick: (e: MouseEvent) => {
          e.preventDefault();
          ctx.navigate(`#/lekcja/${lessonId}`);
        },
      },
      text,
    );
  };

  // ── wybór rozkładu ──
  const selectId = uid('pr-dist');
  const select = h(
    'select',
    { id: selectId, class: 'pr-select' },
    (['discrete', 'continuous'] as const).map((kind) =>
      h(
        'optgroup',
        { label: kind === 'discrete' ? 'Dyskretne (wyniki policzalne)' : 'Ciągłe (pomiary)' },
        SANDBOX_IDS.filter((d) => catalogEntry(d).kind === kind).map((d) => {
          const e = catalogEntry(d);
          return h('option', { value: d, selected: d === id }, `${e.name} (${e.englishName}) — lekcja ${e.lesson}`);
        }),
      ),
    ),
  );
  const aboutBox = h('div', { class: 'pr-about' });
  const paramsBox = h('div', { class: 'pr-params' });

  // ── próba ──
  const nId = uid('pr-n');
  const nSelect = h(
    'select',
    { id: nId, class: 'pr-select pr-select-n' },
    SAMPLE_SIZES.map((v) => h('option', { value: String(v), selected: v === n }, fmtInt(v))),
  );
  const seedId = uid('pr-seed');
  const seedInput = h('input', {
    id: seedId,
    class: 'pr-input pr-seed',
    type: 'text',
    inputmode: 'numeric',
    autocomplete: 'off',
    value: String(seed),
  });
  const seedMsg = h('p', { class: 'pr-muted', 'aria-live': 'polite' });

  const chartBox = h('div', { class: 'pr-chart' });
  const chartNotes = h('div', { class: 'pr-notes' });
  const theoryBox = h('div', { class: 'pr-card pr-card-theory' });
  const sampleBox = h('div', { class: 'pr-card pr-card-sample' });
  const compareBox = h('div', { class: 'pr-compare', 'aria-live': 'polite' });
  const errorBox = h('p', { class: 'pr-error', role: 'alert' });

  // ── suwaki ──
  type ParamControl = { range: HTMLInputElement; out: HTMLElement };
  let controls: Record<string, ParamControl> = {};

  function setParam(key: string, value: number): void {
    params = normalizeParams(id, { ...params, [key]: value }, key);
    syncControls();
    update();
  }

  function buildParams(): void {
    controls = {};
    const entry = catalogEntry(id);
    const rows = entry.parameters.map((p) => {
      const rid = uid('pr-p');
      const hid = uid('pr-h');
      const out = h('output', { class: 'pr-val', for: rid });
      const range = h('input', {
        id: rid,
        class: 'pr-range',
        type: 'range',
        min: String(p.min),
        max: String(p.max),
        step: String(p.step),
        value: String(params[p.key]),
        'aria-describedby': hid,
        oninput: () => setParam(p.key, Number(range.value)),
      });
      controls[p.key] = { range, out };
      const stepBtn = (dir: -1 | 1): HTMLButtonElement =>
        h(
          'button',
          {
            class: 'pr-btn pr-step',
            type: 'button',
            'aria-label': `${dir < 0 ? 'Zmniejsz' : 'Zwiększ'}: ${p.label}`,
            onclick: () => setParam(p.key, params[p.key] + dir * p.step),
          },
          dir < 0 ? '−' : '+',
        );
      return h(
        'div',
        { class: 'pr-param' },
        h('div', { class: 'pr-param-head' }, h('label', { for: rid, class: 'pr-label' }, p.label), out),
        h('div', { class: 'pr-param-row' }, stepBtn(-1), range, stepBtn(1)),
        h('p', { id: hid, class: 'pr-hint' }, paramHint(id, p.key)),
      );
    });
    setChildren(paramsBox, rows);
    syncControls();
  }

  function syncControls(): void {
    for (const [key, c] of Object.entries(controls)) {
      c.range.value = String(params[key]);
      c.out.textContent = fmtSmart(params[key]);
    }
  }

  function renderAbout(): void {
    const e = catalogEntry(id);
    setChildren(
      aboutBox,
      h('p', { class: 'pr-mech' }, h('strong', null, 'Skąd się bierze: '), e.mechanism),
      h('p', { class: 'pr-mech' }, h('strong', null, 'W Stacji: '), e.telemetry),
      h('p', { class: 'pr-mech' }, h('strong', null, 'Wprowadza go lekcja: '), lessonLink(e.lesson)),
    );
  }

  // ── wykres ──
  function renderChart(): void {
    if (!lastPlot) return;
    const { plot, mean, sample } = lastPlot;
    const W = Math.max(260, Math.floor(chartBox.clientWidth || 340));
    const H = W < 520 ? 230 : 300;
    const m = { l: 46, r: 12, t: 12, b: 34 };
    const iw = W - m.l - m.r;
    const ih = H - m.t - m.b;
    const x = (v: number): number => m.l + ((v - plotLo(plot)) / (plotHi(plot) - plotLo(plot))) * iw;
    const y = (v: number): number => m.t + ih - (Math.min(v, plot.yTop) / plot.yTop) * ih;
    const clipId = `pr-clip-${++clipCounter}`;
    const svg = s('svg', {
      class: 'pr-svg',
      width: W,
      height: H,
      viewBox: `0 0 ${W} ${H}`,
      role: 'img',
      'aria-label': `Wykres: ${plot.kind === 'discrete' ? 'szanse teoretyczne (niebieskie punkty)' : 'gęstość teoretyczna (niebieska krzywa)'} i histogram próby ${fmtInt(sample.n)} wartości (pomarańczowe słupki)`,
    });
    svg.append(s('defs', {}, s('clipPath', { id: clipId }, s('rect', { x: m.l, y: m.t, width: iw, height: ih }))));

    // siatka i oś y
    const yTicks = niceTicks(0, plot.yTop, 4);
    for (const t of yTicks) {
      svg.append(s('line', { class: 'pr-grid', x1: m.l, x2: m.l + iw, y1: y(t), y2: y(t) }));
      svg.append(s('text', { class: 'pr-tick', x: m.l - 6, y: y(t) + 4, 'text-anchor': 'end' }, fmtSmart(t)));
    }
    // oś x
    let xTicks = niceTicks(plotLo(plot), plotHi(plot), Math.max(3, Math.floor(iw / 70)));
    if (plot.kind === 'discrete') xTicks = xTicks.filter((t) => Number.isInteger(t));
    svg.append(s('line', { class: 'pr-axis', x1: m.l, x2: m.l + iw, y1: m.t + ih, y2: m.t + ih }));
    for (const t of xTicks) {
      svg.append(s('line', { class: 'pr-axis', x1: x(t), x2: x(t), y1: m.t + ih, y2: m.t + ih + 5 }));
      svg.append(s('text', { class: 'pr-tick', x: x(t), y: m.t + ih + 18, 'text-anchor': 'middle' }, fmtSmart(t)));
    }

    const g = s('g', { 'clip-path': `url(#${clipId})` });
    // histogram próby
    for (const b of plot.bins) {
      if (b.observed <= 0) continue;
      const x0 = x(b.x0);
      const x1 = x(b.x1);
      const gap = plot.kind === 'discrete' && x1 - x0 > 4 ? 1 : 0;
      g.append(s('rect', { class: 'pr-bar', x: x0 + gap, y: y(b.observed), width: Math.max(0.5, x1 - x0 - 2 * gap), height: m.t + ih - y(b.observed) }));
    }
    // teoria
    if (plot.kind === 'continuous') {
      const d = plot.curve.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.x).toFixed(1)},${y(p.y).toFixed(1)}`).join('');
      g.append(s('path', { class: 'pr-curve', d }));
    } else if (plot.groupWidth === 1) {
      const r = Math.max(2, Math.min(5, (iw / plot.bins.length) * 0.3));
      for (const p of plot.curve) {
        g.append(s('line', { class: 'pr-stem', x1: x(p.x), x2: x(p.x), y1: m.t + ih, y2: y(p.y) }));
        g.append(s('circle', { class: 'pr-dot', cx: x(p.x), cy: y(p.y), r }));
      }
    } else {
      const d = plot.bins.map((b, i) => `${i === 0 ? 'M' : 'L'}${x(b.x0).toFixed(1)},${y(b.theory).toFixed(1)}H${x(b.x1).toFixed(1)}`).join('');
      g.append(s('path', { class: 'pr-curve', d }));
    }
    // średnie
    const vline = (v: number, cls: string): void => {
      if (Number.isFinite(v) && v >= plotLo(plot) && v <= plotHi(plot)) {
        g.append(s('line', { class: cls, x1: x(v), x2: x(v), y1: m.t, y2: m.t + ih }));
      }
    };
    vline(mean, 'pr-mean-theory');
    vline(sample.mean, 'pr-mean-sample');
    svg.append(g);
    setChildren(chartBox, svg);
  }

  const plotLo = (p: PlotData): number => (p.kind === 'discrete' ? p.lo - 0.5 : p.lo);
  const plotHi = (p: PlotData): number => (p.kind === 'discrete' ? p.hi + 0.5 : p.hi);

  function line(text: string, cls = 'pr-formula'): HTMLElement {
    return h('p', { class: cls }, text);
  }

  function renderNotes(dist: Distribution, plot: PlotData, sample: SampleSummary): void {
    const notes: string[] = [];
    const out = plot.outsideLow + plot.outsideHigh;
    if (out > 0) {
      notes.push(`${fmtCount(out, 'wartość', 'wartości', 'wartości')} z próby (${fmtPct(out / sample.n, 1)}) leży poza oknem wykresu — histogram jej nie pokazuje, ale średnia i odchylenie ją liczą.`);
    }
    if (plot.groupWidth > 1) {
      notes.push(`Wartości jest dużo, więc jeden słupek łączy ${fmtInt(plot.groupWidth)} sąsiednich liczb; wysokość to średnia szansa na jedną z nich.`);
    }
    if (plot.clipped) notes.push('Gęstość rośnie bez końca przy brzegu — krzywa jest ucięta u góry wykresu.');
    const yWhat =
      dist.kind === 'discrete'
        ? 'Oś pionowa: szansa jednej wartości (funkcja prawdopodobieństwa, probability mass function) i odsetek tej wartości w próbie.'
        : 'Oś pionowa: gęstość (probability density function) — pole pod krzywą nad odcinkiem to szansa wyniku z tego odcinka. Histogram jest przeskalowany tak samo: pole słupka = odsetek próby.';
    setChildren(
      chartNotes,
      h(
        'ul',
        { class: 'pr-legend' },
        h('li', null, h('span', { class: 'pr-key pr-key-theory', 'aria-hidden': 'true' }), dist.kind === 'discrete' ? 'teoria: szansa każdej wartości' : 'teoria: krzywa gęstości'),
        h('li', null, h('span', { class: 'pr-key pr-key-sample', 'aria-hidden': 'true' }), `próba: histogram ${fmtInt(sample.n)} wartości`),
        h('li', null, h('span', { class: 'pr-key pr-key-mtheory', 'aria-hidden': 'true' }), 'linia przerywana niebieska: wartość oczekiwana'),
        h('li', null, h('span', { class: 'pr-key pr-key-msample', 'aria-hidden': 'true' }), 'linia przerywana pomarańczowa: średnia z próby'),
      ),
      line(yWhat, 'pr-muted'),
      notes.map((t) => line(t, 'pr-muted')),
    );
  }

  function update(): void {
    const built = buildDistribution(id, params);
    if (!built.ok) {
      errorBox.textContent = `Tych parametrów nie da się użyć: ${built.error}`;
      errorBox.hidden = false;
      return;
    }
    errorBox.hidden = true;
    const dist = built.dist;
    const xs = drawSample(dist, n, seed);
    const sample = sampleSummary(xs);
    const plot = plotData(dist, xs);
    const theory = theoryMoments(id, params);
    lastPlot = { plot, mean: theory.mean.value, sample };
    renderChart();
    renderNotes(dist, plot, sample);

    setChildren(
      theoryBox,
      h('h3', { class: 'pr-sub' }, 'Teoria (z parametrów)'),
      line(formulaText(theory.mean)),
      line(formulaText(theory.variance)),
      line(formulaText(theory.sd)),
      line('Wartość oczekiwana (expected value) to średnia „w długim biegu”; odchylenie standardowe (standard deviation) mówi, jak daleko od niej typowo leżą wyniki.', 'pr-muted'),
    );
    const sf = sampleFormulas(sample);
    setChildren(
      sampleBox,
      h('h3', { class: 'pr-sub' }, `Próba (n = ${fmtInt(sample.n)}, ziarno ${fmtInt(seed)})`),
      line(sf.mean),
      line(sf.sd),
      line(`Najmniejsza wartość w próbie: ${fmtSmart(sample.min)}, największa: ${fmtSmart(sample.max)}. W odchyleniu dzielimy przez n − 1, bo średnią też wzięliśmy z tej samej próby.`, 'pr-muted'),
    );
    const cmp = compareMean(sample, theory.mean.value, theory.sd.value);
    setChildren(compareBox, cmp.seText ? line(cmp.seText) : null, line(cmp.verdict, 'pr-verdict'));
  }

  // ── nasłuchy ──
  disposer.listen(select, 'change', () => {
    if (!isSandboxId(select.value)) return;
    id = select.value;
    params = defaultParams(id);
    buildParams();
    renderAbout();
    update();
  });
  disposer.listen(nSelect, 'change', () => {
    n = Number(nSelect.value);
    update();
  });
  const applySeed = (): void => {
    const v = parseSeed(seedInput.value);
    if (v === null) {
      seedMsg.textContent = 'Ziarno to liczba całkowita ≥ 0 (same cyfry).';
      return;
    }
    seedMsg.textContent = '';
    seed = v;
    update();
  };
  disposer.listen(seedInput, 'change', applySeed);
  disposer.listen(seedInput, 'keydown', (e: KeyboardEvent) => {
    if (e.key === 'Enter') applySeed();
  });
  const nextSeedBtn = h('button', { class: 'pr-btn', type: 'button' }, 'Następne ziarno');
  disposer.listen(nextSeedBtn, 'click', () => {
    seed += 1;
    seedInput.value = String(seed);
    seedMsg.textContent = '';
    update();
  });

  let raf = 0;
  if (typeof ResizeObserver !== 'undefined') {
    let lastW = 0;
    const ro = new ResizeObserver(() => {
      const w = Math.floor(chartBox.clientWidth);
      if (w === lastW) return;
      lastW = w;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(renderChart);
    });
    ro.observe(chartBox);
    disposer.add(() => ro.disconnect());
  }
  disposer.add(() => cancelAnimationFrame(raf));

  // ── szkielet ──
  const root = h(
    'div',
    { class: 'pr' },
    h('h2', { class: 'pr-title' }, 'Piaskownica rozkładów'),
    h(
      'p',
      { class: 'pr-lead' },
      'Wybierz rozkład (distribution), ustaw suwaki i porównaj teorię z losową próbą. Ta sama liczba w polu „ziarno” (seed) zawsze daje tę samą próbę.',
    ),
    h(
      'section',
      { class: 'pr-panel' },
      h('label', { for: selectId, class: 'pr-sub' }, 'Rozkład'),
      select,
      aboutBox,
    ),
    h('section', { class: 'pr-panel' }, h('h3', { class: 'pr-sub' }, 'Parametry'), paramsBox),
    h(
      'section',
      { class: 'pr-panel' },
      h('h3', { class: 'pr-sub' }, 'Losowanie próby'),
      h(
        'div',
        { class: 'pr-row' },
        h('div', { class: 'pr-field' }, h('label', { for: nId, class: 'pr-label' }, 'Liczba wartości n'), nSelect),
        h('div', { class: 'pr-field' }, h('label', { for: seedId, class: 'pr-label' }, 'Ziarno'), h('div', { class: 'pr-row pr-row-tight' }, seedInput, nextSeedBtn)),
      ),
      seedMsg,
    ),
    errorBox,
    h('section', { class: 'pr-panel pr-panel-chart' }, h('h3', { class: 'pr-sub' }, 'Wykres: teoria i próba'), chartBox, chartNotes),
    h('section', { class: 'pr-panel' }, h('div', { class: 'pr-cards' }, theoryBox, sampleBox), compareBox),
    h(
      'section',
      { class: 'pr-panel' },
      h('h3', { class: 'pr-sub' }, 'Gdzie się tego uczyć'),
      h('ul', { class: 'pr-links' }, BASICS.map((b) => h('li', null, lessonLink(b.id), ` — ${b.why}`))),
      h(
        'p',
        { class: 'pr-muted' },
        'Rozkłady o złożonych parametrach mają własne sceny w lekcjach: ',
        SKIPPED_ENTRIES.flatMap((e, i) => [i > 0 ? ', ' : '', lessonLink(e.lesson, `${e.name} (${e.lesson})`)]),
        '.',
      ),
    ),
  );
  errorBox.hidden = true;
  setChildren(el, root);
  buildParams();
  renderAbout();
  update();

  return () => {
    disposer.dispose();
    lastPlot = null;
    setChildren(el);
  };
}

const tool: Tool = {
  id: 'piaskownica-rozkladow',
  title: 'Piaskownica rozkładów',
  summary: 'Dowolny rozkład z suwakami i losowaniem prób.',
  mount,
};

export default tool;

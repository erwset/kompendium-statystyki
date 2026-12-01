/**
 * Narzędzie „Laboratorium samplera”: schematy próbkowania z części 5 na populacji 4 000 sesji Stacji.
 * Jedno losowanie: oszacowanie obok prawdy z całej populacji (z wzorami słownymi). „Powtórz 200 razy”:
 * histogram oszacowań, obciążenie, błąd standardowy, pokrycie przedziałów i porównanie wszystkich schematów.
 * Widok budowany przez h() i textContent — żadnego innerHTML z danymi. Obliczenia w model.ts.
 */
import './style.css';
import { Disposer, h, setChildren, uid } from '../../engine/dom';
import { fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import { niceTicks } from '../../engine/scales';
import type { Tool, ToolContext } from '../types';
import {
  DEFAULT_DRAW_SEED,
  DEFAULT_N,
  DEFAULT_POP_SEED,
  HARDWARE_NAMES,
  LEVEL,
  MAX_SEED,
  METRICS,
  N_PLAYERS,
  REPS,
  SAMPLE_SIZES,
  SCHEMES,
  SESSIONS_PER_PLAYER,
  commonRange,
  compareSchemes,
  drawOnce,
  drawPopulation,
  drawRng,
  fmtDiff,
  fmtValue,
  histogram,
  isBiased,
  isSchemeId,
  metricInfo,
  metricValues,
  middleRange,
  parseSeed,
  populationTruth,
  schemeInfo,
  summaryWords,
  type Estimate,
  type MetricId,
  type Population,
  type RepeatSummary,
  type SchemeId,
} from './model';

/** Lekcje do przeczytania: część 5 (próbkowanie) i podstawy wnioskowania z części 6. */
const LESSONS: ReadonlyArray<{ id: string; why: string }> = [
  { id: '5.1', why: 'populacja, próba i operat (lista, z której losujemy)' },
  { id: '5.2', why: 'błąd losowy kontra obciążenie' },
  { id: '5.3', why: 'prosta próba losowa i poprawka dla populacji skończonej' },
  { id: '5.4', why: 'próbkowanie systematyczne i pułapka rytmu' },
  { id: '5.5', why: 'próbkowanie procentowe — losowa liczebność' },
  { id: '5.6', why: 'na jakim poziomie losować: sesje czy gracze' },
  { id: '5.7', why: 'warstwy i przydział Neymana' },
  { id: '5.8', why: 'próba grupowa i efekt schematu' },
  { id: '5.9', why: 'nierówne szanse i wagi' },
  { id: '6.1', why: `rozkład wyników z prób — to, co rysuje „powtórz ${fmtInt(REPS)} razy”` },
  { id: '6.2', why: 'błąd standardowy' },
  { id: '6.5', why: 'co znaczy przedział ufności i jego pokrycie' },
];

/** Jaką środkową część oszacowań rysuje kreska w porównaniu schematów. */
const MIDDLE = 0.95;

const SVG_NS = 'http://www.w3.org/2000/svg';
function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, ...kids: Array<SVGElement | string>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const kid of kids) el.append(kid);
  return el;
}

/** Krótka etykieta osi: ms z jednym miejscem albo procent. */
function tickLabel(metric: MetricId, x: number): string {
  return metricInfo(metric).unit === 'ms' ? fmtNum(x, 2) : fmtPct(x, x !== 0 && Math.abs(x) < 0.1 ? 1 : 0);
}

function mount(el: HTMLElement, ctx: ToolContext): () => void {
  const disposer = new Disposer();
  let metric: MetricId = 'frame';
  let scheme: SchemeId = ctx.arg && isSchemeId(ctx.arg) ? ctx.arg : 'srs';
  let n: number = DEFAULT_N;
  let popSeed = DEFAULT_POP_SEED;
  let drawSeed = DEFAULT_DRAW_SEED;
  let pop: Population = drawPopulation(popSeed);
  let repeatOn = false;
  let compared: RepeatSummary[] | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const lessonLink = (lessonId: string, label?: string): HTMLElement => {
    const text = label ?? `${lessonId} ${ctx.lessonTitle(lessonId) ?? ''}`.trim();
    if (!ctx.lessonAvailable(lessonId)) return h('span', { class: 'ls-ref ls-ref-off' }, text);
    return h(
      'a',
      {
        class: 'ls-ref',
        href: `#/lekcja/${lessonId}`,
        onclick: (e: MouseEvent) => {
          e.preventDefault();
          ctx.navigate(`#/lekcja/${lessonId}`);
        },
      },
      text,
    );
  };

  // ── ustawienia ──
  const field = (label: string, control: HTMLElement, id: string): HTMLElement =>
    h('div', { class: 'ls-field' }, h('label', { class: 'ls-label', for: id }, label), control);

  const metricId = uid('ls-metric');
  const metricSelect = h(
    'select',
    { id: metricId, class: 'ls-select' },
    METRICS.map((m) => h('option', { value: m.id, selected: m.id === metric }, m.name)),
  );
  const schemeId = uid('ls-scheme');
  const schemeSelect = h(
    'select',
    { id: schemeId, class: 'ls-select' },
    SCHEMES.map((sc) => h('option', { value: sc.id, selected: sc.id === scheme }, `${sc.name} (${sc.english})`)),
  );
  const nId = uid('ls-n');
  const nSelect = h(
    'select',
    { id: nId, class: 'ls-select ls-select-n' },
    SAMPLE_SIZES.map((v) => h('option', { value: String(v), selected: v === n }, fmtInt(v))),
  );
  const seedInput = (value: number, id: string): HTMLInputElement =>
    h('input', { id, class: 'ls-input ls-seed', type: 'text', inputmode: 'numeric', autocomplete: 'off', value: String(value) });
  const popSeedId = uid('ls-pseed');
  const drawSeedId = uid('ls-dseed');
  const popSeedInput = seedInput(popSeed, popSeedId);
  const drawSeedInput = seedInput(drawSeed, drawSeedId);
  const seedMsg = h('p', { class: 'ls-muted', 'aria-live': 'polite' });
  const againBtn = h('button', { type: 'button', class: 'ls-btn' }, 'Losuj ponownie (ziarno + 1)');
  const repeatBtn = h('button', { type: 'button', class: 'ls-btn ls-btn-main' }, `Powtórz ${fmtInt(REPS)} razy`);

  const popBox = h('div', { class: 'ls-panel' });
  const schemeBox = h('div', { class: 'ls-scheme-about' });
  const singleBox = h('div', { class: 'ls-panel', 'aria-live': 'polite' });
  const repeatBox = h('div', { class: 'ls-panel' });
  const compareBox = h('div', { class: 'ls-panel' });

  // ── populacja ──
  function renderPopulation(): void {
    const info = metricInfo(metric);
    const t = populationTruth(pop, metric);
    const v = metricValues(pop, metric);
    let sum = 0;
    for (let i = 0; i < v.length; i++) sum += v[i];
    const sumTxt = metric === 'crash' ? fmtInt(sum) : fmtNum(sum, 2);
    setChildren(
      popBox,
      h('h2', { class: 'ls-sub' }, 'Populacja: cała Stacja jednego dnia'),
      h(
        'p',
        { class: 'ls-mech' },
        `${fmtInt(pop.n)} sesji: ${fmtInt(N_PLAYERS)} graczy po ${fmtInt(SESSIONS_PER_PLAYER)} sesji. Lista sesji (operat, ang. sampling frame) jest posortowana po graczu. ` +
          `Sesje jednego gracza są do siebie podobne (ten sam sprzęt, ten sam styl gry). Klasy sprzętu: ` +
          HARDWARE_NAMES.map((name, k) => `${name} ${fmtInt(pop.strataSizes[k])}`).join(', ') +
          '.',
      ),
      h('p', { class: 'ls-mech' }, `Mierzymy: ${info.name.toLowerCase()} — na sesję ${info.perSession}.`),
      h(
        'p',
        { class: 'ls-formula' },
        `prawda = suma wartości wszystkich sesji / liczba sesji = ${sumTxt} / ${fmtInt(pop.n)} = `,
        h('strong', { class: 'ls-truth' }, fmtValue(metric, t.mean)),
      ),
      h(
        'p',
        { class: 'ls-muted' },
        'W klasach sprzętu: ' + HARDWARE_NAMES.map((name, k) => `${name} ${fmtValue(metric, t.stratumMeans[k])}`).join(', ') + '. W prawdziwych danych tej liczby nie znamy — tu znamy ją, więc widać, jak blisko trafia próba.',
      ),
    );
  }

  // ── jedno losowanie ──
  function intervalSvg(e: Estimate, truth: number, width: number): SVGSVGElement {
    const H = 70;
    const pad = 16;
    const lo = Math.min(e.lower, truth);
    const hi = Math.max(e.upper, truth);
    const span = hi - lo || 1;
    const a = lo - span * 0.15;
    const b = hi + span * 0.15;
    const x = (v: number) => pad + ((v - a) / (b - a)) * (width - 2 * pad);
    const svg = s('svg', { class: 'ls-svg', width, height: H, viewBox: `0 0 ${width} ${H}`, role: 'img', 'aria-label': `Przedział od ${fmtValue(metric, e.lower)} do ${fmtValue(metric, e.upper)}, prawda ${fmtValue(metric, truth)}` });
    svg.append(
      s('line', { class: 'ls-axis', x1: pad, x2: width - pad, y1: 44, y2: 44 }),
      s('line', { class: 'ls-ci', x1: x(e.lower), x2: x(e.upper), y1: 30, y2: 30 }),
      s('line', { class: 'ls-ci', x1: x(e.lower), x2: x(e.lower), y1: 24, y2: 36 }),
      s('line', { class: 'ls-ci', x1: x(e.upper), x2: x(e.upper), y1: 24, y2: 36 }),
      s('circle', { class: 'ls-est-dot', cx: x(e.mean), cy: 30, r: 6 }),
      s('line', { class: 'ls-truth-line', x1: x(truth), x2: x(truth), y1: 8, y2: 52 }),
    );
    for (const t of niceTicks(a, b, Math.max(2, Math.floor(width / 110)))) {
      svg.append(s('text', { class: 'ls-tick', x: x(t), y: 64, 'text-anchor': 'middle' }, tickLabel(metric, t)));
    }
    return svg;
  }

  function chartWidth(box: HTMLElement): number {
    return Math.max(300, Math.min(860, Math.floor((box.clientWidth || el.clientWidth || 600) - 2)));
  }

  function renderSingle(): void {
    const truth = populationTruth(pop, metric).mean;
    const e = drawOnce(pop, metric, scheme, n, drawRng(drawSeed, scheme, 0), truth);
    const info = schemeInfo(scheme);
    const chart = h('div', { class: 'ls-chart' });
    setChildren(
      singleBox,
      h('h2', { class: 'ls-sub' }, `Jedno losowanie: ${info.name.toLowerCase()}`),
      h(
        'div',
        { class: 'ls-pair' },
        h('div', { class: 'ls-num ls-num-est' }, h('span', { class: 'ls-num-label' }, `Oszacowanie z ${fmtInt(e.size)} sesji`), h('span', { class: 'ls-num-val' }, fmtValue(metric, e.mean))),
        h('div', { class: 'ls-num ls-num-truth' }, h('span', { class: 'ls-num-label' }, `Prawda z ${fmtInt(pop.n)} sesji`), h('span', { class: 'ls-num-val' }, fmtValue(metric, truth))),
      ),
      chart,
      h(
        'ul',
        { class: 'ls-legend' },
        h('li', null, h('span', { class: 'ls-key ls-key-est' }), `oszacowanie i przedział ufności ${fmtPct(LEVEL)} (ang. confidence interval)`),
        h('li', null, h('span', { class: 'ls-key ls-key-truth' }), 'prawda z całej populacji'),
      ),
      h('ol', { class: 'ls-steps' }, e.steps.map((t) => h('li', { class: 'ls-formula' }, t))),
      h(
        'p',
        { class: 'ls-muted' },
        `Jedno losowanie nic nie mówi o tym, czy schemat jest dobry: mogło się udać albo nie. Żeby to ocenić, trzeba losować wiele razy — przycisk „Powtórz ${fmtInt(REPS)} razy”.`,
      ),
    );
    chart.append(intervalSvg(e, truth, chartWidth(singleBox)));
  }

  // ── 200 powtórzeń ──
  function histogramSvg(r: RepeatSummary, truth: number, range: [number, number], width: number): SVGSVGElement {
    const H = 220;
    const left = 34;
    const right = 12;
    const top = 14;
    const bottom = 36;
    const hg = histogram(r.estimates, range[0], range[1], 24);
    const maxC = Math.max(1, ...hg.counts);
    const x = (v: number) => left + ((v - range[0]) / (range[1] - range[0])) * (width - left - right);
    const y = (c: number) => H - bottom - (c / maxC) * (H - top - bottom);
    const svg = s('svg', {
      class: 'ls-svg',
      width,
      height: H,
      viewBox: `0 0 ${width} ${H}`,
      role: 'img',
      'aria-label': `Histogram ${fmtInt(r.reps)} oszacowań; średnia ${fmtValue(metric, r.meanEstimate)}, prawda ${fmtValue(metric, truth)}`,
    });
    for (const c of niceTicks(0, maxC, 4)) {
      svg.append(s('line', { class: 'ls-gridline', x1: left, x2: width - right, y1: y(c), y2: y(c) }), s('text', { class: 'ls-tick', x: left - 6, y: y(c) + 4, 'text-anchor': 'end' }, fmtInt(c)));
    }
    hg.counts.forEach((c, k) => {
      if (c === 0) return;
      const x0 = x(hg.edges[k]);
      const x1 = x(hg.edges[k + 1]);
      svg.append(s('rect', { class: 'ls-bar', x: x0 + 0.5, y: y(c), width: Math.max(1, x1 - x0 - 1), height: H - bottom - y(c) }));
    });
    svg.append(s('line', { class: 'ls-axis', x1: left, x2: width - right, y1: H - bottom, y2: H - bottom }));
    for (const t of niceTicks(range[0], range[1], Math.max(2, Math.floor(width / 110)))) {
      svg.append(s('text', { class: 'ls-tick', x: x(t), y: H - bottom + 18, 'text-anchor': 'middle' }, tickLabel(metric, t)));
    }
    svg.append(
      s('line', { class: 'ls-truth-line', x1: x(truth), x2: x(truth), y1: top - 6, y2: H - bottom }),
      s('line', { class: 'ls-mean-line', x1: x(r.meanEstimate), x2: x(r.meanEstimate), y1: top - 6, y2: H - bottom }),
    );
    return svg;
  }

  function compareSvg(rows: RepeatSummary[], truth: number, range: [number, number], width: number): SVGSVGElement {
    const rowH = 34;
    const labelW = width < 480 ? 118 : 150;
    const top = 8;
    const H = top + rows.length * rowH + 30;
    const right = 14;
    const x = (v: number) => labelW + ((v - range[0]) / (range[1] - range[0])) * (width - labelW - right);
    const svg = s('svg', { class: 'ls-svg', width, height: H, viewBox: `0 0 ${width} ${H}`, role: 'img', 'aria-label': `Środkowe ${fmtPct(MIDDLE)} oszacowań każdego schematu na wspólnej osi z prawdą` });
    rows.forEach((r, k) => {
      const cy = top + k * rowH + rowH / 2;
      const [lo, hi] = middleRange(r.estimates, MIDDLE);
      const sel = r.scheme === scheme;
      svg.append(
        s('text', { class: sel ? 'ls-row-label ls-row-sel' : 'ls-row-label', x: 4, y: cy + 4 }, schemeInfo(r.scheme).short),
        s('line', { class: 'ls-gridline', x1: labelW, x2: width - right, y1: cy, y2: cy }),
        s('line', { class: 'ls-range', x1: x(lo), x2: x(hi), y1: cy, y2: cy }),
        s('circle', { class: 'ls-est-dot', cx: x(r.meanEstimate), cy, r: 5 }),
      );
    });
    const axisY = top + rows.length * rowH;
    svg.append(
      s('line', { class: 'ls-truth-line', x1: x(truth), x2: x(truth), y1: top, y2: axisY }),
      s('line', { class: 'ls-axis', x1: labelW, x2: width - right, y1: axisY, y2: axisY }),
    );
    for (const t of niceTicks(range[0], range[1], Math.max(2, Math.floor((width - labelW) / 100)))) {
      svg.append(s('text', { class: 'ls-tick', x: x(t), y: axisY + 18, 'text-anchor': 'middle' }, tickLabel(metric, t)));
    }
    return svg;
  }

  function renderRepeatIntro(): void {
    setChildren(
      repeatBox,
      h('h2', { class: 'ls-sub' }, `Powtórz ${fmtInt(REPS)} razy`),
      h(
        'p',
        { class: 'ls-mech' },
        `Losujemy ${fmtInt(REPS)} razy tym samym schematem i liczebnością. Wtedy widać: czy oszacowania krążą wokół prawdy (obciążenie, ang. bias), jak szeroko się rozrzucają (błąd standardowy, ang. standard error) i jak często przedział ${fmtPct(LEVEL)} obejmuje prawdę (pokrycie, ang. coverage). Liczymy od razu wszystkie schematy, żeby je porównać.`,
      ),
      repeatBtn,
    );
    setChildren(compareBox);
    compareBox.hidden = true;
  }

  /** Zdanie o próbie grupowej z liczbami z symulacji (stosunek rozrzutów grupowej i prostej). */
  function clusterNote(rows: RepeatSummary[]): HTMLElement | null {
    const cl = rows.find((c) => c.scheme === 'cluster');
    const srs = rows.find((c) => c.scheme === 'srs');
    if (!cl || !srs || !(srs.empiricalSe > 0)) return null;
    const ratio = cl.empiricalSe / srs.empiricalSe;
    const head =
      `Stosunek rozrzutów = błąd z symulacji grupowej / błąd z symulacji prostej = ${fmtValue(metric, cl.empiricalSe)} / ${fmtValue(metric, srs.empiricalSe)} = ${fmtNum(ratio, 2)}; ` +
      `jego kwadrat ≈ efekt schematu (ang. design effect) = ${fmtNum(ratio * ratio, 2)}. `;
    const tail =
      ratio >= 1.3
        ? `Próba grupowa ma tyle samo sesji co prosta, a rozrzut ${krotnie(ratio, 1)} większy: sesje jednego gracza niosą podobną informację, więc liczą się raczej gracze niż sesje.`
        : `Tu rozrzut grupowej jest prawie taki sam jak prostej: dla tej wielkości sesje jednego gracza są prawie niezależne, więc branie całych graczy mało kosztuje.`;
    return h('p', { class: 'ls-muted' }, head + tail);
  }

  function renderRepeat(): void {
    if (!compared) return;
    const truth = populationTruth(pop, metric).mean;
    const r = compared.find((x) => x.scheme === scheme) ?? compared[0];
    const words = summaryWords(r, metric, truth);
    const range = commonRange(compared.map((c) => c.estimates), truth);
    const info = schemeInfo(scheme);
    const chart = h('div', { class: 'ls-chart' });
    const sizeNote =
      r.minSize !== r.maxSize
        ? `Liczebność próby zmieniała się od ${fmtInt(r.minSize)} do ${fmtInt(r.maxSize)} (średnio ${fmtNum(r.meanSize, 1)}).`
        : `Za każdym razem ${fmtInt(r.minSize)} sesji.`;
    setChildren(
      repeatBox,
      h('h2', { class: 'ls-sub' }, `${fmtInt(REPS)} losowań: ${info.name.toLowerCase()}`),
      chart,
      h(
        'ul',
        { class: 'ls-legend' },
        h('li', null, h('span', { class: 'ls-key ls-key-bar' }), 'ile oszacowań wpadło w przedział'),
        h('li', null, h('span', { class: 'ls-key ls-key-truth' }), 'prawda'),
        h('li', null, h('span', { class: 'ls-key ls-key-mean' }), 'średnia oszacowań'),
      ),
      h('p', { class: 'ls-muted' }, `${sizeNote} Oś ta sama co w porównaniu niżej — szerokości histogramów różnych schematów da się porównać okiem.`),
      h('ol', { class: 'ls-steps' }, words.formulas.map((t) => h('li', { class: 'ls-formula' }, t))),
      words.verdicts.map((t) => h('p', { class: 'ls-verdict' }, t)),
      scheme === 'systematic'
        ? h('p', { class: 'ls-muted' }, `Uwaga: przy kroku k istnieje tylko k różnych prób systematycznych, więc ${fmtInt(REPS)} powtórzeń to w kółko te same próby. Ich rozrzut zależy od tego, jak ułożona jest lista — wzór prostej próby tego nie widzi.`)
        : null,
      scheme === 'cluster' ? clusterNote(compared) : null,
      h('p', { class: 'ls-muted' }, 'Lekcja o tym schemacie: ', lessonLink(info.lesson)),
      h('button', { type: 'button', class: 'ls-btn', onclick: () => run() }, 'Przelicz jeszcze raz'),
    );
    chart.append(histogramSvg(r, truth, range, chartWidth(repeatBox)));

    // ── porównanie schematów ──
    compareBox.hidden = false;
    const cmpChart = h('div', { class: 'ls-chart' });
    const f = (x: number) => fmtValue(metric, x);
    const best = compared.filter((c) => !isBiased(c)).sort((a, b) => a.rmse - b.rmse)[0];
    setChildren(
      compareBox,
      h('h2', { class: 'ls-sub' }, 'Wszystkie schematy obok siebie'),
      h('p', { class: 'ls-muted' }, `Ta sama populacja, liczebność ${fmtInt(n)}, ziarno losowania ${fmtInt(drawSeed)}, po ${fmtInt(REPS)} losowań. Kreska = środkowe ${fmtPct(MIDDLE)} oszacowań, kropka = ich średnia, pionowa linia = prawda.`),
      cmpChart,
      h(
        'div',
        { class: 'ls-table-wrap' },
        h(
          'table',
          { class: 'ls-table' },
          h(
            'thead',
            null,
            h('tr', null, h('th', { scope: 'col' }, 'Schemat'), h('th', { scope: 'col' }, 'Obciążenie'), h('th', { scope: 'col' }, 'Błąd z symulacji'), h('th', { scope: 'col' }, 'Błąd ze wzoru'), h('th', { scope: 'col' }, 'Pokrycie'), h('th', { scope: 'col' }, 'Sesji')),
          ),
          h(
            'tbody',
            null,
            compared.map((c) =>
              h(
                'tr',
                { class: c.scheme === scheme ? 'ls-tr-sel' : null },
                h(
                  'th',
                  { scope: 'row' },
                  h(
                    'button',
                    {
                      type: 'button',
                      class: 'ls-link-btn',
                      'aria-pressed': c.scheme === scheme ? 'true' : 'false',
                      onclick: () => {
                        scheme = c.scheme;
                        schemeSelect.value = scheme;
                        renderScheme();
                        renderSingle();
                        renderRepeat();
                      },
                    },
                    schemeInfo(c.scheme).name,
                  ),
                ),
                h('td', null, fmtDiff(metric, c.bias)),
                h('td', null, f(c.empiricalSe)),
                h('td', null, f(c.meanReportedSe)),
                h('td', { class: Math.abs(c.coverage - LEVEL) > 2 * Math.sqrt((LEVEL * (1 - LEVEL)) / c.reps) ? 'ls-off' : null }, fmtPct(c.coverage, 1)),
                h('td', null, fmtNum(c.meanSize, 1)),
              ),
            ),
          ),
        ),
      ),
      h('p', { class: 'ls-muted' }, `Tabela przewija się w bok na wąskim ekranie. Nazwa schematu w tabeli przełącza widok wyżej. Pokrycie wyraźnie różne od ${fmtPct(LEVEL)} jest wyróżnione.`),
      best
        ? h('p', { class: 'ls-verdict' }, `Najmniejszy błąd całkowity wśród schematów bez obciążenia: ${schemeInfo(best.scheme).name.toLowerCase()} (${f(best.rmse)}). Prosta próba: ${f(compared.find((c) => c.scheme === 'srs')!.rmse)}.`)
        : null,
    );
    cmpChart.append(compareSvg(compared, truth, range, chartWidth(compareBox)));
  }

  function run(): void {
    repeatOn = true;
    if (timer !== null) clearTimeout(timer);
    repeatBtn.disabled = true;
    setChildren(repeatBox, h('h2', { class: 'ls-sub' }, `${fmtInt(REPS)} losowań`), h('p', { class: 'ls-muted', role: 'status' }, `Liczę ${fmtInt(REPS)} losowań dla każdego z ${fmtInt(SCHEMES.length)} schematów…`));
    // Odstęp, żeby przeglądarka zdążyła pokazać komunikat przed liczeniem.
    timer = setTimeout(() => {
      timer = null;
      compared = compareSchemes(pop, metric, n, drawSeed);
      repeatBtn.disabled = false;
      renderRepeat();
    }, 30);
  }

  function renderScheme(): void {
    const info = schemeInfo(scheme);
    setChildren(schemeBox, h('p', { class: 'ls-mech' }, info.how, ' ', lessonLink(info.lesson, `Lekcja ${info.lesson}`)));
  }

  /** Po zmianie ustawień: nowe jedno losowanie; powtórzenia przeliczamy, jeśli były już włączone. */
  function refresh(): void {
    compared = null;
    renderPopulation();
    renderScheme();
    renderSingle();
    if (repeatOn) run();
    else renderRepeatIntro();
  }

  function applySeed(input: HTMLInputElement, which: 'pop' | 'draw'): void {
    const v = parseSeed(input.value);
    if (v === null) {
      seedMsg.textContent = `Ziarno musi być liczbą całkowitą od 0 do ${fmtInt(MAX_SEED)}.`;
      input.setAttribute('aria-invalid', 'true');
      return;
    }
    input.removeAttribute('aria-invalid');
    seedMsg.textContent = '';
    if (which === 'pop') {
      if (v === popSeed) return;
      popSeed = v;
      pop = drawPopulation(popSeed);
    } else {
      if (v === drawSeed) return;
      drawSeed = v;
    }
    refresh();
  }

  disposer.listen(metricSelect, 'change', () => {
    metric = metricSelect.value as MetricId;
    refresh();
  });
  disposer.listen(schemeSelect, 'change', () => {
    if (!isSchemeId(schemeSelect.value)) return;
    scheme = schemeSelect.value;
    renderScheme();
    renderSingle();
    if (compared) renderRepeat();
  });
  disposer.listen(nSelect, 'change', () => {
    n = Number(nSelect.value);
    refresh();
  });
  disposer.listen(popSeedInput, 'change', () => applySeed(popSeedInput, 'pop'));
  disposer.listen(drawSeedInput, 'change', () => applySeed(drawSeedInput, 'draw'));
  disposer.listen(againBtn, 'click', () => {
    drawSeed = drawSeed >= MAX_SEED ? 0 : drawSeed + 1;
    drawSeedInput.value = String(drawSeed);
    seedMsg.textContent = '';
    drawSeedInput.removeAttribute('aria-invalid');
    refresh();
  });
  disposer.listen(repeatBtn, 'click', () => run());

  const root = h(
    'div',
    { class: 'ls' },
    h('h2', { class: 'ls-title' }, 'Laboratorium samplera'),
    h(
      'p',
      { class: 'ls-lead' },
      `Wybierz schemat próbkowania (ang. sampling scheme), liczebność próby i to, co mierzymy. Zobacz jedno oszacowanie obok prawdy z całej Stacji, a potem powtórz losowanie ${fmtInt(REPS)} razy i porównaj schematy.`,
    ),
    h(
      'div',
      { class: 'ls-panel' },
      h('h2', { class: 'ls-sub' }, 'Ustawienia'),
      h('div', { class: 'ls-grid' }, field('Mierzona wielkość', metricSelect, metricId), field('Schemat', schemeSelect, schemeId)),
      schemeBox,
      h(
        'div',
        { class: 'ls-row' },
        field('Liczebność próby', nSelect, nId),
        field('Ziarno populacji', popSeedInput, popSeedId),
        field('Ziarno losowania', drawSeedInput, drawSeedId),
      ),
      seedMsg,
      h('div', { class: 'ls-row ls-row-btns' }, againBtn),
      h('p', { class: 'ls-muted' }, 'Ziarno (ang. seed) ustala losowanie: to samo ziarno daje tę samą populację i te same próby. Ziarno populacji zmienia samą Stację, ziarno losowania — tylko to, które sesje trafią do próby.'),
    ),
    popBox,
    singleBox,
    repeatBox,
    compareBox,
    h(
      'div',
      { class: 'ls-panel' },
      h('h2', { class: 'ls-sub' }, 'Gdzie się tego nauczyć'),
      h('ul', { class: 'ls-links' }, LESSONS.map((l) => h('li', null, lessonLink(l.id), ` — ${l.why}`))),
    ),
  );
  setChildren(el, root);
  refresh();

  // Wykresy rysujemy w pikselach szerokości ramki (napisy zostają czytelne na telefonie) — po zmianie szerokości od nowa.
  let lastWidth = el.clientWidth;
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      if (Math.abs(w - lastWidth) < 8) return;
      lastWidth = w;
      renderSingle();
      if (compared) renderRepeat();
    });
    ro.observe(el);
    disposer.add(() => ro.disconnect());
  }

  return () => {
    if (timer !== null) clearTimeout(timer);
    disposer.dispose();
    setChildren(el);
  };
}

const tool: Tool = {
  id: 'laboratorium-samplera',
  title: 'Laboratorium samplera',
  summary: 'Schematy próbkowania na danych ze Stacji w porównaniu z prawdą.',
  mount,
};

export default tool;

/**
 * Narzędzie „Laboratorium generatorów”: dowolny generator z części 4 i ziarno; stan krok po kroku
 * (lampki, zapis szesnastkowy), strumień wyjścia, sześcian 3D z trójek kolejnych liczb (silnik sceny
 * jak w lekcji 4.5, z płaszczyznami dla LCG), bateria sześciu testów z lekcji 4.19 z wartościami p
 * i słownym werdyktem, odnośniki do lekcji. Widok budowany przez h() i textContent — bez innerHTML z danymi.
 */
import './style.css';
import { h, uid } from '../../engine/dom';
import { nextSeed } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtNum, plural } from '../../engine/format';
import { Stage } from '../../engine/stage';
import type { ActorSpec, SceneSpec } from '../../engine/types';
import { ARENA_NAME, DEFAULT_VIEW } from '../../lessons/4.5/model';
import { axisTitles, cubeActors, dotsActor, perspCam, planesActor } from '../../lessons/4.5/scene';
import type { Tool, ToolContext } from '../types';
import {
  BATTERY_COUNTS,
  BATTERY_SIZE,
  CUBE_POINTS,
  DEFAULT_BATTERY,
  DEFAULT_GEN,
  DEFAULT_SEED,
  GENERATORS,
  LAB_LESSONS,
  MAX_SEED,
  MAX_STEP,
  STREAM_LEN,
  catalogEntry,
  changedBits,
  clampStep,
  cubeTriples,
  distinctPoints,
  fmtChance,
  fractionFormula,
  isGeneratorId,
  overallWords,
  parseSeed,
  planesInfo,
  runBattery,
  summarizeBattery,
  traceGenerator,
  verdictWords,
  type BatteryResult,
  type GeneratorId,
  type Trace,
  type WordView,
} from './model';

/** Opóźnienie przed liczeniem baterii — żeby widok zdążył się narysować. */
const BATTERY_DELAY_MS = 40;

function mount(el: HTMLElement, ctx: ToolContext): () => void {
  let id: GeneratorId = isGeneratorId(ctx.arg) ? ctx.arg : DEFAULT_GEN;
  let seed = DEFAULT_SEED;
  let step = 1;
  let count: number = DEFAULT_BATTERY;
  let batteryTimer = 0;
  let destroyed = false;

  const lessonLink = (lessonId: string, label?: string): HTMLElement => {
    const text = label ?? `${lessonId} ${ctx.lessonTitle(lessonId) ?? ''}`.trim();
    if (!ctx.lessonAvailable(lessonId)) return h('span', { class: 'lg-ref lg-ref-off' }, text);
    return h(
      'a',
      {
        class: 'lg-ref',
        href: `#/lekcja/${lessonId}`,
        onclick: (e: MouseEvent) => {
          e.preventDefault();
          ctx.navigate(`#/lekcja/${lessonId}`);
        },
      },
      text,
    );
  };

  // Identyfikatory DOM unikalne na każde zamontowanie (label for / aria-labelledby nie trafią w cudzy element).
  const ids = {
    gen: uid('lg-gen'),
    seed: uid('lg-seed'),
    seedMsg: uid('lg-seed-msg'),
    count: uid('lg-count'),
    hGen: uid('lg-h-gen'),
    hState: uid('lg-h-state'),
    hCube: uid('lg-h-cube'),
    hBat: uid('lg-h-bat'),
    hLinks: uid('lg-h-links'),
  };

  // ───────────── wybór generatora i ziarna ─────────────
  const genSelect = h(
    'select',
    {
      class: 'lg-select',
      id: ids.gen,
      onchange: () => {
        const v = genSelect.value;
        if (isGeneratorId(v)) {
          id = v;
          refreshAll();
        }
      },
    },
    GENERATORS.map((g) => h('option', { value: g.id, selected: g.id === id }, `${g.name} (lekcja ${g.lesson})`)),
  );
  const seedInput = h('input', {
    class: 'lg-input lg-seed',
    id: ids.seed,
    type: 'text',
    inputmode: 'numeric',
    autocomplete: 'off',
    value: String(seed),
    'aria-describedby': ids.seedMsg,
    onchange: () => applySeedText(),
    onkeydown: (e: KeyboardEvent) => {
      if (e.key === 'Enter') applySeedText();
    },
  });
  const seedMsg = h('p', { class: 'lg-muted', id: ids.seedMsg }, `Ziarno (seed): liczba całkowita od 0 do ${fmtInt(MAX_SEED)}. To samo ziarno daje zawsze ten sam ciąg.`);
  const newSeedBtn = h(
    'button',
    {
      class: 'lg-btn',
      type: 'button',
      onclick: () => {
        seed = nextSeed(seed);
        seedInput.value = String(seed);
        refreshAll();
      },
    },
    'Nowe ziarno',
  );
  function applySeedText(): void {
    const v = parseSeed(seedInput.value);
    if (v === null) {
      seedMsg.textContent = `To nie jest ziarno: wpisz liczbę całkowitą od 0 do ${fmtInt(MAX_SEED)}. Zostaje ${fmtInt(seed)}.`;
      seedMsg.classList.add('lg-error');
      return;
    }
    seedMsg.classList.remove('lg-error');
    seedMsg.textContent = `Ziarno (seed): ${fmtInt(v)}. To samo ziarno daje zawsze ten sam ciąg.`;
    if (v !== seed) {
      seed = v;
      refreshAll();
    }
  }

  const aboutEl = h('div', { class: 'lg-about' });

  // ───────────── stan krok po kroku ─────────────
  const stepLabel = h('span', { class: 'lg-step-label', 'aria-live': 'polite' });
  const stepBtn = (text: string, aria: string, fn: () => number): HTMLButtonElement =>
    h(
      'button',
      {
        class: 'lg-btn',
        type: 'button',
        'aria-label': aria,
        onclick: () => {
          step = clampStep(fn());
          renderTrace();
        },
      },
      text,
    );
  const btnStart = stepBtn('⏮', 'Od ziarna (krok 0)', () => 0);
  const btnBack = stepBtn('◀', 'Krok wstecz', () => step - 1);
  const btnNext = stepBtn('▶', 'Krok dalej', () => step + 1);
  const btnTen = stepBtn('+10', 'Dziesięć kroków dalej', () => step + 10);
  const stateEl = h('div', { class: 'lg-state' });
  const outEl = h('div', { class: 'lg-out' });
  const streamEl = h('div', { class: 'lg-scroll' });

  // ───────────── sześcian 3D ─────────────
  const cubeBox = h('div', { class: 'lg-cube' });
  const cubeText = h('div', { class: 'lg-cube-text' });
  const resetViewBtn = h('button', { class: 'lg-btn', type: 'button', onclick: () => stage.resetView() }, 'Widok domyślny');
  const stage = new Stage(cubeBox);

  // ───────────── bateria ─────────────
  const countSelect = h(
    'select',
    {
      class: 'lg-select lg-select-n',
      id: ids.count,
      onchange: () => {
        const v = Number(countSelect.value);
        if ((BATTERY_COUNTS as readonly number[]).includes(v)) {
          count = v;
          scheduleBattery();
        }
      },
    },
    BATTERY_COUNTS.map((n) => h('option', { value: String(n), selected: n === count }, fmtInt(n))),
  );
  const batteryStatus = h('p', { class: 'lg-verdict', 'aria-live': 'polite' });
  const batteryEl = h('div', { class: 'lg-cards' });

  // ───────────── układ ─────────────
  const root = h(
    'div',
    { class: 'lg' },
    h('h2', { class: 'lg-title' }, 'Laboratorium generatorów'),
    h(
      'p',
      { class: 'lg-lead' },
      'Generator liczb pseudolosowych (pseudorandom number generator, PRNG) to stan i przepis: z bieżącego stanu powstaje nowy stan i liczba. ' +
        'Tu wybierasz generator z części 4 i ziarno, patrzysz na stan lampka po lampce, rozstawiasz sondy w Arenie Stacji z trójek kolejnych liczb i puszczasz baterię testów.',
    ),
    h(
      'section',
      { class: 'lg-panel', 'aria-labelledby': ids.hGen },
      h('h3', { class: 'lg-sub', id: ids.hGen }, 'Generator i ziarno'),
      h(
        'div',
        { class: 'lg-row' },
        h('div', { class: 'lg-field lg-grow' }, h('label', { class: 'lg-label', for: ids.gen }, 'Generator'), genSelect),
        h('div', { class: 'lg-field' }, h('label', { class: 'lg-label', for: ids.seed }, 'Ziarno'), h('div', { class: 'lg-row lg-row-tight' }, seedInput, newSeedBtn)),
      ),
      seedMsg,
      aboutEl,
    ),
    h(
      'section',
      { class: 'lg-panel', 'aria-labelledby': ids.hState },
      h('h3', { class: 'lg-sub', id: ids.hState }, 'Stan krok po kroku'),
      h('div', { class: 'lg-row lg-row-tight' }, btnStart, btnBack, btnNext, btnTen, stepLabel),
      stateEl,
      outEl,
      h('h4', { class: 'lg-sub2' }, 'Strumień wyjścia'),
      streamEl,
    ),
    h(
      'section',
      { class: 'lg-panel', 'aria-labelledby': ids.hCube },
      h('h3', { class: 'lg-sub', id: ids.hCube }, 'Sześcian z trójek kolejnych liczb'),
      h('p', { class: 'lg-muted' }, 'Przeciągnij palcem albo myszą, żeby obrócić; dwoma palcami przybliżasz. Szukaj kąta, pod którym chmura układa się w warstwy.'),
      cubeBox,
      h('div', { class: 'lg-row lg-row-tight' }, resetViewBtn),
      cubeText,
    ),
    h(
      'section',
      { class: 'lg-panel', 'aria-labelledby': ids.hBat },
      h('h3', { class: 'lg-sub', id: ids.hBat }, 'Bateria testów'),
      h(
        'p',
        { class: 'lg-muted' },
        `${fmtCount(BATTERY_SIZE, 'test', 'testy', 'testów')} z lekcji 4.19 na tych samych liczbach 0–1. Wartość p (p-value) to szansa, że doskonały generator da niezgodność co najmniej tak dużą. `,
        lessonLink('4.19', 'Lekcja 4.19: jak się bada generator'),
      ),
      h('div', { class: 'lg-row lg-row-tight' }, h('label', { class: 'lg-label', for: ids.count }, 'Liczba wyników'), countSelect),
      batteryStatus,
      batteryEl,
    ),
    h(
      'section',
      { class: 'lg-panel', 'aria-labelledby': ids.hLinks },
      h('h3', { class: 'lg-sub', id: ids.hLinks }, 'Lekcje'),
      h('ul', { class: 'lg-links' }, LAB_LESSONS.map((l) => h('li', null, lessonLink(l.id), h('span', { class: 'lg-muted-inline' }, ` — ${l.why}`)))),
    ),
  );
  el.appendChild(root);

  // ───────────── rysowanie ─────────────
  function renderAbout(): void {
    const entry = catalogEntry(id);
    const t = traceGenerator(id, seed, 0);
    aboutEl.replaceChildren(
      h('p', { class: 'lg-mech' }, entry.summary, ' ', lessonLink(entry.lesson, `Lekcja ${entry.lesson}`)),
      h('p', { class: 'lg-mech' }, h('strong', null, 'Przepis: '), t.recipe),
      h(
        'p',
        { class: 'lg-mech' },
        h('strong', null, 'Stan: '),
        `${fmtNum(t.stateBits, 1)} ${plural(t.stateBits, 'bit', 'bity', 'bitów', 'bitu')}; `,
        h('strong', null, 'wyjście: '),
        `${fmtNum(t.outputBits, 1)} ${plural(t.outputBits, 'bit', 'bity', 'bitów', 'bitu')}; `,
        h('strong', null, 'okres (period): '),
        t.periodWords,
      ),
    );
  }

  function lamps(w: WordView, prev: WordView | null): HTMLElement {
    const prevBits = prev ? prev.bits : null;
    const groups = w.bits.split(' ');
    const prevGroups = prevBits ? prevBits.split(' ') : null;
    return h(
      'div',
      { class: 'lg-lamps', role: 'img', 'aria-label': `${w.name}: ${w.bits.replace(/ /g, '')}` },
      groups.map((g, gi) =>
        h(
          'span',
          { class: 'lg-byte' },
          g.split('').map((b, bi) => {
            const changed = prevGroups !== null && prevGroups[gi][bi] !== b;
            return h('span', { class: `lg-bit${b === '1' ? ' is-on' : ''}${changed ? ' is-changed' : ''}`, 'aria-hidden': 'true' }, b);
          }),
        ),
      ),
    );
  }

  function renderTrace(): void {
    const t: Trace = traceGenerator(id, seed, step);
    stepLabel.textContent = t.step === 0 ? `krok 0 z ${fmtInt(MAX_STEP)}: samo ziarno` : `krok ${fmtInt(t.step)} z ${fmtInt(MAX_STEP)}`;
    btnStart.disabled = t.step === 0;
    btnBack.disabled = t.step === 0;
    btnNext.disabled = t.step >= MAX_STEP;
    btnTen.disabled = t.step >= MAX_STEP;

    stateEl.replaceChildren(
      h('p', { class: 'lg-muted' }, t.step === 0 ? 'Stan zaraz po zasianiu ziarnem:' : `Stan po ${fmtCount(t.step, 'kroku', 'krokach', 'krokach')}. Pomarańczowa ramka: lampka zmieniła się w tym kroku.`),
      ...t.words.map((w, i) => {
        const prev = t.prevWords ? t.prevWords[i] : null;
        const diff = prev ? changedBits(prev, w) : null;
        return h(
          'div',
          { class: 'lg-word' },
          h(
            'p',
            { class: 'lg-word-head' },
            h('strong', null, w.name),
            ` (${fmtCount(w.width, 'bit', 'bity', 'bitów')}): `,
            h('code', { class: 'lg-code' }, w.hex),
            ` = ${w.dec}`,
          ),
          h('div', { class: 'lg-scroll' }, lamps(w, prev)),
          h(
            'p',
            { class: 'lg-muted' },
            `zapalonych lampek: ${fmtInt(w.ones)} z ${fmtInt(w.width)}`,
            diff !== null ? `; zmieniło się ${fmtCount(diff, 'lampka', 'lampki', 'lampek')}` : '',
          ),
        );
      }),
    );

    if (t.last) {
      outEl.replaceChildren(
        h(
          'div',
          { class: 'lg-card lg-card-blue' },
          h('p', { class: 'lg-mech' }, h('strong', null, `Liczba nr ${fmtInt(t.last.index)}: `), `surowe wyjście ${t.last.raw} (`, h('code', { class: 'lg-code' }, t.last.rawHex), ')'),
          h('p', { class: 'lg-formula' }, fractionFormula(t.last)),
          h('p', { class: 'lg-muted' }, 'Po co: test i sześcian dostają zawsze liczbę 0–1 z 32 najstarszych bitów, więc wszystkie generatory porównujemy tak samo (lekcja 4.13).'),
        ),
      );
    } else {
      outEl.replaceChildren(h('p', { class: 'lg-muted' }, 'Kliknij „▶”, żeby wykonać pierwszy krok przepisu.'));
    }

    const n = t.outputs.length;
    const from = Math.max(0, n - STREAM_LEN);
    const rows = t.outputs.slice(from);
    streamEl.replaceChildren(
      h(
        'table',
        { class: 'lg-table' },
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'nr'), h('th', { scope: 'col' }, 'surowe wyjście'), h('th', { scope: 'col' }, 'szesnastkowo'), h('th', { scope: 'col' }, 'liczba 0–1'))),
        h(
          'tbody',
          null,
          rows.map((o) =>
            h(
              'tr',
              { class: o.index === t.step ? 'is-current' : '', 'aria-current': o.index === t.step ? 'step' : null },
              h('th', { scope: 'row' }, fmtInt(o.index)),
              h('td', null, o.raw),
              h('td', null, h('code', { class: 'lg-code' }, o.rawHex)),
              h('td', null, fmtFixed(o.u, 6)),
            ),
          ),
        ),
      ),
    );
  }

  function renderCube(): void {
    const ts = cubeTriples(id, seed, CUBE_POINTS);
    const planes = planesInfo(id, seed, CUBE_POINTS);
    const distinct = distinctPoints(ts);
    const actors: ActorSpec[] = [...cubeActors('lg'), dotsActor('lg-sondy', ts), axisTitles('lg', DEFAULT_VIEW.az, DEFAULT_VIEW.el)];
    if (planes?.drawable && planes.h) actors.push(planesActor('lg-plaszczyzny', planes.h));
    const name = catalogEntry(id).name;
    const spec: SceneSpec = {
      camera: perspCam(DEFAULT_VIEW.az, DEFAULT_VIEW.el, true),
      actors,
      caption:
        `${fmtCount(ts.length, 'sonda', 'sondy', 'sond')} w strefie ${ARENA_NAME}: sonda nr k stoi w punkcie (liczba k, liczba k + 1, liczba k + 2) generatora ${name}.` +
        (planes?.drawable ? ` Pomarańczowe obwody: ${fmtCount(planes.hit ?? 0, 'płaszczyzna', 'płaszczyzny', 'płaszczyzn')}, na których leżą wszystkie sondy.` : ''),
    };
    stage.render(spec, { animate: false });

    const parts: HTMLElement[] = [];
    if (distinct < ts.length) {
      parts.push(
        h('p', { class: 'lg-mech' }, `Różnych punktów jest tylko ${fmtInt(distinct)} z ${fmtInt(ts.length)}: generator ma mało stanów, więc trójki się powtarzają (okres jest krótki).`),
      );
    }
    if (planes) {
      if (planes.h && planes.formula) {
        parts.push(
          h(
            'p',
            { class: 'lg-mech' },
            h('strong', null, 'Test płaszczyzn (lattice test): '),
            `ten generator to LCG (a = ${fmtInt(planes.multiplier)}, c = ${fmtInt(planes.increment)}, m = ${fmtInt(planes.modulus)}). `,
            `Dla każdej trójki kolejnych stanów ta sama kombinacja daje zawsze tę samą resztę: ${planes.formula}. `,
            planes.sameResidue
              ? `Dlatego trójki leżą na najwyżej |${fmtInt(planes.h[0])}| + |${fmtInt(planes.h[1])}| + |${fmtInt(planes.h[2])}| = ${fmtInt(planes.bound ?? 0)} płaszczyznach; tu zajęte są ${fmtInt(planes.hit ?? 0)}.`
              : 'Reszty nie są tu jednakowe, więc tej rodziny nie da się pokazać wprost.',
            planes.drawable ? '' : ' (W sześcianie ich nie rysujemy: punkty sześcianu to wyjście, a nie sam stan, albo przyrost przesuwa płaszczyzny.)',
          ),
        );
      } else {
        parts.push(h('p', { class: 'lg-mech' }, `To LCG, ale przy współczynnikach do 20 nie ma rodziny o małej liczbie płaszczyzn: płaszczyzny istnieją, tylko jest ich dużo i leżą gęsto.`));
      }
      parts.push(h('p', { class: 'lg-muted' }, 'Skąd płaszczyzny: ', lessonLink('4.5', 'lekcja 4.5')));
    } else {
      parts.push(h('p', { class: 'lg-muted' }, 'Ten generator nie jest LCG: przepis miesza bity, więc trójki nie układają się w kilka płaszczyzn widocznych gołym okiem.'));
    }
    cubeText.replaceChildren(...parts);
  }

  function renderBattery(rows: BatteryResult[]): void {
    const s = summarizeBattery(rows);
    batteryStatus.textContent = `${catalogEntry(id).name}, ziarno ${fmtInt(seed)}, ${fmtInt(count)} liczb: ${overallWords(s)}`;
    batteryStatus.className = `lg-verdict${s.overall === 'porażka' ? ' is-bad' : ''}`;
    batteryEl.replaceChildren(
      ...rows.map((r) =>
        h(
          'article',
          { class: `lg-card ${r.verdict === 'porażka' ? 'lg-card-orange' : r.verdict === 'podejrzane' ? 'lg-card-warn' : 'lg-card-blue'}` },
          h('h4', { class: 'lg-card-title' }, r.name),
          h('p', { class: 'lg-muted' }, `${r.english} · wykrywa: ${r.detects}`),
          h(
            'dl',
            { class: 'lg-dl' },
            h('dt', null, 'wynik'),
            h('dd', null, r.statText),
            h('dt', null, 'doskonały generator'),
            h('dd', null, r.expectedText),
            h('dt', null, 'wartość p'),
            h('dd', null, fmtChance(r.pValue)),
          ),
          h('p', { class: 'lg-formula' }, r.formula),
          h('p', { class: `lg-verdict-row${r.verdict === 'porażka' ? ' is-bad' : ''}` }, verdictWords(r.verdict, r.pValue)),
        ),
      ),
    );
  }

  function scheduleBattery(): void {
    if (batteryTimer) window.clearTimeout(batteryTimer);
    batteryStatus.textContent = `Liczę baterię na ${fmtInt(count)} liczbach…`;
    batteryStatus.className = 'lg-verdict';
    batteryTimer = window.setTimeout(() => {
      batteryTimer = 0;
      if (destroyed) return;
      renderBattery(runBattery(id, seed, count));
    }, BATTERY_DELAY_MS);
  }

  function refreshAll(): void {
    renderAbout();
    renderTrace();
    renderCube();
    scheduleBattery();
  }

  refreshAll();

  return () => {
    destroyed = true;
    if (batteryTimer) window.clearTimeout(batteryTimer);
    stage.destroy();
    root.remove();
  };
}

const tool: Tool = {
  id: 'laboratorium-generatorow',
  title: 'Laboratorium generatorów',
  summary: 'Generatory liczb pseudolosowych: stan, sześcian 3D i bateria testów.',
  mount,
};

export default tool;

/**
 * Lekcja 4.1 — pułapki („kiedy to kłamie”), sceny płaskie (obszar pułapki ok. 667 × 450 px):
 *   1. ziarno z zegara    — boty startujące w tej samej sekundzie dostają to samo ziarno i te same taśmy,
 *   2. sąsiednie ziarna   — różnica stanów botów z ziarnami 42 i 43 powtarza się co 5 kroków,
 *   3. „nikt nie przewidzi” — jeden zaobserwowany stan wystarcza, żeby policzyć wszystkie następne.
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtPct, NO_VALUE } from '../../engine/format';
import type { BlockItem, CameraSpec, Demo, LabelItem, LiveFormula, Readout, Trap } from '../../engine/types';
import { CLOCK, INC, MULT, NEIGHBOR_STEPS, PREDICT, SEED, STATES, clockStarts, pointOf, run, stateDiff, traceStep } from './model';
import { stateText } from './scene';

/** Kamera płaska pułapek: widoczne x od −12 do 12, y od −8,1 do 8,1. */
export const TRAP_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 16.2, viewWidth: 24 };

const botow = (n: number): string => fmtCount(n, 'bot', 'boty', 'botów');

// ───────────────────────────── 1. ziarno z zegara ─────────────────────────────

export interface ClockState {
  mode: 'sekunda' | 'licznik';
  /** Czasy startu botów w sekundach. */
  starts: number[];
  /** Ziarno każdego bota w bieżącym trybie. */
  seeds: number[];
}

const C1 = { nameX: -11.6, seedX: -9.9, x0: -3.0, pitch: 1.35, y0: 5.5, rowPitch: 1.42, header: 6.9 };

/** Ile różnych taśm (ciągów punktów) mają boty. */
export const distinctTapes = (seeds: readonly number[]): number => new Set(seeds.map((s) => run(s, CLOCK.tape).join(','))).size;

const clockDemo: Demo<ClockState> = {
  params: [
    {
      id: 'tryb',
      label: 'Skąd ziarno bota',
      kind: 'choice',
      default: 'sekunda',
      options: [
        { value: 'sekunda', label: 'sekunda startu' },
        { value: 'licznik', label: 'numer z licznika' },
      ],
    },
  ],
  intro: `${botow(CLOCK.bots)} rusza w ciągu ${fmtFixed(CLOCK.span, 1)} s. Każdy ma własny generator z lekcji i dostaje z niego kolejne punkty odrodzenia. Przełącz, skąd bot bierze ziarno.`,
  init(env) {
    const mode = env.params.tryb === 'licznik' ? 'licznik' : 'sekunda';
    const starts = clockStarts(env);
    const seeds = starts.map((t, i) => (mode === 'sekunda' ? Math.floor(t) % STATES : i + 1));
    return { mode, starts, seeds };
  },
  view(s) {
    const blocks: BlockItem[] = [];
    const labels: LabelItem[] = [
      { key: 'naglowek', pos: [C1.x0 - 0.6, C1.header, 0], text: 'kolejne punkty odrodzenia bota', style: 'title', anchor: 'left', keepLit: true },
    ];
    const tapes = s.seeds.map((seed) => run(seed, CLOCK.tape));
    const keys = tapes.map((t) => t.join(','));
    s.seeds.forEach((seed, i) => {
      const y = C1.y0 - i * C1.rowPitch;
      const shared = keys.filter((k) => k === keys[i]).length > 1;
      const tags = shared ? ['powtorka'] : ['tasma'];
      labels.push({ key: `n-${i}`, pos: [C1.nameX, y, 0], text: `bot ${fmtInt(i + 1)}`, style: 'muted', anchor: 'left' });
      labels.push({
        key: `s-${i}`,
        pos: [C1.seedX, y, 0],
        text: s.mode === 'sekunda' ? `${fmtFixed(s.starts[i], 2)} s → ziarno ${fmtInt(seed)}` : `licznik → ziarno ${fmtInt(seed)}`,
        style: 'normal',
        anchor: 'left',
        tags,
      });
      tapes[i].forEach((x, k) => {
        const px = C1.x0 + k * C1.pitch;
        blocks.push({ key: `${i}-${k}`, pos: [px, y, 0], size: [1.1, 1.1, 0.2], color: shared ? 'orangeSoft' : 'blueSoft', tags, info: `bot ${fmtInt(i + 1)}, odrodzenie ${fmtInt(k + 1)}: stan ${stateText(x)}, punkt ${fmtInt(pointOf(x))}` });
        labels.push({ key: `p-${i}-${k}`, pos: [px, y, 0.3], text: fmtInt(pointOf(x)), style: 'value', tags });
      });
    });
    const d = distinctTapes(s.seeds);
    labels.push({
      key: 'wynik',
      pos: [C1.nameX, C1.y0 - CLOCK.bots * C1.rowPitch - 0.2, 0],
      text: `różne taśmy: ${fmtInt(d)} z ${fmtInt(CLOCK.bots)}`,
      style: 'value',
      color: d < CLOCK.bots ? 'orange' : 'blue',
      anchor: 'left',
      tags: d < CLOCK.bots ? ['powtorka'] : ['tasma'],
    });
    return {
      camera: TRAP_CAM,
      actors: [
        { kind: 'blocks', id: 'tasmy', shape: 'box', items: blocks },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: s.mode === 'sekunda' ? 'Ziarno = sekunda startu. Pomarańczowe taśmy są identyczne z co najmniej jedną inną.' : 'Ziarno = kolejny numer z licznika. Każdy bot ma inną taśmę.',
    };
  },
  readouts(s): Readout[] {
    const d = distinctTapes(s.seeds);
    return [
      { label: 'różne ziarna', text: `${fmtInt(new Set(s.seeds).size)} z ${fmtInt(CLOCK.bots)}` },
      { label: 'różne taśmy', text: `${fmtInt(d)} z ${fmtInt(CLOCK.bots)}`, strong: true, tag: d < CLOCK.bots ? 'powtorka' : 'tasma' },
      { label: 'pierwszy i ostatni start', text: `${fmtFixed(s.starts[0], 2)} s i ${fmtFixed(s.starts[s.starts.length - 1], 2)} s` },
    ];
  },
};

// ───────────────────────────── 2. sąsiednie ziarna ─────────────────────────────

export interface NeighborState {
  seed: number;
  a: number[];
  b: number[];
  diff: number[];
}

const C2 = { rowTitleX: -7.3, x0: -6.4, pitch: 1.6, header: 5.6, rowA: 4.4, rowB: 2.9, rowD: 1.0, title: 6.9 };
/** Krok, w którym wzór pokazuje „znając jeden ciąg, znasz drugi”. */
export const KNOW_STEP = 3;

/** Najmniejsze k > 0, po którym ciąg różnic wraca do pierwszej wartości. */
export function diffRepeat(diff: readonly number[]): number | null {
  for (let k = 1; k < diff.length; k++) if (diff[k] === diff[0]) return k;
  return null;
}

const neighborDemo: Demo<NeighborState> = {
  params: [{ id: 'ziarno', label: 'Ziarno bota 1 (bot 2 ma o jeden więcej)', kind: 'slider', default: SEED, min: 0, max: STATES - 2, step: 1, format: (v) => fmtInt(v) }],
  intro: 'Bot 1 i bot 2 mają sąsiednie ziarna. Trzeci rząd to różnica ich stanów w każdym kroku. Zmień ziarno bota 1 i patrz na trzeci rząd.',
  init(env) {
    const v = env.params.ziarno;
    const seed = typeof v === 'number' && v >= 0 && v <= STATES - 2 ? Math.round(v) : SEED;
    const a = [seed, ...run(seed, NEIGHBOR_STEPS - 1)];
    const b = [seed + 1, ...run(seed + 1, NEIGHBOR_STEPS - 1)];
    return { seed, a, b, diff: a.map((x, k) => stateDiff(x, b[k])) };
  },
  view(s) {
    const blocks: BlockItem[] = [];
    const rep = diffRepeat(s.diff);
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [C2.rowTitleX - 4.4, C2.title, 0], text: `bot 1: ziarno ${fmtInt(s.seed)}, bot 2: ziarno ${fmtInt(s.seed + 1)}`, style: 'title', anchor: 'left', keepLit: true },
      { key: 'r-krok', pos: [C2.rowTitleX, C2.header, 0], text: 'krok', style: 'muted', anchor: 'right' },
      { key: 'r-a', pos: [C2.rowTitleX, C2.rowA, 0], text: 'bot 1', style: 'normal', anchor: 'right', tags: ['bot1'] },
      { key: 'r-b', pos: [C2.rowTitleX, C2.rowB, 0], text: 'bot 2', style: 'normal', anchor: 'right', tags: ['bot2'] },
      { key: 'r-d', pos: [C2.rowTitleX, C2.rowD, 0], text: 'różnica', style: 'value', color: 'orange', anchor: 'right', tags: ['roznica'] },
    ];
    s.a.forEach((x, k) => {
      const px = C2.x0 + k * C2.pitch;
      labels.push({ key: `k-${k}`, pos: [px, C2.header, 0], text: fmtInt(k), style: 'muted' });
      blocks.push({ key: `a-${k}`, pos: [px, C2.rowA, 0], size: [1.2, 1.2, 0.2], color: 'blueSoft', tags: ['bot1'], info: `bot 1, krok ${fmtInt(k)}: stan ${stateText(x)}` });
      labels.push({ key: `a-v-${k}`, pos: [px, C2.rowA, 0.3], text: stateText(x), style: 'value', tags: ['bot1'] });
      blocks.push({ key: `b-${k}`, pos: [px, C2.rowB, 0], size: [1.2, 1.2, 0.2], color: 'blueSoft', tags: ['bot2'], info: `bot 2, krok ${fmtInt(k)}: stan ${stateText(s.b[k])}` });
      labels.push({ key: `b-v-${k}`, pos: [px, C2.rowB, 0.3], text: stateText(s.b[k]), style: 'value', tags: ['bot2'] });
      blocks.push({ key: `d-${k}`, pos: [px, C2.rowD, 0], size: [1.2, 1.2, 0.2], color: 'orangeSoft', tags: ['roznica'], info: `krok ${fmtInt(k)}: różnica ${fmtInt(s.diff[k])}` });
      labels.push({ key: `d-v-${k}`, pos: [px, C2.rowD, 0.3], text: fmtInt(s.diff[k]), style: 'value', tags: ['roznica'] });
    });
    if (rep !== null) {
      labels.push({
        key: 'wzor',
        pos: [C2.rowTitleX - 4.4, C2.rowD - 1.9, 0],
        text: `różnica powtarza się co ${fmtCount(rep, 'krok', 'kroki', 'kroków')}: ${s.diff.slice(0, rep).map(fmtInt).join(', ')}`,
        style: 'value',
        color: 'orange',
        anchor: 'left',
        tags: ['roznica'],
      });
    }
    return {
      camera: TRAP_CAM,
      actors: [
        { kind: 'blocks', id: 'tasmy', shape: 'box', items: blocks },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: 'Dwa niebieskie rzędy wyglądają na niezwiązane. Pomarańczowy rząd różnic zdradza stały wzór.',
    };
  },
  readouts(s): Readout[] {
    const rep = diffRepeat(s.diff);
    return [
      { label: 'różnica w krokach 0–' + fmtInt(s.diff.length - 1), text: s.diff.map(fmtInt).join(', '), tag: 'roznica' },
      { label: 'wzór różnicy powtarza się co', text: rep === null ? NO_VALUE : fmtCount(rep, 'krok', 'kroki', 'kroków'), strong: true, tag: 'roznica' },
    ];
  },
  formulas(s): LiveFormula[] {
    const k = KNOW_STEP;
    return [
      {
        result: { label: `stan bota 2 w kroku ${fmtInt(k)}`, value: s.b[k], text: stateText(s.b[k]), tag: 'bot2' },
        expr: ['dwie ostatnie cyfry (', { label: `stan bota 1 w kroku ${fmtInt(k)}`, value: s.a[k], text: stateText(s.a[k]), tag: 'bot1' }, '+', { label: 'różnica ze wzoru', value: s.diff[k], text: fmtInt(s.diff[k]), tag: 'roznica' }, ')'],
        note: 'Różnica nie zależy od ziarna, więc kto zna taśmę bota 1, zna też taśmę bota 2.',
      },
    ];
  },
};

// ───────────────────────────── 3. „nikt nie przewidzi” ─────────────────────────────

export interface PredictState {
  /** Ile następnych stanów już przewidziano (0…PREDICT.ahead). */
  done: number;
}

/** Taśma gry: stany botów 1…(observed + ahead) z ziarna SEED. Gracz widzi tylko stan bota PREDICT.observed. */
export const GAME = run(SEED, PREDICT.observed + PREDICT.ahead);
const OBSERVED = GAME[PREDICT.observed - 1];
/** Przewidywanie: przepis puszczony od zaobserwowanego stanu. */
export const PREDICTED = run(OBSERVED, PREDICT.ahead);

const C3 = { rowTitleX: -5.2, x0: -3.6, pitch: 1.75, title: 6.6, bots: 5.3, game: 3.9, pred: 2.1, verdict: 0.3 };

const predictDemo: Demo<PredictState> = {
  params: [],
  intro: `Gra pokazuje graczowi tylko punkt odrodzenia. Załóżmy, że gracz raz podejrzał cały stan generatora: ${stateText(OBSERVED)}. Kliknij „przewidź ${fmtInt(PREDICT.ahead)} następnych”.`,
  init: () => ({ done: 0 }),
  view(s) {
    const blocks: BlockItem[] = [];
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [C3.rowTitleX - 6.2, C3.title, 0], text: `zaobserwowany stan: ${stateText(OBSERVED)}`, style: 'title', anchor: 'left', keepLit: true },
      { key: 'r-bot', pos: [C3.rowTitleX, C3.bots, 0], text: 'bot', style: 'muted', anchor: 'right' },
      { key: 'r-gra', pos: [C3.rowTitleX, C3.game, 0], text: 'gra', style: 'normal', anchor: 'right', tags: ['gra'] },
      { key: 'r-pred', pos: [C3.rowTitleX, C3.pred, 0], text: 'przewidywanie', style: 'normal', anchor: 'right', tags: ['przewidywanie'] },
    ];
    GAME.forEach((x, i) => {
      const px = C3.x0 + i * C3.pitch;
      const observed = i === PREDICT.observed - 1;
      const known = observed || i - (PREDICT.observed - 1) <= s.done;
      labels.push({ key: `b-${i}`, pos: [px, C3.bots, 0], text: fmtInt(i + 1), style: 'muted' });
      blocks.push({ key: `g-${i}`, pos: [px, C3.game, 0], size: [1.3, 1.3, 0.2], color: observed ? 'accent' : known ? 'blueSoft' : 'grid', opacity: known ? 1 : 0.5, tags: ['gra'], info: known ? `bot ${fmtInt(i + 1)}: stan ${stateText(x)}` : `bot ${fmtInt(i + 1)}: stan ukryty` });
      labels.push({ key: `g-v-${i}`, pos: [px, C3.game, 0.3], text: known ? stateText(x) : '?', style: 'value', tags: ['gra'] });
      const j = i - PREDICT.observed;
      if (j >= 0 && j < s.done) {
        blocks.push({ key: `p-${i}`, pos: [px, C3.pred, 0], size: [1.3, 1.3, 0.2], color: 'blueSoft', tags: ['przewidywanie'], info: `przewidziany stan bota ${fmtInt(i + 1)}: ${stateText(PREDICTED[j])}` });
        labels.push({ key: `p-v-${i}`, pos: [px, C3.pred, 0.3], text: stateText(PREDICTED[j]), style: 'value', tags: ['przewidywanie'] });
      }
    });
    if (s.done > 0) {
      const hits = matches(s.done);
      labels.push({ key: 'zgodnosc', pos: [C3.rowTitleX - 6.2, C3.verdict - 0.9, 0], text: `zgodność z grą: ${fmtInt(hits)} z ${fmtInt(s.done)} (${fmtPct(hits / s.done)})`, style: 'value', color: 'accent', anchor: 'left', tags: ['przewidywanie'] });
    }
    return {
      camera: TRAP_CAM,
      actors: [
        { kind: 'blocks', id: 'tasmy', shape: 'box', items: blocks },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: s.done === 0 ? 'Górny rząd: stany gry; widać tylko podejrzany (kolor wyróżnienia), reszta jest ukryta.' : 'Dolny rząd liczy przepis od podejrzanego stanu. Górny odsłania, co naprawdę wydała gra.',
    };
  },
  readouts(s): Readout[] {
    if (s.done === 0) return [{ label: 'przewidziane stany', text: `0 z ${fmtInt(PREDICT.ahead)}` }];
    const hits = matches(s.done);
    return [
      { label: 'przewidziane stany', text: `${fmtInt(s.done)} z ${fmtInt(PREDICT.ahead)}` },
      { label: 'zgodność z grą', text: fmtPct(hits / s.done), value: hits / s.done, strong: true, tag: 'przewidywanie' },
      { label: 'przewidziane punkty', text: fmtList(PREDICTED.slice(0, s.done).map((x) => fmtInt(pointOf(x)))), tag: 'przewidywanie' },
    ];
  },
  formulas(s): LiveFormula[] {
    const k = Math.max(1, s.done);
    const from = k === 1 ? OBSERVED : PREDICTED[k - 2];
    const tr = traceStep(from);
    return [
      {
        result: { label: `przewidziany stan bota ${fmtInt(PREDICT.observed + k)}`, value: tr.to, text: fmtInt(tr.to), tag: 'przewidywanie' },
        expr: ['dwie ostatnie cyfry (', { label: 'mnożnik', value: MULT, text: fmtInt(MULT) }, '×', { label: `stan bota ${fmtInt(PREDICT.observed + k - 1)}`, value: from, text: fmtInt(from) }, '+', { label: 'przyrost', value: INC, text: fmtInt(INC) }, ')'],
      },
    ];
  },
  actions: [
    {
      id: 'przewidz',
      label: `przewidź ${fmtInt(PREDICT.ahead)} następnych`,
      *run() {
        for (let k = 1; k < PREDICT.ahead; k++) yield { done: k };
        return { done: PREDICT.ahead };
      },
      progress: (s) => s.done / PREDICT.ahead,
    },
  ],
};

/** Ile z pierwszych k przewidywań zgadza się z grą. */
function matches(k: number): number {
  let hits = 0;
  for (let j = 0; j < k; j++) if (PREDICTED[j] === GAME[PREDICT.observed + j]) hits += 1;
  return hits;
}

// ───────────────────────────── lista ─────────────────────────────

const NEIGHBOR_DIFF = (() => {
  const a = [SEED, ...run(SEED, NEIGHBOR_STEPS - 1)];
  const b = [SEED + 1, ...run(SEED + 1, NEIGHBOR_STEPS - 1)];
  return a.map((x, k) => stateDiff(x, b[k]));
})();
const NEIGHBOR_REP = diffRepeat(NEIGHBOR_DIFF) ?? NEIGHBOR_DIFF.length;

/** Pierwszy krok domyślnego przebiegu, w którym stan bota 2 jest mniejszy niż bota 1 (różnica wymaga dodania 100). */
export const NEG_STEP = (() => {
  const a = [SEED, ...run(SEED, NEIGHBOR_STEPS - 1)];
  const b = [SEED + 1, ...run(SEED + 1, NEIGHBOR_STEPS - 1)];
  const k = a.findIndex((x, i) => b[i] < x);
  return { k, a: a[k], b: b[k], diff: stateDiff(a[k], b[k]) };
})();

/** Zdanie o liczeniu różnicy z przykładem z danych. */
export function negDiffSentence(): string {
  const n = NEG_STEP;
  const base = `Różnicę liczymy jak stan: od stanu bota 2 odejmujemy stan bota 1, a gdy wyjdzie liczba ujemna, dodajemy ${fmtInt(STATES)}`;
  if (n.k < 0) return `${base}.`;
  return `${base} (w kroku ${fmtInt(n.k)}: ${fmtInt(n.b)} − ${fmtInt(n.a)} + ${fmtInt(STATES)} = ${fmtInt(n.diff)}).`;
}

export const traps: Trap[] = [
  {
    id: 'zegar',
    title: 'Ziarno z zegara',
    claim: '„Każdy bot bierze za ziarno bieżącą sekundę — każde uruchomienie będzie inne.”',
    body: `Zegar liczony w sekundach zmienia wartość tylko raz na sekundę, a boty ruszają jeden po drugim w ułamkach sekundy.${botow(CLOCK.bots)} uruchomionych w ciągu ${fmtFixed(CLOCK.span, 1)} s dostaje tę samą sekundę, czyli to samo ziarno. To samo ziarno daje tę samą taśmę, więc wszystkie odradzają się w tych samych punktach, w tej samej kolejności. Zegar daje różne ziarna tylko rzeczom uruchamianym rzadziej niż raz na sekundę. Ziarno z licznika jest przynajmniej różne dla każdego bota — choć sąsiednie numery mają swój kłopot (następna pułapka).`,
    watch: 'Przełącz „Skąd ziarno bota” między sekundą startu a numerem z licznika i policz różne taśmy pod spodem.',
    demo: clockDemo,
    fix: { lessonId: '4.20', text: 'Jak dawać ziarna wielu botom naraz' },
  },
  {
    id: 'sasiednie',
    title: 'Sąsiednie ziarna',
    claim: `„Bot 1 ma ziarno ${fmtInt(SEED)}, bot 2 ziarno ${fmtInt(SEED + 1)} — różne ziarna, więc niezależne ciągi.”`,
    body: `Różne ziarna dają różne ciągi, ale nie niezależne. ${negDiffSentence()} W tym generatorze różnica stanów obu botów idzie ${fmtList(NEIGHBOR_DIFF.slice(0, NEIGHBOR_REP).map(fmtInt))} i powtarza się co ${fmtCount(NEIGHBOR_REP, 'krok', 'kroki', 'kroków')}. Powód: przyrost ${fmtInt(INC)} dodaje się w obu ciągach i znosi, a różnica w każdym kroku tylko mnoży się przez ${fmtInt(MULT)} (i zostają jej dwie ostatnie cyfry). Kto zna taśmę bota 1, dodaje różnicę ze wzoru i ma taśmę bota 2. Boty z sąsiednimi ziarnami odradzają się więc według wspólnego planu, a nie każdy po swojemu.`,
    watch: 'Patrz na pomarańczowy rząd różnic. Przesuń ziarno bota 1 — niebieskie rzędy się zmieniają, rząd różnic nie.',
    demo: neighborDemo,
    fix: { lessonId: '4.11', text: 'Mieszanie ziarna, po którym sąsiednie ziarna dają niepowiązane ciągi (zob. też lekcja 4.20)' },
  },
  {
    id: 'przewidywalny',
    title: 'Wygląda losowo, więc nikt nie przewidzi',
    claim: '„Punkty wyglądają losowo, więc gracz nie zgadnie, gdzie się odrodzi.”',
    body: `Wygląd to za mało. Kto zna przepis i zobaczy jeden stan, liczy wszystkie następne — dokładnie tak, jak liczy je gra. Przepis nie jest tajemnicą: popularne generatory są opisane w dokumentacji. Tu wystarczy podejrzeć stan ${stateText(OBSERVED)}, żeby przewidzieć ${fmtInt(PREDICT.ahead)} kolejnych odrodzeń bez pomyłki. W grze chodzi o uczciwość rozgrywki, w zabezpieczeniach — o coś poważniejszego.`,
    watch: `Kliknij „przewidź ${fmtInt(PREDICT.ahead)} następnych” i porównaj dolny rząd z górnym.`,
    demo: predictDemo,
    fix: { lessonId: '4.10', text: 'Odtworzenie stanu generatora z jego wyników (generatory odporne na przewidywanie: lekcja 4.20)' },
  },
];

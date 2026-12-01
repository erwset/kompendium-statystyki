/**
 * Lekcja 12.3 — Niepewność mapy: bootstrap po sesjach daje drugą mapę (przedziały, dolna granica, powtarzalność).
 */
import { ease, lerp } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList } from '../../engine/format';
import type { Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  B_SHARE,
  CELLS,
  CELL_B,
  DEFAULT_SEED_12_3,
  E_COUNT,
  HOT,
  N_SESSIONS,
  RESAMPLES,
  SAMPLES,
  INTERVAL_S,
  SHOWN,
  SPOTS,
  TYPICAL,
  equalMap,
  inclusionChance,
  mapStats,
  missChance,
  sessionPart,
  shownResamples,
  spotCells,
  stepNo,
  worldOf,
  type MapStats,
  type Shown,
  type Spot,
} from './model';
import { axisTopOf, fix2, mapScene, pct2, range2, spotTable, type MapScene } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  value: readonly number[];
  spots: Record<Spot, number>;
  boot: MapStats | null;
  shown: Shown | null;
}

export const SPOT_PLACE: Record<Spot, string> = {
  A: 'przy konsoli',
  B: 'w kącie przy wyjściu',
  C: 'przy tablicy wyników',
  D: 'na otwartej podłodze',
  E: 'przy schodach',
};

const params: ParamDef[] = [
  { id: 'widok', label: 'Widok', kind: 'choice', default: 'ukos', options: [{ value: 'ukos', label: 'z ukosa' }, { value: 'gora', label: 'z góry' }] },
];

const setup = (env: Env): State => {
  const value = equalMap(worldOf(env.seed));
  return { phase: 0, value, spots: spotCells(value), boot: null, shown: null };
};

const sure = (st: MapStats, s: State): Spot[] => SPOTS.filter((sp) => st.lower[s.spots[sp]] > TYPICAL);
const noise = (st: MapStats, s: State): Spot[] => SPOTS.filter((sp) => !(st.lower[s.spots[sp]] > TYPICAL));
const listOr = (xs: Spot[], none: string): string => (xs.length ? fmtList(xs) : none);

const CAPTIONS = [
  `Podłoga Areny: ${fmtCount(CELLS, 'komórka', 'komórki', 'komórek')} po 1 m.`,
  'Wysokość słupka = udział czasu w komórce. Płaszczyzna = próg 2 × typowa komórka.',
  'Klocki z przodu: ile razy każda sesja trafiła do próby.',
  `Rękaw = przedział 95% z ${fmtInt(RESAMPLES)} map bootstrapowych.`,
  'W głębi mapa ostrożna: wysokość = dolna granica. Płaszczyzna na niej = typowa komórka.',
  'Pomarańczowy: wkład jednej sesji do słupka B. Klocki z przodu: wkład każdej sesji do B.',
  'Tabela: wartość, przedział i powtarzalność pięciu miejsc.',
  'Werdykt: dolna granica nad typową komórką = wiarygodne.',
];

function sceneOf(s: State, env: Env, over: Partial<MapScene> = {}): SceneSpec {
  const w = worldOf(env.seed), st = s.boot, all = mapStats(env.seed), p = s.phase;
  const rowB = w.shares.map((sh) => sh[CELL_B] * 3);
  const base: MapScene = {
    bars: p >= 1 ? s.value : s.value.map(() => 0),
    sleeves: st && p >= 3 ? { lower: st.lower, upper: st.upper } : null,
    second: st && p >= 4 ? st.lower : null,
    two: p >= 4,
    plane: p >= 1 ? HOT : null,
    spots: s.spots,
    part: p === 5 ? { cell: CELL_B, share: sessionPart(w, w.bSession, CELL_B) } : null,
    row: p === 2 && s.shown ? s.shown.mult[SHOWN - 1].map((m) => m * 0.3) : p === 5 ? rowB : null,
    rowColor: p === 5 ? (k) => (k === w.bSession ? 'orange' : 'blue') : undefined,
    counter: p === 2 ? `${fmtInt(RESAMPLES)} map bootstrapowych odłożonych` : undefined,
    axisTop: axisTopOf(all.upper),
    top: env.params.widok === 'gora',
    caption: CAPTIONS[p],
    overlays: st && p >= 6 ? [spotTable(st, s.spots, { verdict: p >= 7 })] : undefined,
    info: (c) => {
      const sp = SPOTS.find((k) => s.spots[k] === c);
      const head = `${sp ? `${sp}: ` : ''}${pct2(s.value[c])} czasu`;
      return st && p >= 3 ? `${head}; przedział ${range2(st.lower[c], st.upper[c])}; powtarzalność ${fix2(st.rep[c])}` : head;
    },
  };
  return mapScene({ ...base, ...over });
}

const view = (s: State, env: Env): SceneSpec => sceneOf(s, env);

// ───────────────────────────── predykcja ─────────────────────────────

export const PREDICT_JUMP = '12.3-p-skacze';
/** Miejsce o największym błędzie (remisy razem). */
export function mostJumpy(st: MapStats, spots: Record<Spot, number>): Spot[] {
  const best = Math.max(...SPOTS.map((sp) => st.se[spots[sp]]));
  return SPOTS.filter((sp) => st.se[spots[sp]] >= best - 1e-12);
}
const predictJump: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_JUMP,
  title: 'która komórka skacze',
  prompt: 'Za chwilę złożymy tysiące map z wylosowanych sesji. **Która z pięciu komórek będzie najbardziej skakać między tymi mapami?**',
  input: { type: 'choice', options: SPOTS.map((sp) => ({ id: sp, text: `${sp} — ${SPOT_PLACE[sp].split(' (')[0]}` })) },
  hints: [
    'Pomyśl, ile sesji składa się na jasność każdej komórki.',
    'Komórka, którą robi wiele sesji po trochu, zmienia się mało, gdy jedną sesję zabraknie.',
    'Jeśli komórkę robi jedna sesja, to raz jest ona w próbie, raz nie — wartość skacze od tła do wysoka.',
  ],
  explanation: 'Najbardziej skacze komórka, którą robi jedna sesja: w części prób tej sesji nie ma wcale.',
  reveal: (answer, _state, env) => {
    const st = mapStats(env.seed), spots = spotCells(st.value), top = mostJumpy(st, spots);
    // B jest trafione zawsze (zgodne z rachunkiem: robi je jedna sesja); D (nazwana pomyłka) nigdy.
    const ok = answer === 'B' || (answer !== 'D' && top.includes(String(answer) as Spot));
    const sp = top[0];
    return {
      truthText: `${fmtList(top)} (błąd ${fmtFixed(st.se[spots[sp]] * 100, 2)} punktu procentowego)`,
      verdict: ok ? 'trafione' : 'daleko',
      comment:
        sp === 'B'
          ? 'B robi jedna sesja: raz jest w próbie, raz jej nie ma, więc B skacze od samego tła do wysoka. D jest blade, ale tło składa się z wielu sesji, więc chwieje się mniej.'
          : `W tym losowaniu najbardziej skacze ${fmtList(top)}. Bladość nie oznacza chwiejności: liczy się, ile sesji robi komórkę.`,
    };
  },
  samples: { correct: 'B', wrong: 'D' },
};

// ───────────────────────────── wzory ─────────────────────────────

const typicalFormula = (): LiveFormula => ({
  result: { label: 'typowa komórka [%]', value: TYPICAL * 100, text: fmtFixed(TYPICAL * 100, 2) },
  expr: [{ label: 'cały czas [%]', value: 100, text: '100' }, '/', { label: 'liczba komórek', value: CELLS, text: fmtInt(CELLS) }],
});
const hotFormula = (): LiveFormula => ({
  result: { label: 'próg „gorącej” komórki [%]', value: HOT * 100, text: fmtFixed(HOT * 100, 2), tag: 'prog' },
  expr: ['2', '×', { label: 'typowa komórka [%]', value: TYPICAL * 100, text: fmtFixed(TYPICAL * 100, 2) }],
});
const seFormula = (s: State, sp: Spot): LiveFormula => {
  const st = s.boot!, c = s.spots[sp];
  return {
    result: { label: `błąd komórki ${sp} [punkty procentowe]`, value: st.se[c] * 100, text: fmtFixed(st.se[c] * 100, 2), tag: 'niepewnosc' },
    expr: [{ label: `odchylenie standardowe ${fmtInt(RESAMPLES)} wartości komórki ${sp} w mapach bootstrapowych`, value: st.se[c] * 100, text: fmtFixed(st.se[c] * 100, 2), tag: 'niepewnosc' }],
  };
};
export const inclusionFormula = (): LiveFormula => ({
  result: { label: 'szansa, że sesja z kąta trafi do próby', value: inclusionChance(N_SESSIONS), text: fmtFixed(inclusionChance(N_SESSIONS), 3) },
  expr: ['1', '−', { label: `szansa, że nie trafi w żadnym z ${fmtInt(N_SESSIONS)} losowań: (${N_SESSIONS - 1} / ${N_SESSIONS}) do potęgi ${N_SESSIONS}`, value: missChance(N_SESSIONS), text: fmtFixed(missChance(N_SESSIONS), 3) }],
});
const repFormula = (s: State, sp: Spot): LiveFormula => {
  const st = s.boot!, c = s.spots[sp], k = Math.round(st.rep[c] * st.resamples);
  return {
    result: { label: `powtarzalność ${sp}`, value: st.rep[c], text: fix2(st.rep[c]), tag: 'prog' },
    expr: [{ label: 'mapy z komórką ponad progiem', value: k, text: fmtInt(k) }, '/', { label: 'wszystkie mapy', value: st.resamples, text: fmtInt(st.resamples) }],
  };
};

// ───────────────────────────── kroki ─────────────────────────────

const spotValues = (s: State, xs: readonly number[]): string => fmtList(SPOTS.map((sp) => `${sp} ${pct2(xs[s.spots[sp]])}`));
const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
const above = (s: State): Spot[] => SPOTS.filter((sp) => s.value[s.spots[sp]] > HOT);

function shownSpread(s: State, sp: Spot): string {
  const xs = s.shown!.maps.map((m) => m[s.spots[sp]]);
  return `od ${fmtFixed(Math.min(...xs) * 100, 2)} do ${pct2(Math.max(...xs))}`;
}

const steps: Array<Step<State>> = [
  {
    id: 'mapa',
    title: 'Mapa i pięć kandydatów',
    controls: ['widok'],
    what: (s) => {
      const up = above(s), down = SPOTS.filter((sp) => !up.includes(sp));
      return `${sesji(N_SESSIONS)} w Arenie, każda po ${fmtInt(SAMPLES)} próbek co ${fmtInt(INTERVAL_S)} s. Każdą sesję zamieniamy na udziały komórek i bierzemy średnią: to mapa „każda sesja tyle samo” z lekcji 12.2. Typowa komórka dostałaby 100% / ${fmtInt(CELLS)} = ${pct2(TYPICAL)} czasu. Kandydatem na [[gorący punkt]] (hotspot) jest komórka co najmniej dwa razy jaśniejsza: 2 × ${fmtFixed(TYPICAL * 100, 2)} = ${pct2(HOT)}.

Pięć zaznaczonych miejsc: ${spotValues(s, s.value)}. ${down.length === 0 ? 'Wszystkie pięć wychodzi ponad próg.' : `Ponad próg wychodzi ${listOr(up, 'żadne')}; ${fmtList(down)} w tym losowaniu nie.`}`;
    },
    why: `Jedna mapa to jeden tydzień i jedne ${sesji(N_SESSIONS)}. Nie mówi, które jaśnienie jest stabilne, a które zrobiło kilka przypadkowych sesji. W kroku ${stepNo('bootstrap')} sprawdzimy to losowaniem.`,
    formulas: () => [typicalFormula(), hotFormula()],
    apply: (s) => ({ ...s, phase: 1 }),
    animate: {
      duration: 1.6,
      lead: 'Stawiamy słupki mapy nad podłogą Areny.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneOf(next, env, { bars: next.value.map((v) => v * ease(t)) })),
    },
  },
  {
    id: 'bootstrap',
    title: `Bootstrap po sesjach: ${fmtInt(RESAMPLES)} map`,
    predict: predictJump,
    controls: ['widok'],
    what: (s) => {
      const m = s.shown!.mult[SHOWN - 1], miss = m.filter((x) => x === 0).length, most = Math.max(...m);
      return `Losujemy ${fmtInt(N_SESSIONS)} sesji ze zwracaniem: jedna sesja może trafić do próby kilka razy, inna wcale (wysokość klocka z przodu = ile razy). Z wylosowanych sesji składamy mapę tym samym sposobem i odkładamy. To [[bootstrap grupowy]] (cluster bootstrap): losujemy całe sesje, bo próbki jednej sesji nie są od siebie niezależne. Tu każda z ${fmtInt(N_SESSIONS)} sesji to inny gracz, więc sesja jest jednostką. Gdy gracz ma kilka sesji, losujemy całych graczy (lekcja 12.1).

Na scenie ${fmtInt(SHOWN)} pierwszych powtórzeń, resztę liczymy od razu: razem ${fmtInt(RESAMPLES)} map. W ostatniej pokazanej próbie ${fmtCount(miss, 'sesja nie trafiła', 'sesje nie trafiły', 'sesji nie trafiło')} ani razu, a najczęstsza trafiła ${fmtCount(most, 'raz', 'razy', 'razy')}. W ${fmtInt(SHOWN)} pokazanych mapach komórka A wahała się ${shownSpread(s, 'A')}, a komórka B ${shownSpread(s, 'B')}.`;
    },
    why: 'Każda mapa bootstrapowa to „inny tydzień”, jaki mógł się zdarzyć z podobnymi graczami. Rozrzut tych map w komórce mówi, ile jej jasności zawdzięczamy przypadkowi. Ten rozrzut jest w każdej komórce inny.',
    apply: (s, env) => ({ ...s, phase: 2, boot: mapStats(env.seed), shown: shownResamples(env.seed) }),
    animate: {
      duration: 7,
      lead: 'Losujemy sesje ze zwracaniem i składamy z nich pierwsze mapy.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const sh = next.shown!, cut = 0.85;
        if (t < cut) {
          const i = Math.min(SHOWN - 1, Math.floor((t / cut) * SHOWN));
          return sceneOf(next, env, { bars: sh.maps[i], row: sh.mult[i].map((m) => m * 0.3), counter: `powtórzenie ${fmtInt(i + 1)} z ${fmtInt(RESAMPLES)}` });
        }
        const u = ease((t - cut) / (1 - cut));
        return sceneOf(next, env, { bars: sh.maps[SHOWN - 1].map((v, c) => lerp(v, next.value[c], u)) });
      },
    },
  },
  {
    id: 'przedzial',
    title: 'Błąd i przedział komórki',
    controls: ['widok'],
    what: (s) => {
      const st = s.boot!, a = s.spots.A, b = s.spots.B;
      return `W każdej komórce mamy teraz ${fmtInt(RESAMPLES)} wartości z map bootstrapowych. Błąd komórki to odchylenie standardowe tych wartości. Przedział 95% to [[przedział percentylowy]] (percentile interval): od 2,5. do 97,5. percentyla tych wartości. Na słupkach pojawiają się rękawy od dolnej do górnej granicy.

A: ${pct2(st.value[a])}, przedział ${range2(st.lower[a], st.upper[a])}. B: ${pct2(st.value[b])}, przedział ${range2(st.lower[b], st.upper[b])}. Rękawy razem tworzą [[mapa niepewności|mapę niepewności]] (uncertainty map).`;
    },
    why: 'Mapa niepewności mówi, ile jasności komórki jest pewne. O pewności mówi dolny brzeg rękawa, a nie wysokość słupka: wysoki słupek, którego rękaw sięga prawie do zera (B), to słabszy dowód niż niższy słupek, którego rękaw kończy się wysoko nad typową komórką (C).',
    formulas: (s) => [seFormula(s, 'A'), seFormula(s, 'B')],
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'ostrozna',
    title: 'Mapa ostrożna',
    controls: ['widok'],
    what: (s) => {
      const st = s.boot!;
      return `W głębi stawiamy drugą mapę: wysokość = dolna granica przedziału. Płaszczyzna na niej to typowa komórka (${pct2(TYPICAL)}). Dolne granice: ${spotValues(s, st.lower)}. Nad typową komórką zostają: ${listOr(sure(st, s), 'żadne')}; spadają pod nią: ${listOr(noise(st, s), 'żadne')}.`;
    },
    why: `Dolna granica to „co najmniej tyle”: wartość, której najpewniej nie zmyje kolejny tydzień danych. Na mapie ostrożnej zostaje to, czego trudno wytłumaczyć przypadkiem w tej jednej komórce. Przy wielu komórkach naraz jedna–dwie mogą przejść same z siebie — wrócimy do tego w kroku ${stepNo('odpowiedz')}.`,
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'jedna-sesja',
    title: 'Dlaczego B skacze: jedna sesja',
    controls: ['widok'],
    what: (s, env) => {
      const w = worldOf(env.seed), part = sessionPart(w, w.bSession, CELL_B);
      return `Rozkładamy słupek B na sesje. Jedna sesja stała w kącie przez ${fmtFixed(B_SHARE * 100, 0)}% swojego czasu. Jej wkład (pomarańczowy) to ${pct2(part)} z ${pct2(s.value[s.spots.B])} całego słupka; to [[dominacja sesji]] (session dominance). Pozostałe ${sesji(N_SESSIONS - 1)} daje resztę.

Ta sesja trafia do próby bootstrapowej z szansą 1 − (${N_SESSIONS - 1} / ${N_SESSIONS}) do potęgi ${N_SESSIONS} = 1 − ${fmtFixed(missChance(N_SESSIONS), 3)} = ${fmtFixed(inclusionChance(N_SESSIONS), 3)}. Gdy jej nie ma, B ma tylko tło.`;
    },
    why: 'Gorący punkt jednego gracza jest prawdziwy dla tego gracza, nie dla graczy. Bootstrap po sesjach to wyłapuje: raz ta sesja jest w próbie, raz nie, stąd szeroki rękaw B.',
    formulas: () => [inclusionFormula()],
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'powtarzalnosc',
    title: 'Powtarzalność',
    controls: ['widok'],
    what: (s) => {
      const st = s.boot!;
      return `Liczymy, w ilu mapach bootstrapowych komórka wychodzi ponad próg ${pct2(HOT)}. To [[powtarzalność gorącego punktu]] (hotspot reproducibility): ${fmtList(SPOTS.map((sp) => `${sp} ${fix2(st.rep[s.spots[sp]])}`))}. B przekracza próg prawie tylko wtedy, gdy w próbie jest sesja z kąta (szansa ${fmtFixed(inclusionChance(N_SESSIONS), 3)} z kroku ${stepNo('jedna-sesja')}). Powtarzalność wychodzi inna, bo jedna kopia tej sesji nie zawsze wystarcza, a czasem samo tło przekracza próg.`;
    },
    why: (s) => {
      const rep = (sp: Spot): number => s.boot!.rep[s.spots[sp]];
      const per100 = (x: number): string => `w ${fmtInt(Math.round(x * 100))} na 100`;
      const ac = Math.min(rep('A'), rep('C'));
      return `To jedna liczba, którą rozumie projektant: B wychodzi gorące ${per100(rep('B'))} bootstrapowych wersji naszego tygodnia. Miejsca, które robią wszystkie sesje (A, C), wychodzą gorące ${ac >= 0.95 ? 'prawie zawsze' : `co najmniej ${per100(ac)}`}; E, które robi ${fmtInt(E_COUNT)} z ${fmtInt(N_SESSIONS)} sesji, ${per100(rep('E'))}. To miara stabilności w naszych danych, nie szansa powtórzenia z nowymi graczami: dla komórki wybranej dlatego, że wyszła najjaśniejsza, zawyża tę szansę (klątwa zwycięzcy).`;
    },
    formulas: (s) => [repFormula(s, 'B'), repFormula(s, 'D')],
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    controls: ['widok'],
    what: (s) => {
      const st = s.boot!, ok = sure(st, s);
      const dNote = ok.includes('D')
        ? ` D przeszło regułę, choć to przypadek w tle: przy ${fmtCountCase(CELLS, 'komórce', 'komórkach')} jedna–dwie przechodzą same z siebie (pułapka 2). Takie miejsce sprawdź na danych z kolejnego tygodnia, zanim wydasz na nie budżet.`
        : '';
      const eNote = ok.includes('E')
        ? ''
        : ` E jest prawdziwe, ale robi je tylko ${fmtInt(E_COUNT)} z ${fmtInt(N_SESSIONS)} sesji, więc w tym losowaniu dolna granica (${pct2(st.lower[s.spots.E])}) nie sięga typowej komórki. Przy tak małej grupie sesji potrzeba więcej danych.`;
      return `Wiarygodne (dolna granica nad typową komórką): ${listOr(ok, 'żadne')}. Szum: ${listOr(noise(st, s), 'żadne')}.

Skąd to się bierze w tym świecie: A to konsola, przy której stoi każda sesja. C to tablica wyników: każdy stoi przy niej krótko, ale stoją wszyscy. E to schody, z których korzysta ${fmtInt(E_COUNT)} z ${fmtInt(N_SESSIONS)} sesji, więc trzeba sprawdzić, czyje to sesje. B zrobiła jedna sesja. D to najjaśniejsza komórka tła, czyli przypadek.${dNote}${eNote}`;
    },
    why: `Budżet idzie na miejsca z dolną granicą nad typową komórką, a nie na najwyższe słupki. Przy ${fmtCountCase(CELLS, 'komórce', 'komórkach')} kilka „gorących” z samego przypadku to norma; formalną poprawkę na wiele komórek naraz pokazują lekcje 8.H5 i 12.4.`,
    apply: (s) => ({ ...s, phase: 7 }),
  },
];

const lesson: Lesson<State> = {
  id: '12.3',
  title: 'Które gorące miejsca na mapie Areny są prawdziwe?',
  part: 12,
  level: 'rdzeń',
  requires: ['12.2', '6.9'],
  defaultSeed: DEFAULT_SEED_12_3,
  question: `Mapa „każda sesja tyle samo” podłogi Areny z ${fmtInt(N_SESSIONS)} sesji ma komórki 1 m. Typowa komórka dostaje ${pct2(TYPICAL)} czasu. Projektant zaznaczył pięć jasnych miejsc: ${fmtList(SPOTS.map((sp) => `**${sp}** ${SPOT_PLACE[sp]}`))}. Na które warto wydać budżet (nowe eksponaty, poprawki wydajności), a które to szum?`,
  params,
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};
export default lesson;

/**
 * Lekcja 5.17 — Próbkowanie w przestrzeni 3D: siatka, losowo, „równe, ale losowe”, warstwy w przestrzeni,
 * przydział optymalny i pytanie „średnia czego?”.
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtSigned, krotnie } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step, Vec3 } from '../../engine/types';
import { mean } from '../../stats/describe';
import { gridPointsInBox } from '../../world';
import {
  BOX, GRID_AXES, HEAD_Y, N_EAST_OPT, N_PROBES, PLAYER_EAST, POISSON_MIN, SHARE, TARGETS, TRUTH, X_SPLIT,
  estimate, histCounts, layerPoints, neymanEast, plan, playerPoints, runSet, seRandom, seStrata, spreadOf,
  targetValue, type Method, type Plan, type Target,
} from './model';
import { DIGITS_MS, DIGITS_SE, arenaFrame, arenaScene } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export const DEFAULT_SEED_517 = 7;
export const STREAM_TARGET = 40;
export const PREDICT_GRID = '5.17-p-siatka';

export interface State {
  phase: number;
  method: Method | null;
  nEast: number;
  target: Target;
  probes: Vec3[];
  counts: number[];
  reps: number;
  spread: number;
  meanEst: number;
  firstEst: number;
  spreadRandom: number;
}

const ms = (x: number): string => `${fmtFixed(x, DIGITS_MS)} ms`;
const se = (x: number): string => `${fmtFixed(x, DIGITS_SE)} ms`;
const sdShown = (x: number): number => Number(x.toFixed(1));
const SD_W = sdShown(TRUTH.west.sd), SD_E = sdShown(TRUTH.east.sd), SD_ALL = Number(TRUTH.sdAll.toFixed(2));
const powt = (n: number): string => fmtCount(n, 'powtórzenie', 'powtórzenia', 'powtórzeń');
const zPowt = (n: number): string => fmtCountCase(n, 'powtórzenia', 'powtórzeń');

export const UKLAD: Array<{ value: Method; label: string }> = [
  { value: 'drganie', label: 'warstwowo z drganiem' },
  { value: 'poisson', label: 'dysk Poissona' },
  { value: 'halton', label: 'ciąg Haltona' },
];
export const TARGET_LABEL: Record<Target, string> = {
  objetosc: 'po objętości', podloga: 'na podłodze', glowa: 'na wysokości głowy', trasy: 'wzdłuż tras graczy',
};
const ukladOf = (env: Env): Method => (UKLAD.some((o) => o.value === env.params.uklad) ? (env.params.uklad as Method) : 'drganie');
const eastOf = (env: Env): number => Math.min(N_PROBES - 1, Math.max(1, Math.round(Number(env.params.wschod ?? N_EAST_OPT))));
const targetOf = (env: Env): Target => (TARGETS.includes(env.params.czego as Target) ? (env.params.czego as Target) : 'objetosc');

function fromEstimates(s: State, probes: Vec3[], est: readonly number[], extra: Partial<State> = {}): State {
  return { ...s, ...extra, probes, counts: histCounts(est).counts, reps: est.length, spread: spreadOf(est), meanEst: mean(est), firstEst: est[0] };
}
const withPlan = (s: State, env: Env, p: Plan, phase: number): State => {
  const r = runSet(env, p);
  return fromEstimates(s, r.first, r.estimates, { phase, method: p.method, nEast: p.nEast });
};

/** Sondy ustawione pod inne pytanie (podłoga, głowa, trasy) i ich oszacowania z 1 000 powtórzeń. */
const targetCache = new Map<string, { first: Vec3[]; est: number[] }>();
function targetRun(env: Env, t: Target): { first: Vec3[]; est: number[] } {
  if (t === 'objetosc') { const r = runSet(env, plan('drganie')); return { first: r.first, est: r.estimates }; }
  const key = `${env.seed}:${t}`;
  const hit = targetCache.get(key);
  if (hit) return hit;
  const rng = env.rng(STREAM_TARGET + TARGETS.indexOf(t));
  let first: Vec3[] = [];
  const est: number[] = [];
  for (let r = 0; r < 1000; r++) {
    const pts = t === 'trasy' ? playerPoints(N_PROBES, rng) : layerPoints(N_PROBES, t === 'podloga' ? 0 : HEAD_Y, rng);
    if (r === 0) first = pts;
    est.push(estimate(pts, false));
  }
  const out = { first, est };
  if (targetCache.size > 100) targetCache.clear();
  targetCache.set(key, out);
  return out;
}

const setup = (_env: Env): State => ({
  phase: 0, method: null, nEast: N_PROBES / 2, target: 'objetosc', probes: [], counts: [], reps: 0, spread: 0, meanEst: 0, firstEst: 0, spreadRandom: 0,
});

const CAPTIONS = [
  'Szare klocki: czas klatki w środku każdego metra sześciennego (większy klocek = dłuższa klatka).',
  `Pomarańczowe kule: ${fmtInt(N_PROBES)} losowych sond. Słupki przed Areną: oszacowania z powtórzeń przebiegu.`,
  `Siatka ${GRID_AXES.join(' × ')}: każde powtórzenie stawia sondy w tych samych miejscach.`,
  'Rozmieszczenie „równe, ale losowe”: zmień je przełącznikiem.',
  `Płaszczyzna x = ${fmtInt(X_SPLIT)} m dzieli Arenę na dwie połowy po ${fmtInt(N_PROBES / 2)} sond.`,
  'Suwak przesuwa sondy między połowami.',
  'Sondy ustawione pod wybrane pytanie; przerywana kreska to odpowiedź na to pytanie.',
  `Plan nocnego przebiegu: ${fmtInt(N_PROBES - N_EAST_OPT)} sond na zachodzie, ${fmtInt(N_EAST_OPT)} na wschodzie, w każdej połowie z drganiem.`,
];

function view(s: State): SceneSpec {
  const hist = s.phase >= 2 ? {
    counts: s.counts,
    truth: s.phase === 7 ? targetValue(TRUTH, s.target) : TRUTH.volume,
    truthLabel: s.phase === 7 ? `${TARGET_LABEL[s.target]}: ${ms(targetValue(TRUTH, s.target))}` : undefined,
    note: `${powt(s.reps)}: rozrzut ${se(s.spread)}`,
  } : null;
  return arenaScene({ probes: s.probes, hist, plane: s.phase >= 5, caption: CAPTIONS[Math.max(0, s.phase - 1)] }, 1);
}

const anim = (lead: string): Step<State>['animate'] => ({
  duration: 1.6, lead,
  frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : arenaFrame(view(prev), view(next), ease(t))),
});

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });

// ───────────────────────────── wzory ─────────────────────────────

export function volumeFormula(): LiveFormula {
  return {
    result: term('średnia po objętości', TRUTH.volume, ms(TRUTH.volume), 'prawda'),
    expr: [term('udział zachodu', SHARE, fmtNum(SHARE)), '×', term('średnia zachodu', TRUTH.west.mean, fmtFixed(TRUTH.west.mean, DIGITS_MS)), '+',
      term('udział wschodu', SHARE, fmtNum(SHARE)), '×', term('średnia wschodu', TRUTH.east.mean, fmtFixed(TRUTH.east.mean, DIGITS_MS))],
  };
}
export function randomSeFormula(): LiveFormula {
  const v = seRandom(SD_ALL, N_PROBES);
  return {
    result: term('błąd standardowy', v, se(v), 'oszacowania'),
    expr: [term('odchylenie pola', SD_ALL, fmtFixed(SD_ALL, 2)), '/', '√', term('liczba sond', N_PROBES, fmtInt(N_PROBES))],
    note: 'Odchylenie pola = odchylenie czasu klatki po całej objętości Areny.',
  };
}
export function gridShares(): { west: number; east: number } {
  const pts = gridPointsInBox(BOX, GRID_AXES);
  const e = pts.filter((p) => p[0] >= X_SPLIT).length / pts.length;
  return { west: 1 - e, east: e };
}
export function gridFormula(): LiveFormula {
  const g = gridShares(), v = g.west * TRUTH.west.mean + g.east * TRUTH.east.mean;
  return {
    result: term('wynik siatki', v, ms(v), 'oszacowania'),
    expr: [term('odsetek sond na zachodzie', g.west, fmtNum(g.west)), '×', term('średnia zachodu', TRUTH.west.mean, fmtFixed(TRUTH.west.mean, DIGITS_MS)), '+',
      term('odsetek sond na wschodzie', g.east, fmtNum(g.east)), '×', term('średnia wschodu', TRUTH.east.mean, fmtFixed(TRUTH.east.mean, DIGITS_MS))],
  };
}
export function strataFormulas(nW: number, nE: number): LiveFormula[] {
  const w2 = SHARE * SHARE, a = (w2 * SD_W * SD_W) / nW, b = (w2 * SD_E * SD_E) / nE, v2 = a + b, v = Math.sqrt(v2);
  return [
    { result: term('błąd standardowy²', v2, fmtNum(v2, 5)),
      expr: [term('udział zachodu²', w2, fmtNum(w2)), '×', term('odchylenie zachodu²', SD_W * SD_W, fmtNum(SD_W * SD_W)), '/', term('sond na zachodzie', nW, fmtInt(nW)), '+',
        term('udział wschodu²', w2, fmtNum(w2)), '×', term('odchylenie wschodu²', SD_E * SD_E, fmtNum(SD_E * SD_E)), '/', term('sond na wschodzie', nE, fmtInt(nE))] },
    { result: term('błąd standardowy', v, fmtFixed(v, 3), 'oszacowania'), expr: ['√', term('błąd standardowy²', v2, fmtNum(v2, 5))] },
  ];
}
export function targetFormula(t: Target): LiveFormula {
  const val = targetValue(TRUTH, t);
  if (t === 'trasy') {
    const w = TRUTH.west.meanAt(HEAD_Y), e = TRUTH.east.meanAt(HEAD_Y);
    return { result: term('średnia wzdłuż tras', val, ms(val), 'prawda'),
      expr: [term('czas graczy na zachodzie', 1 - PLAYER_EAST, fmtNum(1 - PLAYER_EAST)), '×', term('średnia zachodu na wysokości głowy', w, fmtFixed(w, DIGITS_MS)), '+',
        term('czas graczy na wschodzie', PLAYER_EAST, fmtNum(PLAYER_EAST)), '×', term('średnia wschodu na wysokości głowy', e, fmtFixed(e, DIGITS_MS))] };
  }
  if (t === 'objetosc') return volumeFormula();
  const d = TRUTH.volume - val;
  return { result: term(`średnia ${TARGET_LABEL[t]}`, val, ms(val), 'prawda'),
    expr: [term('średnia po objętości', TRUTH.volume, fmtFixed(TRUTH.volume, DIGITS_MS)), '−', term(`o ile niżej ${TARGET_LABEL[t]} (piętro)`, d, fmtFixed(d, DIGITS_MS))] };
}

// ───────────────────────────── predykcja ─────────────────────────────

const GRID_OPTIONS = [
  { id: 'lepszy', text: 'lepszy szacunek niż losowo — bliżej prawdy' },
  { id: 'przesuniety', text: 'zawsze ten sam wynik, ale przesunięty' },
  { id: 'to-samo', text: 'mniej więcej to samo co losowo' },
];
/** Podpowiedź 3 do predykcji siatki: pełny rachunek z położeń kolumn. */
function gridHint3(): string {
  const xs = [...new Set(gridPointsInBox(BOX, GRID_AXES).map((p) => Number(p[0].toFixed(6))))].sort((a, b) => a - b);
  const nE = xs.filter((x) => x >= X_SPLIT).length, g = gridShares(), v = g.west * TRUTH.west.mean + g.east * TRUTH.east.mean;
  return `Kolumny siatki stoją w x = ${xs.map((x) => fmtNum(x)).join('; ')} m. Granica połów to x = ${fmtInt(X_SPLIT)} m, więc ${fmtInt(nE)} z ${fmtInt(xs.length)} kolumn mierzy wschód: ${fmtNum(g.west)} × ${fmtFixed(TRUTH.west.mean, DIGITS_MS)} + ${fmtNum(g.east)} × ${fmtFixed(TRUTH.east.mean, DIGITS_MS)} = ${fmtFixed(v, DIGITS_MS)} ms zamiast ${fmtFixed(TRUTH.volume, DIGITS_MS)}, i tak przy każdym powtórzeniu.`;
}
const predictGrid: PredictTask = {
  kind: 'predykcja', id: PREDICT_GRID, title: 'co da siatka',
  prompt: `Bot stawia sondy w środkach komórek siatki ${GRID_AXES.join(' × ')} — za każdym razem w tych samych miejscach. **Co da taka siatka?**`,
  input: { type: 'choice', options: GRID_OPTIONS },
  hints: ['Pomyśl, co się zmienia między powtórzeniami siatki.', 'Bez losowania każde powtórzenie daje tę samą liczbę. Pytanie, czy to prawda.', gridHint3()],
  explanation: 'Siatka nie ma rozrzutu, ale może być przesunięta: tu środkowa kolumna stoi na granicy połów i mierzy wschód.',
  reveal: (answer, state) => {
    const s = state as State, d = s.meanEst - TRUTH.volume;
    const truthText = `zawsze ${ms(s.meanEst)}, przesunięcie ${fmtSigned(d, DIGITS_MS)} ms`;
    if (answer === 'przesuniety') return { truthText, verdict: 'trafione', comment: 'Zero rozrzutu nie znaczy zero błędu. Z jednego przebiegu przesunięcia nie widać.' };
    if (answer === 'lepszy') return { truthText, verdict: 'daleko', comment: 'Równość kusi, ale siatka nie ma rozrzutu, który by zdradził jej przesunięcie. Każdy przebieg powtarza ten sam błąd.' };
    return { truthText, verdict: 'daleko', comment: 'Losowe sondy dają za każdym razem inny wynik wokół prawdy. Siatka daje stały wynik obok prawdy.' };
  },
  samples: { correct: 'przesuniety', wrong: 'lepszy' },
};

/** Zysk planu z kroku 8: błędy do 3 miejsc (jak na ekranie), kwadrat ich ilorazu do 3 miejsc. */
function gainOfPlan(): { rr: number; fr: number; q: number } {
  const fr = Number(seStrata(SD_W, SD_E, N_PROBES - N_EAST_OPT, N_EAST_OPT).toFixed(3)), rr = Number(seRandom(SD_ALL, N_PROBES).toFixed(3));
  return { rr, fr, q: Number(((rr / fr) ** 2).toFixed(3)) };
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'pole', title: 'Pole i cel',
    what: `Każdy szary klocek to 1 m³ Areny, a jego rozmiar to czas klatki w jej środku. Zachód jest spokojny: średnio ${ms(TRUTH.west.mean)}, [[odchylenie standardowe]] (standard deviation) ${fmtFixed(SD_W, 1)} ms. Na wschodzie stoi rzeźba z efektami: średnio ${ms(TRUTH.east.mean)}, odchylenie ${fmtFixed(SD_E, 1)} ms. Pole zmienia się w trzech kierunkach: fala w poziomie, a pod sufitem klatki są dłuższe niż przy podłodze.\n\n**Średnia po objętości** = ${fmtNum(SHARE)} × ${fmtFixed(TRUTH.west.mean, DIGITS_MS)} + ${fmtNum(SHARE)} × ${fmtFixed(TRUTH.east.mean, DIGITS_MS)} = ${fmtFixed(TRUTH.volume, DIGITS_MS)} ms. Zna ją tylko generator. Bot zna tylko swoje **sondy** — sonda to punkt pomiaru: bot stawia tam kamerę i mierzy czas klatki.`,
    why: 'To [[populacja]] i prawda, z którą porównamy każdy sposób rozmieszczenia sond. W prawdziwym przebiegu bota jej nie znamy — dlatego liczy się, jak daleko od niej trafia dany sposób.',
    formulas: () => [volumeFormula()],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'losowo', title: `${fmtInt(N_PROBES)} sond losowo`,
    what: (s) => `Bot losuje ${fmtInt(N_PROBES)} sond tak, że każdy metr sześcienny ma tę samą szansę ([[punkt jednostajnie losowy]], lekcja 2.12), i liczy średnią z ich pomiarów. W tym losowaniu: ${ms(s.firstEst)}. Powtarzamy cały przebieg ${fmtInt(s.reps)} razy: słupki przed Areną to ${fmtInt(s.reps)} takich [[oszacowanie|oszacowań]] (estimates). Ich odchylenie, czyli rozrzut oszacowania, wyszło ${se(s.spread)}.`,
    why: `To punkt odniesienia, jak [[prosta próba losowa]] w lekcji 5.3. Wzór na [[błąd standardowy]] (standard error) przewiduje ten rozrzut bez powtarzania przebiegu: ${fmtFixed(SD_ALL, 2)} / √${fmtInt(N_PROBES)} = ${se(seRandom(SD_ALL, N_PROBES))}.`,
    formulas: () => [randomSeFormula()],
    apply: (s, env) => { const n = withPlan(s, env, plan('losowo'), 2); return { ...n, spreadRandom: n.spread }; },
    animate: anim('Bot rozstawia sondy losowo i powtarza przebieg wiele razy.'),
  },
  {
    id: 'siatka', title: 'Siatka', predict: predictGrid,
    what: (s) => {
      const g = gridShares();
      return `Sondy w środkach ${GRID_AXES.join(' × ')} = ${fmtInt(GRID_AXES[0] * GRID_AXES[1] * GRID_AXES[2])} komórek (każda ${fmtNum((BOX.max[0] - BOX.min[0]) / GRID_AXES[0])} × ${fmtNum((BOX.max[1] - BOX.min[1]) / GRID_AXES[1])} × ${fmtNum((BOX.max[2] - BOX.min[2]) / GRID_AXES[2])} m). To [[próbkowanie systematyczne]] (zob. 5.4) w trzech wymiarach. Nic tu nie jest losowe, więc każde z ${powt(s.reps)} daje ${ms(s.meanEst)}: rozrzut 0, ale wynik jest przesunięty o ${fmtSigned(s.meanEst - TRUTH.volume, DIGITS_MS)} ms.\n\nSkąd to przesunięcie: środkowa kolumna sond stoi dokładnie na granicy x = ${fmtInt(X_SPLIT)} m i mierzy już wschód. Na wschodzie stoi ${fmtNum(g.east * 100)}% sond, choć wschód to ${fmtNum(SHARE * 100)}% objętości: ${fmtNum(g.west)} × ${fmtFixed(TRUTH.west.mean, DIGITS_MS)} + ${fmtNum(g.east)} × ${fmtFixed(TRUTH.east.mean, DIGITS_MS)} = ${fmtFixed(s.meanEst, DIGITS_MS)} ms.`;
    },
    why: 'Równe rozłożenie nie chroni przed układem pola. Siatka trafia za każdym razem w te same miejsca, więc jej błąd się nie uśrednia — a z jednego przebiegu nie widać go wcale.',
    formulas: () => [gridFormula()],
    apply: (s, env) => withPlan(s, env, plan('siatka'), 3),
    animate: anim('Sondy przechodzą do środków komórek siatki.'),
  },
  {
    id: 'rowne-losowe', title: 'Równe, ale losowe', controls: ['uklad'],
    what: (s, env) => {
      const m = ukladOf(env), name = UKLAD.find((o) => o.value === m)!.label;
      return `Trzy sposoby łączą losowanie z równym rozłożeniem: [[warstwowo z drganiem]] (jittered (stratified) sampling) — po jednej losowej sondzie w każdej z ${fmtInt(N_PROBES)} komórek siatki z kroku 3; [[dysk Poissona]] (Poisson disk sampling) — sondy losowane po kolei, z odrzuceniem każdej bliższej niż ${fmtNum(POISSON_MIN)} m od już postawionej; [[ciąg Haltona]] (Halton sequence) — punkty ciągu, który wypełnia przestrzeń równo, przesunięte razem o losowy wektor.\n\nTeraz: ${name}. Z ${zPowt(s.reps)} rozrzut ${se(s.spread)} (losowo: ${se(s.spreadRandom)}); średnia powtórzeń ${ms(s.meanEst)} przy prawdzie ${ms(TRUTH.volume)}.`;
    },
    formulas: (s) => {
      const d = Math.round(100 * Number(s.meanEst.toFixed(2)) - 100 * Number(TRUTH.volume.toFixed(2))) / 100 || 0;
      return [{
      result: term('przesunięcie', d, fmtFixed(d, 2), 'oszacowania'),
      expr: [term('średnia oszacowań z powtórzeń', s.meanEst, fmtFixed(s.meanEst, 2), 'oszacowania'), '−', term('prawda', TRUTH.volume, fmtFixed(TRUTH.volume, 2), 'prawda')],
      note: 'Przesunięcie bliskie zera: sposób trafia średnio w prawdę.',
    }];
    },
    why: 'Losowość usuwa przesunięcie siatki (żadna sonda nie siedzi na stałe na granicy), a równe rozłożenie zmniejsza rozrzut (nie ma pustych kieszeni ani skupisk). Najlepsze cechy obu sposobów naraz.',
    apply: (s, env) => withPlan(s, env, plan(ukladOf(env)), 4),
    animate: anim('Sondy przechodzą w rozmieszczenie równe, ale losowe.'),
  },
  {
    id: 'warstwy', title: 'Warstwy w przestrzeni',
    what: (s) => {
      const nW = N_PROBES / 2;
      return `Płaszczyzna x = ${fmtInt(X_SPLIT)} m dzieli Arenę na dwie [[warstwa|warstwy]] (strata) o równej objętości. W każdej połowie bot losuje ${fmtInt(nW)} sond, a wynik łączy z udziałami objętości: oszacowanie = ${fmtNum(SHARE)} × średnia zachodu + ${fmtNum(SHARE)} × średnia wschodu.\n\nWzór z lekcji 5.7: wkład zachodu = ${fmtNum(SHARE * SHARE)} × ${fmtNum(SD_W * SD_W)} / ${fmtInt(nW)} = ${fmtNum((SHARE * SHARE * SD_W * SD_W) / nW, 5)}, wkład wschodu = ${fmtNum(SHARE * SHARE)} × ${fmtNum(SD_E * SD_E)} / ${fmtInt(nW)} = ${fmtNum((SHARE * SHARE * SD_E * SD_E) / nW, 5)}; błąd² = ${fmtNum((SHARE * SHARE * SD_W * SD_W) / nW, 5)} + ${fmtNum((SHARE * SHARE * SD_E * SD_E) / nW, 5)} = ${fmtNum(seStrata(SD_W, SD_E, nW, nW) ** 2, 5)}, więc błąd standardowy ${fmtFixed(seStrata(SD_W, SD_E, nW, nW), 3)} ms. Z ${zPowt(s.reps)} wyszło ${se(s.spread)}.`;
    },
    why: `Przepis z lekcji 5.7 działa tak samo dla stref przestrzeni jak dla klas sprzętu. Różnica między połowami (${ms(TRUTH.west.mean)} i ${ms(TRUTH.east.mean)}) przestaje wchodzić do błędu, bo każda połowa ma stałą liczbę sond.`,
    formulas: () => strataFormulas(N_PROBES / 2, N_PROBES / 2),
    apply: (s, env) => withPlan(s, env, plan('warstwy'), 5),
    animate: anim('Płaszczyzna dzieli Arenę, a sondy rozchodzą się po równo do obu połów.'),
  },
  {
    id: 'przydzial', title: 'Więcej sond tam, gdzie pole skacze', controls: ['wschod'],
    what: (s) => {
      const a = SHARE * SD_W, b = SHARE * SD_E, nW = N_PROBES - s.nEast;
      const optW = N_PROBES - neymanEast(SD_W, SD_E, N_PROBES);
      return `[[przydział optymalny|Przydział optymalny]] z lekcji 5.7: liczba sond w połowie jest proporcjonalna do iloczynu udział objętości × odchylenie. Zachód: ${fmtNum(SHARE)} × ${fmtFixed(SD_W, 1)} = ${fmtFixed(a, 2)}; wschód: ${fmtNum(SHARE)} × ${fmtFixed(SD_E, 1)} = ${fmtFixed(b, 2)}; suma ${fmtFixed(a, 2)} + ${fmtFixed(b, 2)} = ${fmtFixed(a + b, 2)}. Zachód = ${fmtInt(N_PROBES)} × ${fmtFixed(a, 2)} / ${fmtFixed(a + b, 2)} = ${fmtNum(optW, 2)} sond, wschód = ${fmtInt(N_PROBES)} − ${fmtNum(optW, 2)} = ${fmtNum(N_PROBES - optW, 2)}.\n\nTeraz na suwaku: ${fmtInt(nW)} na zachodzie i ${fmtInt(s.nEast)} na wschodzie; błąd ze wzoru ${fmtFixed(seStrata(SD_W, SD_E, nW, s.nEast), 3)} ms, z ${zPowt(s.reps)} ${se(s.spread)}. Oszacowanie dalej łączymy z wagami po ${fmtNum(SHARE)}, bo objętości połów są równe.`;
    },
    why: 'Sondy na spokojnym zachodzie mówią prawie to samo, więc wystarczy ich kilka; sondy wydane na zmienny wschód zmniejszają błąd najbardziej. Przy tym samym budżecie dostajemy mniejszy rozrzut.',
    formulas: (s) => strataFormulas(N_PROBES - s.nEast, s.nEast),
    apply: (s, env) => withPlan(s, env, plan('warstwy', { nEast: eastOf(env) }), 6),
    animate: anim('Część sond przechodzi z zachodu na wschód.'),
  },
  {
    id: 'czego', title: 'Średnia czego?', controls: ['czego'],
    what: (s) => `To samo pole, cztery pytania: średnia ${TARGET_LABEL.objetosc} ${ms(TRUTH.volume)}, ${TARGET_LABEL.podloga} ${ms(TRUTH.floor)}, ${TARGET_LABEL.glowa} (${fmtNum(HEAD_Y)} m) ${ms(TRUTH.head)}, ${TARGET_LABEL.trasy} (${fmtNum(PLAYER_EAST * 100)}% czasu na wschodzie, głowa na ${fmtNum(HEAD_Y)} m) ${ms(TRUTH.paths)}. Wybrane: ${TARGET_LABEL[s.target]}. Sondy stoją tam, gdzie wymaga tego pytanie; średnia ${zPowt(s.reps)} wyniosła ${ms(s.meanEst)}.`,
    why: 'Rozmieszczenie sond wyznacza, jaką średnią mierzymy. Budżet pamięci efektów wolumetrycznych to pytanie o objętość. Odczucie gracza to pytanie o trasy: pozycje ważone czasem pobytu ([[średnia ważona czasem]], lekcja 5.15). Oświetlenie podłogi to pytanie o powierzchnię.',
    formulas: (s) => [targetFormula(s.target)],
    apply: (s, env) => { const t = targetOf(env), r = targetRun(env, t); return fromEstimates(s, r.first, r.est, { phase: 7, target: t, method: null }); },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź: plan przebiegu',
    what: (s) => {
      const nE = N_EAST_OPT, nW = N_PROBES - nE, f = seStrata(SD_W, SD_E, nW, nE), r = seRandom(SD_ALL, N_PROBES);
      const { rr, fr, q } = gainOfPlan();
      return `Dla średniej po objętości: ${fmtInt(nW)} sond na zachodzie i ${fmtInt(nE)} na wschodzie, w każdej połowie warstwowo z drganiem; wynik = ${fmtNum(SHARE)} × średnia zachodu + ${fmtNum(SHARE)} × średnia wschodu. Wzór dla losowych sond w połowach daje ${fmtFixed(f, 3)} ms, z ${zPowt(s.reps)} planu wyszło ${se(s.spread)}. Losowo w całej Arenie wzór daje ${fmtFixed(r, 3)} ms.\n\nTo tyle, ile dałoby ${fmtInt(N_PROBES)} × (błąd losowo / błąd planu)² = ${fmtInt(N_PROBES)} × (${fmtFixed(rr, 3)} / ${fmtFixed(fr, 3)})² = ${fmtInt(N_PROBES)} × ${fmtFixed(q, 3)} = ${fmtInt(Math.round(N_PROBES * q))} losowych sond. Gdy pytanie dotyczy graczy, sondy idą tam, gdzie gracze przebywają, z wagą czasu.`;
    },
    why: () => {
      return `Konkretny plan nocnego przebiegu: ten sam budżet ${fmtInt(N_PROBES)} sond, a rozrzut jak przy ${krotnie(gainOfPlan().q)} większej losowej próbie.`;
    },
    formulas: () => strataFormulas(N_PROBES - N_EAST_OPT, N_EAST_OPT),
    apply: (s, env) => withPlan(s, env, plan('warstwy-drganie', { nEast: N_EAST_OPT }), 8),
    animate: anim('Bot rozstawia sondy według planu: mało na zachodzie, dużo na wschodzie.'),
  },
];

const lesson: Lesson<State> = {
  id: '5.17', title: `Gdzie postawić ${fmtInt(N_PROBES)} sond, żeby zmierzyć Arenę?`, part: 5, level: 'rdzeń', requires: ['5.7'], defaultSeed: DEFAULT_SEED_517,
  question: `Zespół wydajności chce poznać średni czas klatki w Arenie dla całej jej objętości. Bot stawia kamerę-sondę w punkcie, mierzy czas klatki i przenosi się dalej. Budżet nocnego przebiegu: ${fmtInt(N_PROBES)} sond. Zachodnia połowa Areny jest prawie jednolita, we wschodniej stoi rzeźba z efektami cząsteczkowymi — czas klatki skacze tam od punktu do punktu. Jak rozmieścić sondy: siatka, losowo, warstwami? I czy „średnia po objętości” to w ogóle to, o co pytamy?`,
  params: [
    { id: 'uklad', label: 'Rozmieszczenie', kind: 'choice', default: 'drganie', options: UKLAD },
    { id: 'wschod', label: 'Sond we wschodniej połowie', kind: 'slider', default: N_EAST_OPT, min: 1, max: N_PROBES - 1, step: 1, format: (v) => fmtInt(v) },
    { id: 'czego', label: 'Średnia czego', kind: 'choice', default: 'objetosc', options: TARGETS.map((t) => ({ value: t, label: TARGET_LABEL[t] })) },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

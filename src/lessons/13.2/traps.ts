/** Lekcja 13.2 — pułapki: wybór po danych, dozbieranie przy nierozstrzygnięciu, przed/po zamiast grupy wstrzymanej. */
import { fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout, Trap } from '../../engine/types';
import {
  N_METRICS, PEEK_DAYS, SD_PLAYERS, STREAM_PEEK, STREAM_PICK, THRESHOLD, TRAP3_TRUTH, TRAP_SIMS, TREND_PER_DAY, WEEKS_PLAN, WEEKS_SHORT, Z_CI,
  type PeekTest, type PickTest, decide, decisionProbs, freqSpread, planNumbers, simulatePeekingPlan, simulatePicking, trendShift,
} from './model';
import { CAM_TOP, DECISION_COLOR, DECISION_NAME, type Interval, anyClipped, fmtEffect, fmtPP, fmtProb, scene, topActors } from './scene';

const PLAN2 = planNumbers(SD_PLAYERS, WEEKS_PLAN), PLAN1 = planNumbers(SD_PLAYERS, WEEKS_SHORT);
const SHOWN = 12;
const on = (env: Env, id: string): boolean => Boolean(env.params[id]);
const rate = (n: number, total: number): Readout => ({
  label: 'wydajemy w symulacji', value: n / total, strong: true,
  text: `${fmtProb(n / total)} z ${fmtInt(total)} testów (typowy rozrzut ±${fmtPP(100 * freqSpread(n / total, total))})`,
});
const clipNote = (iv: readonly Interval[]): string => (anyClipped(iv) ? ' Odcinki wychodzące poza oś są ucięte.' : '');

// ── pułapka 1: metryka i próg po danych ──
export const PLAN_P0 = decisionProbs(0, PLAN2.se).wydajemy;   // 0,6%
export interface PickState { picked: boolean; sims: PickTest[] }
let pickCache: { seed: number; sims: PickTest[] } | null = null;
function pickSims(env: Env): PickTest[] {
  if (pickCache?.seed !== env.seed) pickCache = { seed: env.seed, sims: simulatePicking(env.rng(STREAM_PICK), PLAN2.se, TRAP_SIMS) };
  return pickCache.sims;
}
export const pickDemo: Demo<PickState> = {
  params: [{ id: 'po_danych', label: 'wybór po danych', kind: 'toggle', default: false }],
  init: (env) => ({ picked: on(env, 'po_danych'), sims: pickSims(env) }),
  view: (s) => {
    const half = Z_CI * PLAN2.se;
    const iv: Interval[] = s.sims.slice(0, SHOWN).map((t, i) => {
      const e = s.picked ? t.ests[t.best] : t.ests[0];
      return { key: `t${i}`, lo: e - half, hi: e + half, est: e, color: DECISION_COLOR[s.picked ? t.picked : t.plan] };
    });
    return scene(topActors({ plan: PLAN2, bands: s.picked ? 0 : 1, threshold: !s.picked, intervals: iv }),
      (s.picked ? `Pierwsze ${fmtInt(SHOWN)} testów: z ${fmtInt(N_METRICS)} metryk wybrana ta z najniższym oszacowaniem, próg tuż pod nim. Kolor = decyzja.` : `Pierwsze ${fmtInt(SHOWN)} testów: metryka i próg z planu. Kolor = decyzja.`) + clipNote(iv), CAM_TOP);
  },
  readouts: (s) => {
    const n = s.sims.filter((t) => (s.picked ? t.picked : t.plan) === 'wydajemy').length;
    return [rate(n, s.sims.length), { label: 'plan ze wzoru (prawda 0)', text: fmtProb(PLAN_P0), value: PLAN_P0 },
      { label: 'ile razy częściej niż plan ze wzoru', text: krotnie(n / s.sims.length / PLAN_P0) }];
  },
};

// ── pułapka 2: podglądanie ──
export const PLAN1_P0 = decisionProbs(0, PLAN1.se).wydajemy;   // 2,5%
export interface PeekState { peeking: boolean; sims: PeekTest[] }
let peekCache: { seed: number; sims: PeekTest[] } | null = null;
/** Symulacja zależy tylko od ziarna — przełącznik jej nie zmienia, więc liczymy ją raz na ziarno. */
function peekSims(env: Env): PeekTest[] {
  if (peekCache?.seed !== env.seed) peekCache = { seed: env.seed, sims: simulatePeekingPlan(env.rng(STREAM_PEEK), 0, SD_PLAYERS, THRESHOLD, TRAP_SIMS) };
  return peekCache.sims;
}
export const peekDemo: Demo<PeekState> = {
  params: [{ id: 'podgladanie', label: 'sprawdzanie codziennie', kind: 'toggle', default: false }],
  init: (env) => ({ peeking: on(env, 'podgladanie'), sims: peekSims(env) }),
  view: (s) => {
    const iv: Interval[] = s.sims.slice(0, SHOWN).map((t, i) => {
      const [lo, hi, est] = s.peeking ? t.peekIv : t.planIv;
      return { key: `t${i}`, lo, hi, est, color: DECISION_COLOR[s.peeking ? t.peek : t.plan] };
    });
    return scene(topActors({ plan: PLAN1, bands: 0, threshold: true, intervals: iv }),
      (s.peeking ? `Pierwsze ${fmtInt(SHOWN)} testów przy prawdzie 0: przedział z dnia zatrzymania (pierwsze „wydajemy”) albo z dnia ${fmtInt(PEEK_DAYS)}.` : `Pierwsze ${fmtInt(SHOWN)} testów przy prawdzie 0: decyzja po tygodniu, przy „nierozstrzygniętym” jedno przedłużenie.`) + clipNote(iv), CAM_TOP);
  },
  readouts: (s) => {
    const n = s.sims.filter((t) => (s.peeking ? t.peek : t.plan) === 'wydajemy').length;
    return [rate(n, s.sims.length), { label: 'tydzień bez przedłużeń, ze wzoru', text: fmtProb(PLAN1_P0), value: PLAN1_P0 },
      { label: 'ile razy częściej niż ze wzoru', text: krotnie(n / s.sims.length / PLAN1_P0) }];
  },
};

// ── pułapka 3: przed/po zamiast grupy wstrzymanej (bez losowania) ──
export interface TrendState { beforeAfter: boolean; est: number }
export const trendDemo: Demo<TrendState> = {
  params: [{ id: 'przed_po', label: 'przed/po zamiast grupy wstrzymanej', kind: 'toggle', default: false }],
  init: (env) => ({ beforeAfter: on(env, 'przed_po'), est: TRAP3_TRUTH + (on(env, 'przed_po') ? trendShift() : 0) }),
  view: (s) => {
    const half = Z_CI * PLAN2.se, d = decide(s.est - half, s.est + half);
    const iv: Interval[] = [{ key: 'o', lo: s.est - half, hi: s.est + half, est: s.est, color: DECISION_COLOR[d] }];
    return scene(topActors({ plan: PLAN2, bands: 1, threshold: true, intervals: iv, intervalLabel: `typowe oszacowanie ${fmtFixed(s.est, 2)}` }),
      `Prawdziwy efekt ${fmtEffect(TRAP3_TRUTH)}; odcinek to typowy przedział (oszacowanie w środku).`, CAM_TOP);
  },
  formulas: (s): LiveFormula[] => (s.beforeAfter ? [{
    result: { label: 'przesunięcie przez trend', value: trendShift(), text: fmtFixed(trendShift(), 2) },
    expr: [{ label: 'trend na dzień', value: TREND_PER_DAY, text: fmtFixed(TREND_PER_DAY, 2) }, '×', { label: 'dni testu', value: PEEK_DAYS, text: fmtInt(PEEK_DAYS) }],
  }] : []),
  readouts: (s) => {
    const p = decisionProbs(s.est, PLAN2.se), p0 = decisionProbs(TRAP3_TRUTH, PLAN2.se);
    return [
      { label: 'szansa „wydajemy” (wzór)', text: fmtProb(p.wydajemy), value: p.wydajemy, strong: true },
      { label: 'z grupą wstrzymaną (wzór)', text: fmtProb(p0.wydajemy), value: p0.wydajemy },
      { label: 'typowa decyzja', text: DECISION_NAME[decide(s.est - Z_CI * PLAN2.se, s.est + Z_CI * PLAN2.se)] },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'po-danych', title: 'Metryka i próg dobrane po danych',
    claim: '„Najpierw zobaczę dane, potem dobiorę metrykę i próg — dane podpowiedzą, co ważne.”',
    body: `Przy ${fmtInt(N_METRICS)} metrykach z lekcji 13.1 i progu ustawianym po fakcie fałszywy „sukces” zdarza się wiele razy częściej niż w planie. Któraś metryka prawie zawsze wypadnie korzystnie przez sam szum, a próg ustawiony tuż pod jej oszacowaniem zawsze zostanie „przekroczony”. Zostaje tylko warunek, że przedział nie obejmuje zera, a ${fmtInt(N_METRICS)} szans spełnia go dużo częściej niż jedna metryka z planu. Plan ustalony z góry wiąże jedną metrykę i jeden próg, zanim padnie pierwsza liczba; resztę wolno oglądać jako [[analiza eksploracyjna|analizę eksploracyjną]], ale nie decydować na jej podstawie.`,
    watch: `Prawdziwy efekt to 0 we wszystkich metrykach. Włącz „wybór po danych” i porównaj odsetek „wydajemy” z planem (${fmtProb(PLAN_P0)} ze wzoru).`,
    demo: pickDemo,
    fix: { lessonId: '7.9', text: 'Ogród rozwidlających się ścieżek' },
  },
  {
    id: 'dozbieranie', title: 'Dozbieranie, aż będzie widać',
    claim: '„Wyszło nierozstrzygnięcie — dozbieramy, aż będzie widać.”',
    body: `Więcej danych brzmi uczciwie, ale przedłużanie tylko wtedy, gdy wynik się nie podoba, podnosi szansę fałszywego „wydajemy” — każde kolejne sprawdzenie to nowa okazja, żeby szum przeszedł przez próg ([[podglądanie wyników]]). Plan zapisuje z góry jedno przedłużenie o tydzień i decyzję po nim bez dalszych przedłużeń; taki plan prawie nie zmienia szansy fałszywego wydania.`,
    watch: `Prawda 0. Bez przełącznika: plan — decyzja po tygodniu, przy „nierozstrzygniętym” jedno przedłużenie do dnia ${fmtInt(PEEK_DAYS)}. Włącz „sprawdzanie codziennie”: ten sam test liczony co dzień od pierwszego dnia przez ${fmtInt(PEEK_DAYS)} dni i zatrzymany przy pierwszym „wydajemy”. Porównaj oba z ${fmtProb(PLAN1_P0)} dla tygodnia bez przedłużeń.`,
    demo: peekDemo,
    fix: { lessonId: '7.10', text: 'Podglądanie wyników' },
  },
  {
    id: 'przed-po', title: 'Przed/po zamiast grupy wstrzymanej',
    claim: '„Bez grupy wstrzymanej plan jest zbędny — porównam przed i po.”',
    body: `Przed/po to codzienność, ale wtedy plan jest potrzebny tym bardziej: musi nazwać, co zastępuje świat bez zmiany (przerwany szereg, grupa porównawcza), i zapisać sprawdziany zagrożeń z lekcji 11.4. Bez tego reguła decyzji działa na wyniku z obciążeniem: jeśli przycięcia i tak spadają o ${fmtNum(Math.abs(TREND_PER_DAY))} na godzinę dziennie (aktualizacje sterowników, gracze uczą się omijać ciężkie miejsca), porównanie przed/po przypisze ten spadek poprawce.`,
    watch: `Prawdziwy efekt ${fmtEffect(TRAP3_TRUTH)}. Włącz „przed/po zamiast grupy wstrzymanej”: przedział przesuwa się o trend z ${fmtInt(PEEK_DAYS)} dni, a szansa „wydajemy” rośnie, choć poprawka się nie zmieniła.`,
    demo: trendDemo,
    fix: { lessonId: '11.7', text: 'Przerwany szereg czasowy' },
  },
];

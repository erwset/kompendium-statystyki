/**
 * 14.20 — Komu zmiana pomogła: efekty zróżnicowane (pogłębienie, scena płaska).
 * Kroki 1–5 liczą na stałej tabeli sześciu segmentów (sprzęt × staż), kroki 6–7 na chmurze 400 przekrojów po fakcie.
 * Stan niesie tylko fazę, chmurę przekrojów i powtórzenia świata bez prawdziwych przekrojów (zależą od ziarna).
 */
import { ease, lerp, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  CHANCE_WINS, DEFAULT_SEED_X, EXPOSURE_FROM, IDX, N_GROUP, NEW_DAYS, REPS, S_CLOUD, S_REPS, SD_PLAYERS, SECTIONS, STEP, STEP_NEW, STEP_STRONG, TAU_SECTIONS, WINNERS, Z95,
  BH_ROWS, chanceAtLeast, contrast, drawCloud, drawReps, pTwo, r3, repStats, sectionShrunk, sectionWeight,
  type Contrast, type Section, type SegRow,
} from './model';
import {
  CAM, SLOT_DIFF, cloudActors, cloudScene, f1, f2, f3, f5, fThr, forestActors, forestScene, overallTable, range2, rowLabel, segTable, winnersTable,
  type Cloud, type Forest, type ForestRow,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; cloud: readonly Section[]; reps: readonly number[] }
export const PARAM_SHRINK = 'sciaganie';
export const PREDICT_NEW = '14.20-p-nowi';
export const PREDICT_CHANCE = '14.20-p-przypadek';
export const STEP_ORDER = ['ogolny', 'segmenty', 'interakcja', 'nowi-dawni', 'sciaganie', 'przekroje', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

const R = STEP.rows, O = STEP.overall, P = STEP.prior;
const [WD, WN, SD, MD, MN] = [R[IDX.slabyDawni], R[IDX.slabyNowi], R[IDX.sredniDawni], R[IDX.mocnyDawni], R[IDX.mocnyNowi]];
/** Różnica nowi − dawni na średnim i mocnym sprzęcie (krok 7, zadanie 2). */
const NEW_MID = contrast(R[IDX.sredniNowi], SD), NEW_STRONG = contrast(MN, MD);
/** Trzy różnice nowi − dawni (słaby, średni, mocny) połączone wagą 1 / błąd²; wagi z dwoma miejscami, błąd z trzema — jak w tekście. */
export const NEW_POOL = (() => {
  const cs = [STEP_NEW, NEW_MID, NEW_STRONG], w = cs.map((c) => Math.round(100 / c.se ** 2) / 100);
  const sumW = w.reduce((a, b) => a + b, 0), num = w.reduce((a, x, i) => a + x * cs[i].diff, 0), diff = num / sumW, se = r3(1 / Math.sqrt(sumW));
  return { cs, w, sumW, num, diff, se, lower: diff - Z95 * se, upper: diff + Z95 * se, p: pTwo(diff / se) };
})();
/** Prostszy rachunek rozrzutu jak w lekcji 14.9: wariancja sześciu efektów (przez liczbę segmentów − 1) minus średnia kwadratów błędów. */
const SIMPLE = (() => {
  const m = R.reduce((a, r) => a + r.effect, 0) / R.length, visible = r3(R.reduce((a, r) => a + (r.effect - m) ** 2, 0) / (R.length - 1)), noise = r3(R.reduce((a, r) => a + r.se ** 2, 0) / R.length);
  const variance = r3(visible - noise);
  return { visible, noise, variance, sd: Math.sqrt(variance) };
})();
const gracze = (n: number): string => fmtCount(n, 'gracz', 'gracze', 'graczy');
const z95 = fmtNum(Z95);
const winCount = WINNERS.length;
const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });
const setup = (env: Env): State => ({ phase: 0, cloud: drawCloud(env.rng(S_CLOUD)), reps: drawReps(env.rng(S_REPS)) });

// ───────────────────────────── obrazy ─────────────────────────────
const segInfo = (r: SegRow): string => `${r.label}: ${f2(r.effect)} min (przedział ${range2(r.lower, r.upper)})`;
const overallRow = (): ForestRow => ({ key: 'wszyscy', slot: 0, label: `wszyscy · ${fmtInt(O.n)}`, effect: O.effect, lower: O.lower, upper: O.upper, color: 'blue', tag: 'ogolny', info: `wszyscy: ${f3(O.effect)} min (przedział ${range2(O.lower, O.upper)})` });
const segRow = (r: SegRow, i: number, extra: Partial<ForestRow> = {}): ForestRow => ({ key: r.id, slot: i + 1, label: rowLabel(r), effect: r.effect, lower: r.lower, upper: r.upper, color: 'blue', tag: r.id, info: segInfo(r), ...extra });
const diffRow = (c: Contrast, label: string, appear = 1): ForestRow => ({ key: 'roznica', slot: SLOT_DIFF, label, effect: c.diff, lower: c.lower, upper: c.upper, color: 'orange', appear, tag: 'roznica', info: `${label}: ${f2(c.diff)} min (przedział ${range2(c.lower, c.upper)})` });
const OVERALL = { effect: O.effect, label: `efekt ogólny ${f3(O.effect)}` };
const LABEL_STRONG = 'mocny − słaby (dawni)', LABEL_NEW = 'nowi − dawni (słaby sprzęt)';
const BR_STRONG = { from: 1 + IDX.slabyDawni, to: 1 + IDX.mocnyDawni }, BR_NEW = { from: 1 + IDX.slabyNowi, to: 1 + IDX.slabyDawni };

interface ForestOpts { appear?: (slot: number) => number; k?: number; leftover?: number }
/** Las segmentów po fazie 0–5. `k` = postęp ściągania w fazie 5, `leftover` = jak daleko zgasła różnica z fazy 4. */
function forestOf(ph: number, env: Env, o: ForestOpts = {}): Forest {
  const ap = (slot: number): number | undefined => (o.appear ? o.appear(slot) : undefined);
  const mark: number[] = ph === 3 ? [IDX.slabyDawni, IDX.mocnyDawni] : ph === 4 ? [IDX.slabyNowi, IDX.slabyDawni] : [];
  const rows: ForestRow[] = [];
  const on = ph === 5 && Boolean(env.params[PARAM_SHRINK]), k = on ? (o.k ?? 1) : 0;
  if (ph >= 1) rows.push({ ...overallRow(), appear: ap(0) });
  if (ph >= 2) R.forEach((r, i) => rows.push(segRow(r, i, {
    appear: ap(i + 1), color: mark.includes(i) || k > 0 ? 'orange' : 'blue',
    ...(on ? { shrunk: lerp(r.effect, r.shrunk, k), ghostOpacity: k, whisker: 'muted' as const, whiskerOpacity: 0.5, info: `${segInfo(r)}, ściągnięty ${f2(r.shrunk)}` } : {}),
  })));
  let bracket: Forest['bracket'];
  if (ph === 3) { rows.push(diffRow(STEP_STRONG, LABEL_STRONG)); bracket = BR_STRONG; }
  if (ph === 4) { rows.push(diffRow(STEP_NEW, LABEL_NEW)); bracket = BR_NEW; }
  if (ph === 5 && o.leftover !== undefined && o.leftover < 1) { rows.push(diffRow(STEP_NEW, LABEL_NEW, 1 - o.leftover)); bracket = { ...BR_NEW, opacity: 1 - o.leftover }; }
  const captions: Record<number, string> = {
    0: 'Pusty wykres: oś pozioma to dodatkowe minuty gry (B − A). Każdy wiersz będzie osobną grupą graczy.',
    1: 'Niebieska kropka to efekt ogólny, wąsy to przedział 95%. Przerywana linia: brak efektu.',
    2: 'Każdy wiersz to osobna grupa. Pomarańczowa linia: efekt ogólny; im mniej graczy, tym dłuższe wąsy.',
    3: 'Pomarańczowe wiersze są porównywane; w dolnym wierszu stoi różnica ich efektów z przedziałem.',
    4: 'Różnica nowych i dawnych na słabym sprzęcie: jej przedział obejmuje zero.',
    5: 'Niebieskie: wynik surowy, pomarańczowe: ściągnięty. Szara przerywana linia: średnia efektów segmentów.',
  };
  return {
    rows, overall: ph >= 1 ? OVERALL : undefined, mean: ph === 5 ? P.mean : undefined, bracket, caption: captions[ph],
    overlays: ph === 0 ? undefined : [ph === 1 ? overallTable(O.n, O, pTwo(O.effect / O.se)) : segTable(STEP, ph === 5 ? 'sciaganie' : 'wynik')],
  };
}

function cloudOf(st: State, ph: number, o: Pick<Cloud, 'appear' | 'fade'> = {}): Cloud {
  const won = (i: number): boolean => i < winCount;
  return {
    sections: st.cloud, appear: o.appear, fade: o.fade,
    color: (i) => (!won(i) ? 'blue' : ph === 7 && !BH_ROWS[i].pass ? 'orangeSoft' : 'orange'),
    glow: (i) => ph === 7 && won(i) && BH_ROWS[i].pass, tag: (i) => (won(i) ? `p${i + 1}` : undefined),
    overlays: [winnersTable(ph === 7 ? 'bh' : 'lista')],
    caption: ph === 7 ? 'Pomarańczowa świecąca kropka przechodzi poprawkę; jasnopomarańczowe odpadają.' : 'Każda kropka to jeden przekrój. Pomarańczowe, poza przerywaną linią po prawej, to dwanaście „wygranych”.',
  };
}
function view(st: State, env: Env): SceneSpec {
  return st.phase <= 5 ? forestScene(forestOf(st.phase, env)) : cloudScene(cloudOf(st, st.phase));
}

// ───────────────────────────── animacje ─────────────────────────────
const frame2 = (prev: State, next: State, t: number, env: Env): SceneSpec => {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  return forestScene(forestOf(2, env, { appear: (slot) => (slot === 0 ? 1 : phase(t, 0.08 * (slot - 1), 0.08 * (slot - 1) + 0.45)) }));
};
const frame5 = (prev: State, next: State, t: number, env: Env): SceneSpec => {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const e = ease(t);
  return forestScene(forestOf(5, env, { k: e, leftover: e }));
};
const frame6 = (prev: State, next: State, t: number, env: Env): SceneSpec => {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const forest = forestOf(5, env), cloud = cloudOf(next, 6, { fade: phase(t, 0.2, 0.45), appear: (i) => phase(t, 0.25 + (0.5 * i) / SECTIONS, 0.5 + (0.5 * i) / SECTIONS) });
  return { camera: CAM, actors: [...forestActors({ ...forest, fade: 1 - phase(t, 0, 0.2) }), ...cloudActors(cloud)], overlays: cloud.overlays, caption: 'Czterysta kropek wpada do jednej chmury.' };
};

// ───────────────────────────── wzory ─────────────────────────────
const lowerHigh = (label: string, effect: number, se: number, effText: string, seText: string, lower: number, upper: number, which: 'both' | 'low' = 'both'): LiveFormula[] => {
  const mk = (sign: '−' | '+', value: number, name: string): LiveFormula => ({ result: term(name, value, f2(value)), expr: [term('efekt', effect, effText), sign, term('mnożnik 95%', Z95, z95), '×', term(`błąd ${label}`, se, seText)] });
  return which === 'both' ? [mk('−', lower, `dolny koniec przedziału (${label})`), mk('+', upper, `górny koniec przedziału (${label})`)] : [mk('−', lower, `dolny koniec przedziału (${label})`)];
};
const sqrtErr = (label: string, se: number, n: number): LiveFormula => ({ result: term(`błąd ${label}`, se, f3(se)), expr: [term('odchylenie między graczami', SD_PLAYERS, fmtInt(SD_PLAYERS)), '×', 'pierwiastek z (', term('dwie grupy', 2, '2'), '/', term('graczy w grupie', n, fmtInt(n)), ')'] });
const contrastFormulas = (a: SegRow, b: SegRow, c: Contrast, name: string): LiveFormula[] => [
  { result: term(`różnica efektów (${name})`, c.diff, f2(c.diff)), expr: [term(`efekt ${a.label}`, a.effect, f2(a.effect)), '−', term(`efekt ${b.label}`, b.effect, f2(b.effect))] },
  { result: term('błąd różnicy', c.se, f3(c.se)), expr: ['pierwiastek z (', term(`kwadrat błędu ${a.label}`, a.se ** 2, f3(a.se ** 2)), '+', term(`kwadrat błędu ${b.label}`, b.se ** 2, f3(b.se ** 2)), ')'] },
  ...lowerHigh('różnicy', c.diff, c.se, f2(c.diff), f3(c.se), c.lower, c.upper),
];

// ───────────────────────────── predykcje ─────────────────────────────
const predictNew: PredictTask = {
  kind: 'predykcja', id: PREDICT_NEW, title: 'nowi kontra dawni na słabym sprzęcie',
  prompt: `Na słabym sprzęcie nowi gracze zyskali +${f1(WN.effect)} min ([[wartość p]] ${fmtP(WN.p)}, wynik istotny), a dawni +${f1(WD.effect)} min (p = ${fmtP(WD.p)}, nieistotny). **Czy nowa Arena pomaga nowym na słabym sprzęcie bardziej niż dawnym?**`,
  input: { type: 'choice', options: [{ id: 'tak', text: 'tak: u nowych wyszło istotnie, u dawnych nie' }, { id: 'nie', text: 'nie: efekt jest taki sam' }, { id: 'nie-wiemy', text: 'tego z tych danych nie wiemy' }] },
  hints: ['Pytanie dotyczy różnicy między dwiema grupami, a nie tego, po której stronie progu leży każda z osobna.', 'Dwa wyniki po dwóch stronach progu to jeszcze nie jeden wynik o różnicy. Zbadaj samą różnicę efektów i jej przedział.',
    `różnica = ${f1(WN.effect)} − ${f1(WD.effect)} = ${f1(STEP_NEW.diff)}, błąd różnicy = pierwiastek z (${f3(WN.se ** 2)} + ${f3(WD.se ** 2)}) = ${f3(STEP_NEW.se)}; przedział od ${f2(STEP_NEW.lower)} do ${f2(STEP_NEW.upper)} obejmuje zero.`],
  explanation: 'Przedział różnicy obejmuje zero, więc z tych danych nie wiemy, czy nowi zyskują więcej. Brak istotności u dawnych i istotność u nowych to dwa osobne wyniki, a nie istotna różnica.',
  reveal(answer) {
    const c = STEP_NEW, truthText = `różnica ${f2(c.diff)} min, przedział od ${f2(c.lower)} do ${f2(c.upper)}, p = ${fmtP(c.p)}: z tych danych nie wiemy`;
    if (answer === 'nie-wiemy') return { truthText, verdict: 'trafione', comment: 'Tak: przedział różnicy obejmuje zero. Kierunek (nowi raczej więcej) jest sygnałem, ale nie dowodem.' };
    if (answer === 'tak') return { truthText, verdict: 'daleko', comment: '„Istotny tu, nieistotny tam” nie jest istotną różnicą. Mała grupa ma szeroki przedział, więc jej wynik mocno skacze, a przedział różnicy obejmuje zero.' };
    return { truthText, verdict: 'daleko', comment: 'Przedział różnicy obejmuje też zero, ale nie dowodzi to równości efektów. Brak dowodu różnicy to nie dowód jej braku.' };
  },
  samples: { correct: 'nie-wiemy', wrong: 'tak' },
};
const predictChance: PredictTask = {
  kind: 'predykcja', id: PREDICT_CHANCE, title: 'wygrane z samego przypadku',
  prompt: `Pulpit sprawdził **${fmtInt(SECTIONS)} przekrojów** (ulubiona strefa, pora gry, dzień tygodnia, długość typowej sesji i ich kombinacje): w każdym porównano B z A. „Wygrany” to przekrój, w którym efekt jest większy niż ogólny, z wartością p poniżej ${fmtNum(0.05)}. Wygranych wyszło ${fmtInt(winCount)}. **Ilu wygranych spodziewasz się z samego przypadku, gdyby żaden przekrój nie był prawdziwy?**`,
  input: { type: 'number', min: 0, max: SECTIONS, step: 1, format: (v) => fmtCount(v, 'wygrany', 'wygrane', 'wygranych') },
  hints: ['Pomyśl, jak często pojedynczy przekrój „wygrywa”, gdy nic w nim nie działa, i pomnóż to przez liczbę przekrojów.', `Poziom p poniżej ${fmtNum(0.05)} to szansa ${fmtPct(0.05)} na fałszywy alarm, ale „wygrana” liczy się tylko po stronie „lepiej”.`,
    `szansa wygranej z przypadku = ${fmtNum(0.05)} / 2 = ${fmtNum(0.025, 3)}; liczba wygranych = ${fmtInt(SECTIONS)} × ${fmtNum(0.025, 3)} = ${fmtNum(CHANCE_WINS)}`],
  explanation: `Każdy przekrój bez prawdziwego efektu wygrywa z szansą ${fmtNum(0.025, 3)} (połowa z ${fmtPct(0.05)}), więc spośród ${fmtInt(SECTIONS)} samo szczęście daje średnio ${fmtNum(CHANCE_WINS)} wygranych.`,
  reveal(answer, state) {
    const st = state as State, g = Number(answer), rs = repStats(st.reps, winCount), target = Math.round(CHANCE_WINS);
    const truthText = `${fmtInt(target)} (${fmtInt(SECTIONS)} × ${fmtNum(0.025, 3)}); w tych ${fmtInt(REPS)} powtórzeniach średnio ${fmtFixed(rs.mean, 1)}`;
    if (g === 0) return { truthText, verdict: 'daleko', comment: `Zero wygranych byłoby cudem. Każdy z ${fmtInt(SECTIONS)} przekrojów ma szansę wygranej ${fmtNum(0.025, 3)} nawet bez prawdziwego efektu.` };
    if (Math.abs(g - target) <= 1) return { truthText, verdict: 'trafione', comment: `Tak. W konkretnym świecie wychodzi raz mniej, raz więcej niż ${fmtInt(target)} (środkowe 80%: od ${fmtInt(Math.round(rs.p10))} do ${fmtInt(Math.round(rs.p90))}).` };
    if (Math.abs(g - target) <= 3) return { truthText, verdict: 'blisko', comment: `Dobry kierunek, rachunek wychodzi ${fmtInt(target)}: liczba przekrojów × szansa wygranej z przypadku. Lista ma ${fmtInt(winCount)} wygranych, czyli mieści się w zwykłym rozrzucie samego losu.` };
    return { truthText, verdict: 'daleko', comment: `Rachunek wychodzi ${fmtInt(target)}: wygrana z przypadku to p poniżej ${fmtNum(0.05)} i strona „lepiej”, więc szansa ${fmtNum(0.025, 3)}, nie ${fmtNum(0.05)}.` };
  },
  samples: { correct: Math.round(CHANCE_WINS), wrong: 0 },
};

// ───────────────────────────── kroki ─────────────────────────────
const steps: Array<Step<State>> = [
  {
    id: 'ogolny', title: 'Efekt ogólny',
    what: `Zaczynamy od wyniku całego testu ([[eksperyment a/b]] z lekcji 14.18): każda z dwóch grup ma ${gracze(N_GROUP)}, metryka to średnie minuty gry w aktywnym dniu, liczone od dnia ekspozycji ${fmtInt(EXPOSURE_FROM)} (po wygaśnięciu nowości, lekcja 14.19). `
      + `Efekt ogólny to średnia B − średnia A, czyli średnia efektów sześciu grup z tabeli ważona liczbą graczy: ${fmtInt(Math.round(O.weightedSum))} / ${fmtInt(O.n)} = ${f3(O.effect)} min. `
      + `Błąd standardowy (dalej krótko: błąd) to ${fmtInt(SD_PLAYERS)} × pierwiastek z (2 / ${fmtInt(O.n)}) = ${f3(O.se)}, gdzie ${fmtInt(SD_PLAYERS)} min to typowe odchylenie czasu gry między graczami, więc [[przedział ufności]] 95% liczymy tak: ${f3(O.effect)} − ${z95} × ${f3(O.se)} = ${f2(O.lower)} i ${f3(O.effect)} + ${z95} × ${f3(O.se)} = ${f2(O.upper)}.`,
    why: 'To wynik testu z lekcji 14.18 i punkt odniesienia dla każdego segmentu: dalej sprawdzamy, czy segment leży wokół tej liczby, czy daleko od niej.',
    formulas: () => [
      { result: term('efekt ogólny', O.effect, f3(O.effect), 'ogolny'), expr: [term('suma: graczy × efekt', O.weightedSum, fmtInt(Math.round(O.weightedSum))), '/', term('graczy w grupie', O.n, fmtInt(O.n))] },
      sqrtErr('efektu ogólnego', O.se, O.n),
      ...lowerHigh('efektu ogólnego', O.effect, O.se, f3(O.effect), f3(O.se), O.lower, O.upper),
    ],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'segmenty', title: 'Efekt w każdym segmencie',
    what: `Ten sam rachunek robimy osobno w sześciu grupach: sprzęt (słaby, średni, mocny) razy staż (dawni albo nowi: staż poniżej ${fmtCount(NEW_DAYS, 'dnia', 'dni', 'dni')} w dniu pierwszego kontaktu ze zmianą). `
      + `Różnica B − A policzona tylko wśród graczy jednej grupy to [[efekt w segmencie]] (conditional average treatment effect). Wiersze wysuwają się jeden po drugim. `
      + `Przykład, ${MN.label}: ${f2(MN.effect)} − ${z95} × ${f3(MN.se)} = ${f2(MN.lower)} i ${f2(MN.effect)} + ${z95} × ${f3(MN.se)} = ${f2(MN.upper)}. `
      + `Błąd to ${fmtInt(SD_PLAYERS)} × pierwiastek z (2 / liczba graczy w grupie), więc małe grupy mają szersze przedziały: ${WN.label} (${gracze(WN.n)}) ma błąd ${f3(WN.se)}, a ${SD.label} (${gracze(SD.n)}) tylko ${f3(SD.se)}. `
      + `Grupa ${WD.label} zyskała najmniej (${f2(WD.effect)} min, przedział od ${f2(WD.lower)} do ${f2(WD.upper)} obejmuje zero), ${MN.label} najwięcej (${f2(MN.effect)} min). `
      + `Gdyby takie różnice były prawdziwe, mielibyśmy [[efekt zróżnicowany]] (heterogeneous treatment effect): zmiana daje różnym graczom różne efekty. Czy są prawdziwe, sprawdzamy w kroku ${stepNo('interakcja')}.`,
    why: `Jedna liczba dla wszystkich ukrywa różnice: efekt ogólny ${f3(O.effect)} to średnia grup, z których jedna zyskała ${f2(WD.effect)} min, a inna ${f2(MN.effect)} min.`,
    formulas: () => [sqrtErr(MN.label, MN.se, MN.n), ...lowerHigh(MN.label, MN.effect, MN.se, f2(MN.effect), f3(MN.se), MN.lower, MN.upper), ...lowerHigh(WD.label, WD.effect, WD.se, f2(WD.effect), f3(WD.se), WD.lower, WD.upper)],
    apply: (s) => ({ ...s, phase: 2 }),
    animate: { duration: 2.2, lead: 'Wiersze z grupami wysuwają się jeden po drugim.', frame: frame2 },
  },
  {
    id: 'interakcja', title: 'Różnica efektów: mocny kontra słaby',
    what: `Czy mocny sprzęt zyskał więcej niż słaby? Porównujemy dawnych graczy obu grup (pomarańczowe wiersze). Różnica efektów = efekt ${MD.label} − efekt ${WD.label} = ${f2(MD.effect)} − ${f2(WD.effect)} = ${f2(STEP_STRONG.diff)} min. `
      + `Błąd różnicy ([[błąd standardowy różnicy]]) to pierwiastek z (błąd 1² + błąd 2²) = pierwiastek z (${f3(MD.se ** 2)} + ${f3(WD.se ** 2)}) = ${f3(STEP_STRONG.se)}. `
      + `Przedział: ${f2(STEP_STRONG.diff)} − ${z95} × ${f3(STEP_STRONG.se)} = ${f2(STEP_STRONG.lower)} i ${f2(STEP_STRONG.diff)} + ${z95} × ${f3(STEP_STRONG.se)} = ${f2(STEP_STRONG.upper)}, więc nie obejmuje zera (z = ${f2(STEP_STRONG.diff)} / ${f3(STEP_STRONG.se)} = ${fmtFixed(STEP_STRONG.z, 1)}). `
      + `To dokładnie współczynnik [[kolumna interakcji|kolumny interakcji]] „wariant × mocny sprzęt” z lekcji 9.6: o ile efekt zmiany różni się między grupami.`,
    why: 'O tym, czy dwa segmenty różnią się efektem, rozstrzyga przedział różnicy, a nie dwa osobne przedziały obok siebie. Zaraz zobaczysz, czemu.',
    formulas: () => contrastFormulas(MD, WD, STEP_STRONG, 'mocny − słaby'),
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'nowi-dawni', title: 'Zgadnij: nowi kontra dawni', predict: predictNew,
    what: `Liczymy różnicę dwóch efektów tak samo jak w kroku ${stepNo('interakcja')}: ${WN.label} − ${WD.label} = ${f2(WN.effect)} − ${f2(WD.effect)} = ${f2(STEP_NEW.diff)} min. `
      + `Błąd różnicy to pierwiastek z (${f3(WN.se ** 2)} + ${f3(WD.se ** 2)}) = ${f3(STEP_NEW.se)}, przedział od ${f2(STEP_NEW.lower)} do ${f2(STEP_NEW.upper)}, p = ${fmtP(STEP_NEW.p)}. `
      + `Przedział obejmuje zero, więc z tych danych nie wiemy, czy nowi zyskują więcej. Przedziały obu grup nakładają się na odcinku od ${f2(Math.max(WN.lower, WD.lower))} do ${f2(Math.min(WN.upper, WD.upper))}.`,
    why: `„Istotny tu, nieistotny tam” to nie jest istotna różnica. Mały segment (${gracze(WN.n)} nowych na słabym sprzęcie) ma szeroki przedział, więc jego wynik mocno skacze: tym razem wyszedł istotny, w innym teście mógłby nie wyjść. Ten sam szeroki błąd siedzi w przedziale różnicy. Kierunek jest sygnałem, ale jeszcze nie dowodem.`,
    formulas: () => contrastFormulas(WN, WD, STEP_NEW, 'nowi − dawni'),
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'sciaganie', title: 'Ściąganie efektów segmentów', controls: [PARAM_SHRINK],
    what: () => {
      const w = R.map((r) => f3(r.weight)).join(', '), sh = R.map((r) => f2(r.shrunk)).join('; ');
      return `Każdy z sześciu efektów jest zmierzony z błędem, więc część różnic między segmentami to los. Robimy jak w lekcji 14.9 ([[ściąganie do średniej]], [[empiryczny Bayes]]): rozrzut prawdziwych efektów = rozrzut widoczny − średni rozrzut losowy = ${f3(STEP.visible)} − ${f3(STEP.noise)} = ${f3(P.variance)} (odchylenie ${f2(P.sd)} min). Oba rozrzuty liczymy z wagą 1 / błąd² (duże segmenty liczą się bardziej), dlatego średni rozrzut losowy to ${f3(STEP.noise)}, a nie zwykła średnia kwadratów błędów (${f3(SIMPLE.noise)}). Prostszy rachunek jak w lekcji 14.9, bez wag: wariancja sześciu efektów liczona przez (liczba segmentów − 1) minus zwykła średnia kwadratów błędów = ${f3(SIMPLE.visible)} − ${f3(SIMPLE.noise)} = ${f3(SIMPLE.variance)}, daje podobny wynik: odchylenie ${f2(SIMPLE.sd)} zamiast ${f2(P.sd)}. `
        + `Waga własnego wyniku = rozrzut prawdziwych efektów / (rozrzut prawdziwych efektów + błąd²). ${WN.label}: ${f3(P.variance)} / (${f3(P.variance)} + ${f3(WN.se ** 2)}) = ${f3(WN.weight)}, więc ściągnięty = ${f3(WN.weight)} × ${f2(WN.effect)} + ${f3(1 - WN.weight)} × ${f2(P.mean)} = ${f2(WN.shrunk)}, gdzie ${f2(P.mean)} to średnia efektów segmentów (liczy każdy segment z wagą 1 / (błąd² + rozrzut prawdziwych efektów), stąd inna niż efekt ogólny). `
        + `Wagi wszystkich sześciu: ${w}. Ściągnięte efekty: ${sh}. Przełącznik „ściąganie” pod sceną pokazuje wyniki surowe albo ściągnięte.`;
    },
    why: () => `Gdy segmenty naprawdę się różnią (odchylenie ${f2(P.sd)} to dużo przy błędach od ${f3(Math.min(...R.map((r) => r.se)))} do ${f3(Math.max(...R.map((r) => r.se)))}), ściąganie jest łagodne i rusza głównie małe segmenty: wagi mieszczą się między ${f3(Math.min(...R.map((r) => r.weight)))} a ${f3(Math.max(...R.map((r) => r.weight)))}.`,
    formulas: () => [
      { result: term('rozrzut prawdziwych efektów', P.variance, f3(P.variance)), expr: [term('rozrzut widoczny', STEP.visible, f3(STEP.visible)), '−', term('średni rozrzut losowy', STEP.noise, f3(STEP.noise))] },
      { result: term(`waga ${WN.label}`, WN.weight, f3(WN.weight), 'waga'), expr: [term('rozrzut prawdziwych efektów', P.variance, f3(P.variance)), '/', '(', term('rozrzut prawdziwych efektów', P.variance, f3(P.variance)), '+', term('błąd segmentu²', WN.se ** 2, f3(WN.se ** 2)), ')'] },
      { result: term(`efekt ściągnięty ${WN.label}`, WN.shrunk, f2(WN.shrunk), 'sciagniety'), expr: [term('waga', WN.weight, f3(WN.weight), 'waga'), '×', term('efekt segmentu', WN.effect, f2(WN.effect), 'surowo'), '+', term('(1 − waga)', 1 - WN.weight, f3(1 - WN.weight)), '×', term('średnia efektów', P.mean, f2(P.mean))] },
    ],
    apply: (s) => ({ ...s, phase: 5 }),
    animate: { duration: 2, lead: 'Kropki segmentów przesuwają się ku średniej efektów.', frame: frame5 },
  },
  {
    id: 'przekroje', title: 'Przekroje po fakcie', predict: predictChance,
    what: ({ reps }) => {
      const rs = repStats(reps, winCount);
      return `Pulpit sprawdził ${fmtInt(SECTIONS)} przekrojów i ${fmtInt(winCount)} z nich wyszło „wygranych”. Wybór segmentów dopiero po obejrzeniu wyników to [[przekrój po fakcie]] (post-hoc subgroup analysis). Chmura pokazuje wszystkie przekroje: oś pozioma to nadwyżka (efekt przekroju − efekt ogólny), pionowa to błąd (mały na górze); linie to nadwyżka = ±${z95} × błąd. `
        + `Przy ${fmtInt(SECTIONS)} przekrojach bez prawdziwego efektu każdy wygrywa z szansą ${fmtNum(0.025, 3)} (połowa z ${fmtPct(0.05)}: tylko strona „lepiej”), czyli spodziewamy się ${fmtInt(SECTIONS)} × ${fmtNum(0.025, 3)} = ${fmtNum(CHANCE_WINS)} wygranych. `
        + `W ${fmtInt(REPS)} powtórzeniach takiego świata (to losowanie) wygranych było średnio ${fmtFixed(rs.mean, 1)}, a środkowe 80% powtórzeń dało od ${fmtInt(Math.round(rs.p10))} do ${fmtInt(Math.round(rs.p90))}. `
        + `Z kolei najlepszy z wielu wyników jest średnio zawyżony względem prawdy: to [[klątwa zwycięzcy]] (winner's curse). Lista „wygranych”: ${WINNERS.map((w, i) => `(${fmtInt(i + 1)}) ${w.name} ${f1(w.excess)}`).join('; ')}.`;
    },
    why: `${fmtInt(winCount)} wygranych z ${fmtInt(SECTIONS)} to niewiele więcej, niż daje sam los: tyle lub więcej wygranych zdarza się przypadkowi w ${fmtPct(chanceAtLeast(winCount))} powtórzeń świata bez prawdziwych przekrojów (rachunek dwumianowy). Sama liczba wygranych nie pokazuje, że któryś przekrój działa.`,
    formulas: () => [{ result: term('spodziewanych wygranych z przypadku', CHANCE_WINS, fmtNum(CHANCE_WINS)), expr: [term('liczba przekrojów', SECTIONS, fmtInt(SECTIONS)), '×', term('szansa wygranej z przypadku', 0.025, fmtNum(0.025, 3))] }],
    apply: (s) => ({ ...s, phase: 6 }),
    animate: { duration: 2.4, lead: 'Czterysta kropek wpada do jednej chmury.', frame: frame6 },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź: poprawka i ściąganie',
    what: () => {
      const b1 = BH_ROWS[0], b2 = BH_ROWS[1], sh = WINNERS.map((w) => sectionShrunk(w.excess, w.se)), rest = sh.slice(1);
      return `Poprawka z lekcji 7.8 ([[procedura Benjaminiego–Hochberga]], pilnuje [[odsetek fałszywych odkryć|odsetka fałszywych odkryć]]): k-tą najmniejszą wartość p porównujemy z progiem k × ${fmtNum(0.05)} / ${fmtInt(SECTIONS)} i zostawiamy wszystko do największego k, które próg spełnia (lista ma tylko stronę „lepiej”, więc k to miejsce na liście). `
        + `Próg dla pierwszego: 1 × ${fmtNum(0.05)} / ${fmtInt(SECTIONS)} = ${fThr(b1.threshold)}, a p przekroju (1) to ${f5(b1.p)}, czyli zostaje. Próg dla drugiego: 2 × ${fmtNum(0.05)} / ${fmtInt(SECTIONS)} = ${fThr(b2.threshold)}, a p to ${f5(b2.p)}, więc odpada, i tak samo wszystkie dalsze. `
        + `Ściąganie nadwyżek do zera z rozrzutem prawdziwych nadwyżek ${f2(TAU_SECTIONS)} min (liczonym ze wszystkich ${fmtInt(SECTIONS)} przekrojów) zmniejsza ${f1(WINNERS[0].excess)} do ${f2(sh[0])}, a pozostałe wygrane (od ${f1(Math.min(...WINNERS.slice(1).map((w) => w.excess)))} do ${f1(Math.max(...WINNERS.slice(1).map((w) => w.excess)))}) do ${f2(Math.min(...rest))}–${f2(Math.max(...rest))}. Waga przekroju (1) = rozrzut prawdziwych nadwyżek² / (rozrzut prawdziwych nadwyżek² + błąd²) = ${fmtFixed(TAU_SECTIONS ** 2, 4)} / (${fmtFixed(TAU_SECTIONS ** 2, 4)} + ${f3(WINNERS[0].se ** 2)}) = ${f3(sectionWeight(WINNERS[0].se))}. Takie ściąganie zakłada, że prawdziwe nadwyżki rozkładają się wokół zera jak dzwon. Tu prawie wszystkie są zerem, a jedna może być duża, więc ściąganie słusznie zeruje szum, ale prawdziwy przekrój też by zaniżyło: ${f2(sh[0])} nie jest oszacowaniem efektu (1). `
        + `Odpowiedź: **planowane segmenty dają mocne dowody**: przy obu wnioskach niżej mało prawdopodobne, że to przypadek. Efekt rośnie z mocą sprzętu: ${MD.label} − ${WD.label} = ${f2(STEP_STRONG.diff)} min (przedział od ${f2(STEP_STRONG.lower)} do ${f2(STEP_STRONG.upper)}). `
        + `Nowi zyskują więcej niż dawni: różnice nowi − dawni na słabym, średnim i mocnym sprzęcie to ${NEW_POOL.cs.map((c) => f2(c.diff)).join('; ')} min, prawie równe. Osobno dają różne werdykty (przedziały: ${NEW_POOL.cs.map((c) => `od ${f2(c.lower)} do ${f2(c.upper)}`).join('; ')}) tylko dlatego, że segmenty mają różnie wielu graczy. To pułapka „istotny tu, nieistotny tam” z kroku ${stepNo('nowi-dawni')}. `
        + `Łączymy je więc w jedną średnią z wagą 1 / błąd² (błędy ${NEW_POOL.cs.map((c) => f3(c.se)).join(', ')}, wagi ${NEW_POOL.w.map(f2).join(', ')}): suma wag × różnic = ${NEW_POOL.cs.map((c, i) => `${f2(NEW_POOL.w[i])} × ${f2(c.diff)}`).join(' + ')} = ${f2(NEW_POOL.num)}, suma wag = ${NEW_POOL.w.map(f2).join(' + ')} = ${f2(NEW_POOL.sumW)}, średnia różnica = ${f2(NEW_POOL.num)} / ${f2(NEW_POOL.sumW)} = ${f3(NEW_POOL.diff)} min, błąd = 1 / pierwiastek z ${f2(NEW_POOL.sumW)} = ${f3(NEW_POOL.se)}, przedział od ${f2(NEW_POOL.lower)} do ${f2(NEW_POOL.upper)}, p ${NEW_POOL.p < 0.001 ? '' : '= '}${fmtP(NEW_POOL.p)}. Czy ta przewaga nowych zależy od sprzętu, z tych danych nie wiemy. `
        + `Z listy wygranych na uwagę zasługuje tylko „${WINNERS[0].name}”: jako hipoteza do osobnego testu, z efektem zapewne mniejszym niż zmierzone ${f1(WINNERS[0].excess)}.`;
    },
    why: 'Segmenty wybrane przed testem (sprzęt i staż są w karcie testu z lekcji 14.18) i przekroje wyłowione po teście to dwie różne kategorie dowodu: pierwsze były pytaniem, drugie są wynikiem przeszukiwania.',
    formulas: () => {
      const b1 = BH_ROWS[0], b2 = BH_ROWS[1], w = WINNERS[0], wt = sectionWeight(w.se);
      return [
        { result: term('próg dla pierwszego p', b1.threshold, fThr(b1.threshold)), expr: [term('miejsce k', 1, '1'), '×', term('poziom istotności', 0.05, fmtNum(0.05)), '/', term('liczba przekrojów', SECTIONS, fmtInt(SECTIONS))] },
        { result: term('próg dla drugiego p', b2.threshold, fThr(b2.threshold)), expr: [term('miejsce k', 2, '2'), '×', term('poziom istotności', 0.05, fmtNum(0.05)), '/', term('liczba przekrojów', SECTIONS, fmtInt(SECTIONS))] },
        { result: term('waga (1)', wt, f3(wt)), expr: [term('rozrzut prawdziwych nadwyżek²', TAU_SECTIONS ** 2, fmtFixed(TAU_SECTIONS ** 2, 4)), '/', '(', term('rozrzut prawdziwych nadwyżek²', TAU_SECTIONS ** 2, fmtFixed(TAU_SECTIONS ** 2, 4)), '+', term('błąd²', w.se ** 2, f3(w.se ** 2)), ')'] },
        { result: term(`nadwyżka ściągnięta (1)`, sectionShrunk(w.excess, w.se), f2(sectionShrunk(w.excess, w.se))), expr: [term('waga', wt, f3(wt)), '×', term('nadwyżka zmierzona', w.excess, f1(w.excess)), '+', term('(1 − waga)', 1 - wt, f3(1 - wt)), '×', term('średnia nadwyżek', 0, '0')] },
      ];
    },
    apply: (s) => ({ ...s, phase: 7 }),
  },
];

const lesson: Lesson<State> = {
  id: '14.20',
  title: `Nowa Arena dała +${f1(O.effect)} minuty. Wszystkim po równo — czy komuś bardziej?`,
  part: 14, level: 'pogłębienie', requires: ['14.18', '7.8', '14.9'], defaultSeed: DEFAULT_SEED_X,
  question: `Test nowej Areny (A: stara, B: nowa; po ${fmtInt(N_GROUP)} graczy w grupie) skończył się wynikiem **+${f1(O.effect)} minuty gry na aktywny dzień** (liczone od dnia ekspozycji ${fmtInt(EXPOSURE_FROM)}, po wygaśnięciu nowości, lekcja 14.19). `
    + `Zespół chce wiedzieć, **komu** zmiana pomogła: czy graczom na słabym sprzęcie tak samo jak na mocnym, nowym tak samo jak starym bywalcom. Analityk z innego zespołu przysłał też listę **${fmtInt(winCount)} „wygranych” segmentów** wyłowionych z ${fmtInt(SECTIONS)} przekrojów pulpitu. Którym liczbom wierzyć?`,
  params: [{ id: PARAM_SHRINK, label: 'ściąganie', help: 'Włączone: kropki segmentów pokazują wyniki ściągnięte do średniej efektów. Wyłączone: wyniki surowe.', kind: 'toggle', default: true }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

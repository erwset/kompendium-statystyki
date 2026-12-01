import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BUDGET, D_DEFF, D_HALF, D_ICC, D_MS, D_SE, D_T, D_VAR, DEFAULT_SEED_911, G0, LEVEL, M0, MU0, SIGMA0, SIGMA2_0, SIM_REPS, SIM_SHOW, TAU0, TAU2_0, WORLD_MEAN,
  buildEqual, buildRegression, designEffect, fitOf, iccOf, rd, refFit, simulateAll, stepNo, type Dataset, type Fit, type Reg, type Sim,
} from './model';
import { INTERVAL_DOM, emptyScene, intervalsScene, rangeText, regressionScene, sessionsScene, simScene, varianceScene, type SessionsOpts } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; data: Dataset | null; fit: Fit | null; sim: Sim | null; reg: Reg | null }
const setup = (_env: Env): State => ({ phase: 0, data: null, fit: null, sim: null, reg: null });

const term = (label: string, value: number, d: number, tag?: string): FormulaTerm => ({ label, value, text: fmtFixed(value, d), tag });
const pct = LEVEL * 100;
const N = G0 * M0;
const ms = (v: number): string => fmtFixed(v, D_MS);
/** Kotwica bez losowania: pokrycie przedziału naiwnego w 100 000 powtórzeń (symulacja recenzenta w Pythonie: 54,6%). */
export const NAIVE_COVER_TYPICAL = 0.55;

// ───────────────────────────── obrazy ─────────────────────────────

const sessionsView = (s: State, o: Partial<SessionsOpts> & { caption: string }): SceneSpec => {
  const f = s.fit!;
  return sessionsScene(s.data!, f, { blend: 0, grow: 1, over: 1, dash: 0, labels: true, brackets: [{ lo: f.naiveLo, hi: f.naiveHi, color: 'orange', x: 2.6, tag: 'naiwny', name: 'z podręcznika' }], ...o });
};
const CAP_SESJE = 'Każda kulka to jedna sesja. Pomarańczowa linia to średnia, klamra to przedział z podręcznika, przerywana linia to budżet.';
const CAP_GRACZE = 'Kolumny to gracze, od najniższej średniej do najwyższej. Krótka kreska to średnia gracza, pomarańczowa linia to średnia ogólna.';

export function viewOf(s: State): SceneSpec {
  const f = s.fit;
  switch (s.phase) {
    case 0: return emptyScene('Wykres czeka na sesje.');
    case 1: return sessionsView(s, { caption: CAP_SESJE });
    case 2: return sessionsView(s, { blend: 1, dash: 1, caption: CAP_GRACZE });
    case 3: return varianceScene(f!, 'Górny pasek: z czego składa się rozrzut sesji. Dolne paski: tabela ma wiele wierszy, ale niesie wiedzę niewielu niezależnych sesji.');
    case 4: return intervalsScene(f!, INTERVAL_DOM, 'Cienka klamra: przedział naiwny. Gruba pomarańczowa: przedział grupowy. Przerywana linia: budżet.');
    case 5: return simScene(s.sim!, WORLD_MEAN, `Pierwsze ${fmtInt(SIM_SHOW)} z ${fmtInt(s.sim!.done)} powtórzeń, jedno pod drugim. Przyciemnione przedziały chybiły prawdziwą średnią.`);
    case 6: return regressionScene(s.reg!, 'Po lewej sesje według sprzętu, kreski to średnie graczy. Po prawej przedział efektu sprzętu: zwykły i grupowy.');
    default: return intervalsScene(f!, INTERVAL_DOM, f!.groupedLo < BUDGET && BUDGET < f!.groupedHi ? 'Budżet leży wewnątrz przedziału grupowego: dane nie rozstrzygają.' : 'Przedział grupowy i budżet.');
  }
}
const view = (s: State, _env: Env): SceneSpec => viewOf(s);

// ───────────────────────────── predykcja (krok 3) ─────────────────────────────

export const PREDICT_EFFECTIVE = '911-p-niezalezne';
const ICC0 = iccOf(TAU2_0, SIGMA2_0), DEFF0 = designEffect(M0, ICC0), EFF0 = N / DEFF0;
/** Nazwane pomyłki (600 i 20) nigdy nie są „blisko”; reszta według błędu względnego. */
export function effVerdict(g: number, f: Fit): 'trafione' | 'blisko' | 'daleko' {
  if (g >= 0.8 * f.n || g <= 1.25 * f.G) return 'daleko';
  const r = Math.abs(g - f.effN) / f.effN;
  return r <= 0.15 ? 'trafione' : r <= 0.6 ? 'blisko' : 'daleko';
}
const predictEffective: PredictTask = {
  kind: 'predykcja', id: PREDICT_EFFECTIVE, title: 'ilu niezależnym sesjom odpowiada tabela',
  prompt: `Tabela ma ${fmtInt(N)} sesji ${fmtInt(G0)} graczy, po ${fmtInt(M0)} sesji każdy, a sesje jednego gracza są do siebie podobne (krok ${stepNo('gracze')}). **Ilu niezależnym sesjom odpowiada ta tabela?** Wpisz liczbę.`,
  input: { type: 'number', min: 1, max: N, step: 1, unit: 'sesji', format: (v) => fmtCount(v, 'sesja', 'sesje', 'sesji') },
  hints: [
    'Wynik leży między liczbą graczy a liczbą wszystkich sesji.',
    'Im bardziej sesje jednego gracza powtarzają to samo, tym bliżej liczby graczy. Podobieństwo mierzy korelacja wewnątrzgrupowa.',
    `efekt schematu = 1 + (${fmtInt(M0)} − 1) × ${fmtFixed(ICC0, D_ICC)} = ${fmtFixed(DEFF0, D_DEFF)}, więc ${fmtInt(N)} / ${fmtFixed(DEFF0, D_DEFF)} = ${fmtInt(EFF0)}`,
  ],
  explanation: `Tabela niesie tyle wiedzy, ile ${fmtInt(EFF0)} niezależnych sesji: liczba sesji podzielona przez efekt schematu.`,
  reveal: (answer, state) => {
    const f = (state as State).fit!, g = Number(answer), verdict = effVerdict(g, f);
    const comment = g >= 0.8 * f.n
      ? `Kusi, bo tabela ma ${fmtInt(f.n)} wierszy. Ale po kilku sesjach tego samego gracza jego kolejne sesje dokładają coraz mniej nowego, bo w dużej części powtarzają jego poziom.`
      : g <= 1.25 * f.G
        ? `Kusi, bo graczy jest ${fmtInt(f.G)}. Ale sesje jednego gracza różnią się od siebie szumem sesji, więc każda coś dokłada. Prawda leży pomiędzy liczbą graczy a liczbą sesji.`
        : verdict === 'trafione' ? `Dobrze: ${fmtInt(f.n)} / ${fmtFixed(f.deff, D_DEFF)} = ${fmtInt(f.effN)}. Sesje jednego gracza w dużej części powtarzają to samo.`
          : `Kierunek dobry: wynik leży między liczbą graczy a liczbą sesji. Dokładny rachunek daje ${fmtInt(f.n)} / ${fmtFixed(f.deff, D_DEFF)} = ${fmtInt(f.effN)}.`;
    return { truthText: `${fmtCount(Math.round(f.effN), 'niezależna sesja', 'niezależne sesje', 'niezależnych sesji')} (${fmtInt(f.n)} / ${fmtFixed(f.deff, D_DEFF)})`, verdict, comment };
  },
  samples: { correct: Math.round(EFF0), wrong: N },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  { id: 'sesje', title: `${fmtInt(N)} sesji i przedział z podręcznika`,
    what: (s) => {
      const f = s.fit!;
      return `Build 1.6 testuje ${fmtInt(G0)} graczy, każdy rozegrał ${fmtInt(M0)} sesji, razem ${fmtInt(f.n)}. Każda kulka to jedna sesja. Średni czas klatki wynosi ${ms(f.mean)} ms, a budżet mówi: poniżej ${fmtInt(BUDGET)} ms. [[błąd standardowy|Błąd standardowy]] średniej liczymy tak jak w podręczniku: odchylenie standardowe sesji (liczone przez liczbę sesji − 1) / pierwiastek z liczby sesji = ${fmtFixed(f.naiveSd, 3)} / ${fmtFixed(Math.sqrt(f.n), 3)} = ${fmtFixed(f.naiveSe, D_SE)}. Połowa [[przedział ufności|przedziału ufności]] ${fmtInt(pct)}% = mnożnik t × błąd = ${fmtFixed(f.naiveMult, D_T)} × ${fmtFixed(f.naiveSe, D_SE)} = ${fmtFixed(f.naiveHalf, D_HALF)}, a mnożnik t jest tu prawie równy 1,96, bo sesji jest dużo. Przedział = średnia ± połowa = ${ms(f.mean)} ± ${fmtFixed(f.naiveHalf, D_HALF)}, czyli ${rangeText(f.naiveLo, f.naiveHi)} ms. Cały leży poniżej ${fmtInt(BUDGET)} ms: „budżet dotrzymany”.`;
    },
    why: (s) => `Tak liczy każdy, kto traktuje wiersze tabeli jak niezależne sesje: ${fmtInt(s.fit!.n)} wierszy ma wtedy dać ${fmtInt(s.fit!.n)} osobnych informacji, więc przedział wychodzi wąski. W kroku ${stepNo('gracze')} sprawdzimy, czy te sesje naprawdę są niezależne.`,
    formulas: (s) => {
      const f = s.fit!, se = term('błąd standardowy', f.naiveSe, D_SE, 'naiwny'), half = term('połowa przedziału', f.naiveHalf, D_HALF, 'naiwny'), mean = term('średnia', f.mean, D_MS, 'srednia');
      return [
        { result: se, expr: [term('odchylenie standardowe sesji', f.naiveSd, 3), '/', term('pierwiastek z liczby sesji', Math.sqrt(f.n), 3)] },
        { result: half, expr: [term(`mnożnik t (${fmtInt(f.n - 1)} stopni swobody)`, f.naiveMult, D_T), '×', se] },
        { result: term('dolny koniec przedziału', f.naiveLo, D_MS, 'naiwny'), expr: [mean, '−', half] },
        { result: term('górny koniec przedziału', f.naiveHi, D_MS, 'naiwny'), expr: [mean, '+', half] },
      ];
    },
    apply: (s, env) => { const data = buildEqual(env, G0, M0, MU0, TAU0, SIGMA0); return { ...s, phase: 1, data, fit: fitOf(data) }; },
    animate: { duration: 1.6, lead: 'Wpuszczamy sesje na wykres.',
      frame: (prev, next, t) => (t <= 0 ? viewOf(prev) : t >= 1 ? viewOf(next) : sessionsView(next, { grow: ease(t), over: phase(t, 0.6, 1), caption: CAP_SESJE })) } },
  { id: 'gracze', title: 'Każdy gracz ma swój poziom',
    what: (s) => {
      const f = s.fit!, lo = Math.min(...f.groupMeans), hi = Math.max(...f.groupMeans);
      return `Kulki rozjeżdżają się na ${fmtInt(f.G)} kolumn, po jednej na gracza. Krótka kreska to średnia gracza. Średnie graczy rozciągają się od ${fmtFixed(lo, 1)} do ${fmtFixed(hi, 1)} ms, a sesje jednego gracza skupiają się wokół jego średniej. Zapisujemy to słowami: czas klatki sesji = średnia ogólna + poziom gracza + szum sesji. Poziom gracza mówi, o ile jego komputer i ustawienia przesuwają wszystkie jego sesje w górę lub w dół, a szum sesji to zwykłe wahania od sesji do sesji. To [[model wielopoziomowy]] (multilevel model): dwa poziomy, gracz i sesja. Poziom gracza traktujemy jak wylosowany z rozkładu poziomów wszystkich graczy, to [[losowy poziom grupy]] (random intercept).`;
    },
    why: `Model mówi, skąd biorą się podobieństwa w danych: sesje jednego gracza dzielą jego poziom, więc znając jedną sesję, wiemy coś o pozostałych. To łamie założenie z kroku ${stepNo('sesje')}. W kroku ${stepNo('rozrzut')} zmierzymy, jak bardzo sesje jednego gracza są do siebie podobne.`,
    formulas: (s) => {
      const f = s.fit!, lo = Math.min(...f.groupMeans), hi = Math.max(...f.groupMeans), mean = term('średnia ogólna', f.mean, D_MS, 'srednia');
      return [
        { result: term('średnia najwolniejszego gracza', hi, D_MS, 'gracz'), expr: [mean, '+', term('poziom gracza (w górę)', hi - f.mean, D_MS, 'gracz')] },
        { result: term('średnia najszybszego gracza', lo, D_MS, 'gracz'), expr: [mean, '−', term('poziom gracza (w dół)', f.mean - lo, D_MS, 'gracz')] },
      ];
    },
    apply: (s) => ({ ...s, phase: 2 }),
    animate: { duration: 2, lead: 'Kulki rozjeżdżają się do kolumn graczy.',
      frame: (prev, next, t) => (t <= 0 ? viewOf(prev) : t >= 1 ? viewOf(next) : sessionsView(next, { blend: ease(t), dash: phase(t, 0.5, 1), caption: CAP_GRACZE })) } },
  { id: 'rozrzut', title: 'Ile rozrzutu jest „między”, a ile „wewnątrz”', predict: predictEffective,
    what: (s) => {
      const f = s.fit!, total = f.between + f.within, ssw = f.within * (f.n - f.G);
      return `Rozkładamy rozrzut czasu klatki (wariancję, ms²) na dwie części; na scenie to pasek: rozrzut między graczami plus rozrzut wewnątrz gracza. Wewnątrz gracza: suma kwadratów odchyleń sesji od średniej ich gracza / (liczba sesji − liczba graczy) = ${fmtInt(ssw)} / ${fmtInt(f.n - f.G)} = ${fmtFixed(f.within, D_VAR)}. Średni kwadrat między graczami (z analizy wariancji, lekcja 8.D1) to sesji na gracza × rozrzut średnich graczy (liczony przez liczbę graczy − 1) = ${fmtInt(M0)} × ${fmtFixed(f.msb / M0, 4)} = ${fmtFixed(f.msb, D_VAR)}. Między graczami: (średni kwadrat między graczami − wewnątrz gracza) / sesji na gracza = (${fmtFixed(f.msb, D_VAR)} − ${fmtFixed(f.within, D_VAR)}) / ${fmtInt(M0)} = ${fmtFixed(f.between, D_VAR)}. [[korelacja wewnątrzgrupowa]] (intraclass correlation) = między / razem = ${fmtFixed(f.between, D_VAR)} / ${fmtFixed(total, D_VAR)} = ${fmtFixed(f.icc, D_ICC)}. [[efekt schematu]] (design effect) = 1 + (sesji na gracza − 1) × korelacja = 1 + ${fmtInt(M0 - 1)} × ${fmtFixed(f.icc, D_ICC)} = ${fmtFixed(f.deff, D_DEFF)}. [[efektywna liczebność]] (effective sample size) = liczba sesji / efekt schematu = ${fmtInt(f.n)} / ${fmtFixed(f.deff, D_DEFF)} = ${fmtInt(f.effN)}.`;
    },
    why: (s) => {
      const f = s.fit!;
      return `Aż ${fmtPct(f.icc)} rozrzutu to różnice między graczami, więc sesje jednego gracza w dużej części powtarzają to samo: ${fmtInt(M0)} sesji jednego gracza daje wiedzę ok. ${fmtFixed(M0 / f.deff, 1)} niezależnej sesji (${fmtInt(M0)} / ${fmtFixed(f.deff, D_DEFF)} = ${fmtFixed(M0 / f.deff, 1)}). Dlatego w kroku ${stepNo('przedzial')} błąd średniej policzymy z graczy, nie z sesji.`;
    },
    formulas: (s) => {
      const f = s.fit!, total = f.between + f.within, ssw = f.within * (f.n - f.G);
      const within = term('wewnątrz gracza', f.within, D_VAR, 'wewnatrz'), between = term('między graczami', f.between, D_VAR, 'miedzy'), icc = term('korelacja wewnątrzgrupowa', f.icc, D_ICC), deff = term('efekt schematu', f.deff, D_DEFF);
      return [
        { result: within, expr: [term('suma kwadratów odchyleń od średnich graczy', ssw, 0), '/', term('liczba sesji − liczba graczy', f.n - f.G, 0)] },
        { result: term('średni kwadrat między graczami', f.msb, D_VAR), expr: [term('sesji na gracza', M0, 0), '×', term('rozrzut średnich graczy (przez liczbę graczy − 1)', f.msb / M0, 4)] },
        { result: between, expr: ['(', term('średni kwadrat między graczami', f.msb, D_VAR), '−', within, ') /', term('sesji na gracza', M0, 0)] },
        { result: icc, expr: [between, '/', term('razem', total, D_VAR)] },
        { result: deff, expr: ['1', '+', term('sesji na gracza − 1', M0 - 1, 0), '×', icc] },
        { result: term('efektywna liczebność', f.effN, 0, 'efektywna'), expr: [term('liczba sesji', f.n, 0, 'wiersze'), '/', deff] },
      ];
    },
    apply: (s) => ({ ...s, phase: 3 }) },
  { id: 'przedzial', title: 'Przedział grupowy',
    what: (s) => {
      const f = s.fit!, inside = f.groupedLo < BUDGET && BUDGET < f.groupedHi;
      return `Błąd średniej liczymy teraz z graczy, nie z sesji: błąd grupowy = pierwiastek z (rozrzut średniej gracza / liczba graczy). Rozrzut średniej gracza = między + wewnątrz / sesji na gracza = ${fmtFixed(f.between, D_VAR)} + ${fmtFixed(f.within, D_VAR)} / ${fmtInt(M0)} = ${fmtFixed(f.between + f.within / M0, 4)}, więc błąd grupowy = pierwiastek z (${fmtFixed(f.between + f.within / M0, 4)} / ${fmtInt(f.G)}) = ${fmtFixed(f.groupedSe, D_SE)}. To ${krotnie(f.seRatio, 1)} więcej niż błąd naiwny ${fmtFixed(f.naiveSe, D_SE)}, w przybliżeniu pierwiastek z efektu schematu (√${fmtFixed(f.deff, D_DEFF)} = ${fmtFixed(Math.sqrt(f.deff), 1)}). Mnożnik t bierzemy dla ${fmtInt(f.G)} − 1 = ${fmtInt(f.G - 1)} [[stopnie swobody|stopni swobody]]: ${fmtFixed(f.groupedMult, D_T)}. Połowa przedziału = ${fmtFixed(f.groupedMult, D_T)} × ${fmtFixed(f.groupedSe, D_SE)} = ${fmtFixed(f.groupedHalf, D_HALF)}, czyli przedział grupowy to ${ms(f.mean)} ± ${fmtFixed(f.groupedHalf, D_HALF)} = ${rangeText(f.groupedLo, f.groupedHi)} ms: o ${krotnie(f.widthRatio, 1)} szerszy od naiwnego, bo błąd jest większy, a mnożnik t też. Przy równej liczbie sesji to dokładnie przedział t policzony ze ${fmtInt(f.G)} średnich graczy, a bardzo podobny wynik daje [[bootstrap grupowy]] z lekcji 6.9. Budżet ${fmtInt(BUDGET)} ms ${inside ? 'leży wewnątrz przedziału' : 'leży poza przedziałem'}.`;
    },
    why: (s) => `To odpowiedź na pytanie lekcji: dane nie rozstrzygają, czy budżet jest dotrzymany. Przedział naiwny obiecywał pewność, której ${fmtInt(s.fit!.n)} sesji nie daje, bo wiersze jednego gracza powtarzają jego poziom. W kroku ${stepNo('sprawdzian')} sprawdzimy, który przedział naprawdę trzyma ${fmtInt(pct)}%.`,
    formulas: (s) => {
      const f = s.fit!, per = f.between + f.within / M0, se = term('błąd grupowy', f.groupedSe, D_SE, 'grupowy'), half = term('połowa przedziału grupowego', f.groupedHalf, D_HALF, 'grupowy'), mean = term('średnia', f.mean, D_MS, 'srednia');
      const perT = term('rozrzut średniej gracza', per, 4);
      return [
        { result: term('wewnątrz / sesji na gracza', f.within / M0, 4), expr: [term('wewnątrz gracza', f.within, D_VAR), '/', term('sesji na gracza', M0, 0)] },
        { result: perT, expr: [term('między graczami', f.between, D_VAR), '+', term('wewnątrz / sesji na gracza', f.within / M0, 4)] },
        { result: se, expr: ['pierwiastek z (', perT, '/', term('liczba graczy', f.G, 0), ')'] },
        { result: term('ile razy więcej niż błąd naiwny', f.seRatio, 1), expr: [se, '/', term('błąd naiwny', f.naiveSe, D_SE, 'naiwny')] },
        { result: half, expr: [term(`mnożnik t (${fmtInt(f.G - 1)} stopni swobody)`, f.groupedMult, D_T), '×', se] },
        { result: term('dolny koniec przedziału', f.groupedLo, D_MS, 'grupowy'), expr: [mean, '−', half] },
        { result: term('górny koniec przedziału', f.groupedHi, D_MS, 'grupowy'), expr: [mean, '+', half] },
      ];
    },
    apply: (s) => ({ ...s, phase: 4 }) },
  { id: 'sprawdzian', title: `Który przedział trzyma ${fmtInt(pct)}%`,
    what: (s) => {
      const m = s.sim!;
      return `Zbudowaliśmy świat, w którym znamy prawdę: średnia wynosi dokładnie ${fmtFixed(WORLD_MEAN, 1)} ms, poziomy graczy mają odchylenie ${fmtFixed(TAU0, 1)} ms, szum sesji ${fmtFixed(SIGMA0, 1)} ms. Powtarzamy test ${fmtInt(m.done)} razy: za każdym razem losujemy ${fmtInt(G0)} graczy po ${fmtInt(M0)} sesji, liczymy przedział naiwny i grupowy i sprawdzamy, czy objął prawdziwą średnią. Na scenie widać pierwsze ${fmtInt(SIM_SHOW)} powtórzeń; przyciemnione przedziały chybiły. W tym losowaniu przedział naiwny objął prawdę w ${fmtPct(m.naive / m.done, 1)} powtórzeń, a grupowy w ${fmtPct(m.grouped / m.done, 1)}. W bardzo wielu powtórzeniach naiwny obejmuje prawdę w ok. ${fmtPct(NAIVE_COVER_TYPICAL, 0)}, a grupowy w ok. ${fmtPct(LEVEL, 0)}.`;
    },
    why: (s) => {
      const m = s.sim!;
      return `Przy przedziale naiwnym „${fmtInt(pct)}%” jest fikcją: w tym losowaniu ogłosiłby dotrzymany budżet w ${fmtPct(m.belowNaive / m.done, 1)} powtórzeń, choć prawdziwa średnia wynosi dokładnie ${fmtInt(BUDGET)} ms, więc budżetu „poniżej ${fmtInt(BUDGET)} ms” nie ma. Przedział grupowy zrobiłby tak w ${fmtPct(m.belowGrouped / m.done, 1)} powtórzeń. Wyniki zależą od ziarna, ale różnica między przedziałami zostaje.`;
    },
    formulas: (s) => {
      const m = s.sim!, all = term('wszystkie powtórzenia', m.done, 0), t = (label: string, v: number, tag: string): FormulaTerm => term(label, v, 0, tag);
      const share = (label: string, v: number, tag: string): FormulaTerm => ({ label, value: v / m.done, text: fmtPct(v / m.done, 1), tag });
      return [
        { result: share('odsetek trafień, przedział naiwny', m.naive, 'naiwny'), expr: [t('powtórzenia z prawdą w przedziale naiwnym', m.naive, 'naiwny'), '/', all] },
        { result: share('odsetek trafień, przedział grupowy', m.grouped, 'grupowy'), expr: [t('powtórzenia z prawdą w przedziale grupowym', m.grouped, 'grupowy'), '/', all] },
        { result: share('fałszywe „budżet dotrzymany”, przedział naiwny', m.belowNaive, 'naiwny'), expr: [t('powtórzenia z przedziałem w całości poniżej prawdy, naiwny', m.belowNaive, 'naiwny'), '/', all] },
        { result: share('fałszywe „budżet dotrzymany”, przedział grupowy', m.belowGrouped, 'grupowy'), expr: [t('powtórzenia z przedziałem w całości poniżej prawdy, grupowy', m.belowGrouped, 'grupowy'), '/', all] },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 5, sim: simulateAll(env.seed, new Array<number>(G0).fill(M0), WORLD_MEAN, TAU0, SIGMA0, SIM_REPS) }) },
  { id: 'regresja', title: 'To samo w regresji',
    what: (s) => {
      const r = s.reg!, weak = r.intercept, strong = r.intercept + r.slope;
      return `Zmieniamy świat: ${fmtInt(G0 / 2)} graczy gra na słabym sprzęcie, ${fmtInt(G0 / 2)} na mocnym, po ${fmtInt(M0)} sesji, razem ${fmtInt(N)}; poziomy graczy i szum jak wcześniej. Dopasowujemy prostą „czas klatki od sprzętu” (osobna kolumna \`sprzet\`: 0 słaby, 1 mocny) na wszystkich sesjach. [[współczynnik|Współczynnik]] sprzętu to różnica średnich: ${ms(strong)} − ${ms(weak)} = ${ms(rd(strong, 2) - rd(weak, 2))} ms. Zwykły błąd standardowy współczynnika wynosi ${fmtFixed(r.seOrdinary, D_SE)}, bo program liczy każdą sesję osobno. [[błąd standardowy grupowy|Błąd standardowy grupowy]] (cluster-robust standard error) liczy sumy reszt całych graczy zamiast reszt pojedynczych sesji i wynosi ${fmtFixed(r.seCluster, D_SE)}, czyli ${krotnie(r.ratio, 1)} więcej (w wielu powtórzeniach wychodzi zwykle ok. 2,5 raza). Przedział ${fmtInt(pct)}% współczynnika: zwykły ${rangeText(r.ordLo, r.ordHi)}, grupowy ${rangeText(r.cluLo, r.cluHi)} ms.`;
    },
    why: (s) => `Sprzęt zmienia się tylko między graczami: wszystkie ${fmtInt(M0)} sesji gracza mają tę samą wartość kolumny, więc o współczynniku decyduje liczba graczy (${fmtInt(s.reg!.players.length / M0)}), nie sesji. Zwykły błąd udaje, że ma ${fmtInt(N)} niezależnych obserwacji. To samo dotyczy każdej kolumny, która zmienia się tylko między graczami, na przykład buildu.`,
    formulas: (s) => {
      const r = s.reg!, weak = r.intercept, strong = r.intercept + r.slope;
      return [
        { result: term('współczynnik sprzętu', rd(strong, 2) - rd(weak, 2), D_MS, 'prosta'), expr: [term('średnia sesji, mocny sprzęt', strong, D_MS), '−', term('średnia sesji, słaby sprzęt', weak, D_MS)] },
        { result: term('ile razy większy błąd grupowy', rd(r.seCluster, D_SE) / rd(r.seOrdinary, D_SE), 1, 'grupowy'), expr: [term('błąd grupowy', r.seCluster, D_SE, 'grupowy'), '/', term('zwykły błąd', r.seOrdinary, D_SE, 'zwykly')] },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 6, reg: buildRegression(env) }) },
  { id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const f = s.fit!;
      return `${fmtInt(f.n)} sesji ${fmtInt(f.G)} graczy niesie tyle informacji co ok. ${fmtInt(f.effN)} niezależnych sesji (${fmtInt(f.n)} / ${fmtFixed(f.deff, D_DEFF)} = ${fmtInt(f.effN)}). Średnia ${ms(f.mean)} ms z przedziałem grupowym ${rangeText(f.groupedLo, f.groupedHi)} ms ${f.groupedLo < BUDGET && BUDGET < f.groupedHi ? `nie rozstrzyga, czy budżet ${fmtInt(BUDGET)} ms jest dotrzymany: leży wewnątrz przedziału` : `leży po jednej stronie budżetu ${fmtInt(BUDGET)} ms`}. Żeby się dowiedzieć, trzeba więcej graczy, nie więcej sesji (pułapka 1).`;
    },
    why: 'Przedział z podręcznika odpowiadał na inne pytanie: ile wiemy, gdyby każda sesja pochodziła od innego gracza. Tu pochodzą od niewielu graczy, więc o wiedzy decyduje liczba graczy.',
    formulas: (s) => {
      const f = s.fit!;
      return [{ result: term('efektywna liczebność', f.effN, 0), expr: [term('liczba sesji', f.n, 0), '/', term('efekt schematu', f.deff, D_DEFF)] }];
    },
    apply: (s) => ({ ...s, phase: 7 }) },
];

const QUESTION_FIT = refFit(G0, M0);
const lesson: Lesson<State> = {
  id: '9.11', title: `${fmtInt(N)} sesji czy ${fmtInt(G0)} graczy — ile naprawdę wiemy?`, part: 9, level: 'pogłębienie', requires: ['9.1'], defaultSeed: DEFAULT_SEED_911,
  question: (_s, _env) => {
    const f = QUESTION_FIT;
    return `Build 1.6 testuje ${fmtInt(G0)} graczy; każdy rozegrał ${fmtInt(M0)} sesji, razem ${fmtInt(N)}. Budżet: średni czas klatki sesji poniżej ${fmtInt(BUDGET)} ms. Średnia z ${fmtInt(N)} sesji wynosi ${ms(f.mean)} ms, a przedział „z podręcznika” to ${rangeText(f.naiveLo, f.naiveHi)} — „budżet dotrzymany”. Ale sesje jednego gracza (jego komputer, jego ustawienia) są do siebie podobne. Jak policzyć przedział, który uczciwie uwzględnia, że mamy ${fmtInt(G0)} graczy, a nie ${fmtInt(N)} niezależnych sesji?`;
  },
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

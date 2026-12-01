import { phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  A_LOSS, BAND_K, BREAK_DAY, B_LOST, B_MAX_MIN, CHI_LIMIT, CRASH_KEPT_C, CRASH_SHARE_C, C_LOSS, DAYS, EXPECTED, HEALTHY_EXAMPLE, KS_LIMIT_COEF,
  KS_MEDIAN_COEF, N_A, N_DAY, N_KEPT_C, N_KS, N_KS_BIG, OBS_A, OBS_C, POP_COUNTS, POP_CRASH_SHARE, RATE, SD_DAY, SHARES, SHIFT_EXPECTED, SHIFT_LOSS, STREAM_B, VAR_DAY,
  chiOf, controlDays, countAbove, drawFixedSample, ksChance, ksGap, ksLimit, ksMedian, popOf, stepNo, sumZ, twoSided,
} from './model';
import { controlScene, crossfade, ecdfScene, fmtChi, fmtCrash, fmtShare, skladScene, countScene } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; bSample: number[] | null; days: number[] | null }
const setup = (_env: Env): State => ({ phase: 0, bSample: null, days: null });

// ── liczby kroków (kotwice, bez losowania) ──
const YESTERDAY = N_A;
const Z_YEST = (EXPECTED - YESTERDAY) / SD_DAY;
const CHI_A = chiOf(OBS_A), CHI_H = chiOf(HEALTHY_EXAMPLE), CHI_C = chiOf(OBS_C);
const SHIFT_Z = (SHIFT_EXPECTED - EXPECTED) / SD_DAY;
const BAND_LO = Math.round(EXPECTED - BAND_K * SD_DAY), BAND_HI = Math.round(EXPECTED + BAND_K * SD_DAY);
const PREV_DAY = 471;
const sd1 = fmtFixed(SD_DAY, 1), e0 = fmtInt(EXPECTED);
const sessions = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
const dni = (n: number): string => fmtCount(n, 'dzień', 'dni', 'dni');
const POP = popOf(N_DAY);
const sortedCache = new WeakMap<number[], Float64Array>();
const sortedOf = (xs: number[]): Float64Array => {
  let s = sortedCache.get(xs);
  if (!s) sortedCache.set(xs, (s = Float64Array.from(xs).sort()));
  return s;
};
export const bGap = (s: State): { d: number; at: number } => ksGap(sortedOf(s.bSample!), POP);
const daysAfter = DAYS - BREAK_DAY + 1;
export const dayStats = (days: readonly number[]) => ({
  inBand: days.filter((v) => v >= EXPECTED - BAND_K * SD_DAY && v <= EXPECTED + BAND_K * SD_DAY).length,
  below: days.slice(BREAK_DAY - 1).filter((v) => v < EXPECTED).length,
  sum: sumZ(days, BREAK_DAY, EXPECTED, VAR_DAY),
});

// ── obrazy ──
const CAP_SKLAD = 'Niebieskie słupki: skład całego dnia (serwer logowania). Pomarańczowe: skład próby. Liczby nad parami to wkłady do chi-kwadrat.';
const featureTable: SceneSpec['overlays'] = [{
  kind: 'table', id: 'cechy', title: 'Co wiemy o każdej sesji', columns: ['cecha', 'znana dla'],
  rows: [
    { header: 'liczba sesji', cells: [{ text: 'wszystkich' }] },
    { header: 'sprzęt', cells: [{ text: 'wszystkich' }] },
    { header: 'wersja klienta', cells: [{ text: 'wszystkich' }] },
    { header: 'strefa startu', cells: [{ text: 'wszystkich' }] },
    { header: 'długość sesji', cells: [{ text: 'wszystkich' }] },
    { header: 'czas klatki', cells: [{ text: 'tylko próby', strong: true }] },
  ],
}];
const answerTable: SceneSpec['overlays'] = [{
  kind: 'table', id: 'procedura', title: 'Codzienna kontrola samplera', placement: 'full', columns: ['co liczymy', 'wczoraj'],
  rows: [
    { header: 'liczebność w rozrzutach', cells: [{ text: `${fmtNum(Z_YEST, 2)} rozrzutu poniżej ${e0}`, strong: true }] },
    { header: 'chi-kwadrat składu 3–4 cech', cells: [{ text: `sprzęt: ${fmtChi(CHI_A.stat)} (granica ${fmtChi(CHI_LIMIT)})`, strong: true }] },
    { header: `licznik sesji > ${fmtInt(B_MAX_MIN)} min`, cells: [{ text: 'oczekiwane obok obserwowanych' }] },
    { header: 'wykres kontrolny i linia sumy', cells: [{ text: 'suma od początku miesiąca' }] },
  ],
}];
function viewOf(s: State): SceneSpec {
  switch (s.phase) {
    case 0: return skladScene({ shares: SHARES, obs: null, chi: null, crash: null }, 'Niebieskie słupki: skład całego dnia według sprzętu, z serwera logowania.');
    case 1: return skladScene({ shares: SHARES, obs: null, chi: null, crash: null }, 'Niebieskie słupki: skład całego dnia według sprzętu, z serwera logowania.', featureTable);
    case 2: return countScene(N_DAY, RATE, YESTERDAY, `wczoraj: ${fmtInt(YESTERDAY)}`, `Słupki: jak często zdrowy sampler daje daną liczbę sesji. Przerywana kreska: oczekiwane ${e0}; pas: 95% dni.`);
    case 3: return skladScene({ shares: SHARES, obs: OBS_A, chi: CHI_A, crash: null }, CAP_SKLAD);
    case 4: return ecdfScene(POP, sortedOf(s.bSample!), bGap(s),
      `Niebieskie schodki: całość. Pomarańczowe: próba ${sessions(N_KS)} z samplera B. Sesji dłuższych niż ${fmtInt(B_MAX_MIN)} min: oczekiwane ${fmtInt(N_KS * B_LOST)}, w próbie ${fmtInt(countAbove(s.bSample!, B_MAX_MIN))}.`);
    case 5: return controlScene({ days: s.days!, expected: EXPECTED, varDay: VAR_DAY, showSum: true }, `Kropki: sesje w próbie dzień po dniu; pas ${fmtInt(BAND_LO)}–${fmtInt(BAND_HI)}. Na dole: suma odchyleń od ${e0} i jej granice (przerywane).`);
    case 6: return skladScene({ shares: SHARES, obs: OBS_C, chi: CHI_C, crash: { pop: POP_CRASH_SHARE, sample: CRASH_SHARE_C } }, `${CAP_SKLAD} Para po prawej: odsetek awarii.`);
    default: return skladScene({ shares: SHARES, obs: OBS_A, chi: CHI_A, crash: null }, CAP_SKLAD, answerTable);
  }
}
const viewCache = new WeakMap<State, SceneSpec>();
const view = (s: State): SceneSpec => {
  let v = viewCache.get(s);
  if (!v) viewCache.set(s, (v = viewOf(s)));
  return v;
};
const fadeIn = (lead: string) => ({ duration: 1.4, lead, frame: (prev: State, next: State, t: number) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : crossfade(view(prev), view(next), t)) });

// ── wzory ──
const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });
const sdFormula: LiveFormula = {
  result: term('typowy rozrzut', SD_DAY, sd1, 'pas'),
  expr: ['√(', term('sesje dnia', N_DAY, fmtInt(N_DAY)), '×', term('szansa', RATE, fmtNum(RATE)), '×', term('(1 − szansa)', 1 - RATE, fmtNum(1 - RATE)), ')'],
};
const distFormula: LiveFormula = {
  result: term('odległość w rozrzutach', -Z_YEST, fmtNum(-Z_YEST, 2), 'proba'),
  expr: ['(', term('wczoraj', YESTERDAY, fmtInt(YESTERDAY), 'proba'), '−', term('oczekiwane', EXPECTED, e0, 'oczekiwane'), ') /', term('typowy rozrzut', SD_DAY, sd1, 'pas')],
  note: `Szansa tak dalekiego wyniku przy zdrowym samplerze, w którąkolwiek stronę: ok. ${fmtPct(twoSided(Z_YEST), 1)}.`,
};
const chiFormulas = (c: ReturnType<typeof chiOf>, obs: readonly number[]): LiveFormula[] => [
  {
    result: term('wkład słabego sprzętu', c.parts[0], fmtChi(c.parts[0]), 'wklad'),
    expr: ['(', term('obserwowane', obs[0], fmtNum(obs[0], 1), 'proba'), '−', term('oczekiwane', c.expected[0], fmtNum(c.expected[0], 2), 'calosc'), ')² /', term('oczekiwane', c.expected[0], fmtNum(c.expected[0], 2), 'calosc')],
  },
  {
    result: term('chi-kwadrat zgodności', c.stat, fmtChi(c.stat), 'chi'),
    expr: [term('wkład słaby', c.parts[0], fmtChi(c.parts[0]), 'wklad'), '+', term('wkład średni', c.parts[1], fmtChi(c.parts[1]), 'wklad'), '+', term('wkład mocny', c.parts[2], fmtChi(c.parts[2]), 'wklad')],
    note: `Granica 5% dla trzech klas: ${fmtChi(CHI_LIMIT)}. Szansa takiej lub większej niezgodności przy zdrowym samplerze: ${fmtPct(c.p, c.p < 0.001 ? 3 : 0)}.`,
  },
];

// ── predykcje ──
export const PREDICT_SKLAD = '5.23-p-sklad';
export const PREDICT_KS = '5.23-p-ks';
const obsText = OBS_A.map((v) => fmtInt(v)).join(' / '), shareText = SHARES.map((v) => fmtPct(v).replace('%', '')).join(' / ');
const predictSklad: PredictTask = {
  kind: 'predykcja', id: PREDICT_SKLAD, title: 'przypadek czy sygnał',
  prompt: `Wczorajsza próba ma ${obsText} sesji na słabym / średnim / mocnym sprzęcie. W całości udziały wynoszą ${shareText}%. **Zwykły przypadek czy sygnał, że sampler gubi sesje?**`,
  input: { type: 'choice', options: [{ id: 'przypadek', text: 'Zwykły przypadek — próba zawsze trochę odbiega od całości' }, { id: 'sygnal', text: 'Sygnał — tak duże odstępstwo rzadko zdarza się zdrowemu samplerowi' }] },
  hints: ['Porównaj każdą klasę z tym, ile sesji tej klasy powinno być przy tej liczebności próby.', `Oczekiwane: ${fmtInt(N_A)} × udział klasy. Na słabym sprzęcie to ${fmtNum(CHI_A.expected[0], 1)}, a jest ${fmtInt(OBS_A[0])}.`, `Wkłady (obserwowane − oczekiwane)² / oczekiwane: ${CHI_A.parts.map(fmtChi).join(' + ')} = ${fmtChi(CHI_A.stat)}. Zdrowy sampler przekracza sumę ${fmtChi(CHI_LIMIT)} tylko w ${fmtPct(0.05)} dni.`],
  explanation: 'Odstępstwa wszystkich klas, każde mierzone względem oczekiwanej liczby, sumują się do jednej miary niezgodności.',
  reveal: (answer) => {
    const ok = answer === 'sygnal';
    return { truthText: `sygnał: suma wkładów ${fmtChi(CHI_A.stat)} przy granicy ${fmtChi(CHI_LIMIT)}`, verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? `Dobrze. Zdrowy sampler daje tak dużą niezgodność w ok. ${fmtPct(CHI_A.p, 3)} dni.` : `Próba odbiega od całości zawsze, ale tu słaby sprzęt ma ${fmtInt(OBS_A[0])} sesji zamiast ${fmtNum(CHI_A.expected[0], 1)}. Takie odstępstwo zdrowy sampler daje w ok. ${fmtPct(CHI_A.p, 3)} dni.` };
  },
  samples: { correct: 'sygnal', wrong: 'przypadek' },
};
const predictKs: PredictTask = {
  kind: 'predykcja', id: PREDICT_KS, title: 'czy odstęp schodków wystarczy',
  prompt: `Sampler B gubi sesje dłuższe niż ${fmtInt(B_MAX_MIN)} min, czyli ${fmtPct(B_LOST, 2)} całości. Bez szumu losowania jego schodki długości odstają od schodków całości najwyżej o ${fmtFixed(B_LOST, 3)}. **Czy w próbie ${sessions(N_KS)} ten odstęp odróżni B od zdrowego samplera?**`,
  input: { type: 'choice', options: [{ id: 'tak', text: 'Tak — każdy systematyczny brak widać na schodkach' }, { id: 'nie', text: 'Nie — utonie w zwykłym szumie próby' }] },
  hints: ['Zdrowa próba też ma schodki, które odstają od całości. Pytanie: o ile typowo.', `Typowy odstęp zdrowej próby rośnie, gdy próba maleje: to mniej więcej ${fmtNum(KS_MEDIAN_COEF)} / √(liczba sesji).`, `Dla ${sessions(N_KS)}: typowo ${fmtNum(KS_MEDIAN_COEF)} / √${fmtInt(N_KS)} = ${fmtFixed(ksMedian(N_KS), 3)}, granica 5%: ${fmtNum(KS_LIMIT_COEF)} / √${fmtInt(N_KS)} = ${fmtFixed(ksLimit(N_KS), 3)}.`],
  explanation: `Przy ${fmtInt(N_KS)} sesjach zdrowa próba ma typowo taki sam odstęp jak systematyczny odstęp samplera B.`,
  reveal: (answer, state) => {
    const s = state as State, g = s.bSample ? bGap(s) : null, ok = answer === 'nie';
    const draw = g ? ` W tym losowaniu odstęp wyszedł ${fmtFixed(g.d, 3)} — ${g.d > ksLimit(N_KS) ? 'ponad granicę; przy tej liczbie sesji zdarza się to samplerowi B tylko w części dni' : 'pod granicą'}.` : '';
    return { truthText: `nie: typowy odstęp zdrowej próby ${fmtFixed(ksMedian(N_KS), 3)}, granica ${fmtFixed(ksLimit(N_KS), 3)}`, verdict: ok ? 'trafione' : 'daleko',
      comment: (ok ? 'Dobrze. Utrata ogona jest za mała na miarę, która patrzy na cały rozkład naraz.' : `Odstęp ${fmtFixed(B_LOST, 3)} to dokładnie tyle, ile typowo ma zdrowa próba ${sessions(N_KS)}.`) + draw };
  },
  samples: { correct: 'nie', wrong: 'tak' },
};

const steps: Array<Step<State>> = [
  {
    id: 'cechy', title: 'Co znaczy „reprezentatywna”',
    what: `Niebieskie słupki to skład całego dnia według sprzętu: ${POP_COUNTS.map(fmtInt).join(' / ')} z ${sessions(N_DAY)}. Serwer logowania widzi każdą sesję, więc zna jej liczbę, sprzęt, wersję klienta, strefę startu i długość. Pełna telemetria, np. czas klatki, jest tylko w próbie. Próba ma [[reprezentatywność]] (representativeness), gdy odtwarza całość w cechach, które badamy, np. w czasie klatki i awariach.`,
    why: `Czasu klatki poza próbą nie znamy, więc na nim zgodności nie sprawdzimy. Sprawdzamy cechy pomocnicze, które serwer logowania zna dla wszystkich sesji. Zgodność na nich to warunek konieczny, nie dowód: niezgodność obala reprezentatywność, a zgodność tylko jej nie przeczy. W kroku ${stepNo('liczebnosc')} zaczynamy od najprostszej: liczby sesji.`,
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'liczebnosc', title: 'Liczebność',
    what: `Zdrowy sampler bierze każdą sesję z szansą ${fmtPct(RATE)}. Oczekujemy ${fmtInt(N_DAY)} × ${fmtNum(RATE)} = ${e0} sesji, z typowym rozrzutem ${sd1}. Wczoraj przyszło ${fmtInt(YESTERDAY)}: odległość ${fmtNum(-Z_YEST, 2)} rozrzutu, czyli ${fmtNum(Z_YEST, 2)} rozrzutu poniżej oczekiwanej. Tak daleki wynik, w którąkolwiek stronę, zdrowy sampler daje w ok. ${fmtPct(twoSided(Z_YEST), 1)} dni. To [[niezgodność proporcji próby]] (sample ratio mismatch, SRM): próba ma inną liczebność, niż zakłada losowanie.`,
    why: `To najprostszy sygnał i kosztuje jedno zliczenie. W lekcji 5.5 wynik ${fmtInt(PREV_DAY)} leżał ${fmtNum((EXPECTED - PREV_DAY) / SD_DAY, 2)} rozrzutu od ${e0} — zwykły dzień. ${fmtInt(YESTERDAY)} jest już podejrzane. Liczebność mówi tylko, że czegoś brakuje; czego, pokaże skład w kroku ${stepNo('sklad')}.`,
    formulas: () => [sdFormula, distFormula],
    apply: (s) => ({ ...s, phase: 2 }),
    animate: fadeIn('Rysujemy, jak często zdrowy sampler daje daną liczbę sesji.'),
  },
  {
    id: 'sklad', title: 'Skład', predict: predictSklad,
    what: `Pomarańczowe słupki to skład wczorajszej próby: ${obsText} sesji. Gdyby próba miała skład całości, przy ${fmtCountCase(N_A, 'sesji', 'sesjach')} oczekiwalibyśmy ${fmtInt(N_A)} × ${fmtNum(SHARES[0])} = ${fmtNum(CHI_A.expected[0], 1)} słabych, ${fmtNum(CHI_A.expected[1], 1)} średnich i ${fmtNum(CHI_A.expected[2], 1)} mocnych. Dla każdej klasy liczymy wkład (obserwowane − oczekiwane)² / oczekiwane. Suma wkładów to [[statystyka chi-kwadrat zgodności]] (chi-squared goodness-of-fit statistic): ${CHI_A.parts.map(fmtChi).join(' + ')} = ${fmtChi(CHI_A.stat)}. Zdrowy sampler przekracza ${fmtChi(CHI_LIMIT)} w ${fmtPct(0.05)} dni (granica dla trzech klas).`,
    why: `Prawie cały wynik daje słaby sprzęt (wkład ${fmtChi(CHI_A.parts[0])} z ${fmtChi(CHI_A.stat)}), więc wiemy, gdzie szukać: sesje słabych komputerów giną po wylosowaniu, np. klient pada przed wysłaniem. Dla porównania zdrowy dzień ${HEALTHY_EXAMPLE.join(' / ')} daje ${fmtChi(CHI_H.stat)}. W kroku ${stepNo('rozklad')} sprawdzimy cechę ciągłą: długość sesji.`,
    formulas: () => chiFormulas(CHI_A, OBS_A),
    apply: (s) => ({ ...s, phase: 3 }),
    animate: fadeIn('Stawiamy obok siebie skład całości i skład wczorajszej próby.'),
  },
  {
    id: 'rozklad', title: 'Rozkład długości', predict: predictKs,
    what: (s) => {
      const g = bGap(s), over = g.d > ksLimit(N_KS);
      return `Sampler B gubi sesje dłuższe niż ${fmtInt(B_MAX_MIN)} min (przepełniony bufor), czyli ${fmtPct(B_LOST, 2)} całości. Niebieskie schodki to [[dystrybuanta empiryczna]] długości wszystkich sesji, pomarańczowe — próby ${sessions(N_KS)} z samplera B. Największy pionowy odstęp schodków to [[statystyka Kołmogorowa–Smirnowa]] (Kolmogorov–Smirnov statistic). Bez szumu losowania wynosiłby ${fmtFixed(B_LOST, 3)}; w tym losowaniu wyszedł ${fmtFixed(g.d, 3)}, ${over ? 'ponad granicę' : 'pod granicą'} ${fmtFixed(ksLimit(N_KS), 3)}. Zdrowa próba ${sessions(N_KS)} ma typowo odstęp ${fmtFixed(ksMedian(N_KS), 3)}. Prosty licznik ogona: sesji dłuższych niż ${fmtInt(B_MAX_MIN)} min oczekujemy ${fmtInt(N_KS)} × ${fmtFixed(B_LOST, 4)} = ${fmtInt(N_KS * B_LOST)}, a w próbie jest ${fmtInt(countAbove(s.bSample!, B_MAX_MIN))}.`;
    },
    why: `Odstęp schodków patrzy na cały rozkład naraz, więc brak ${fmtPct(B_LOST, 2)} sesji w ogonie ginie w szumie: zdrowy sampler daje odstęp ${fmtFixed(B_LOST, 3)} lub większy w ok. ${fmtPct(ksChance(B_LOST, N_KS))} dni. Przy ${sessions(N_KS_BIG)} granica spada do ${fmtFixed(ksLimit(N_KS_BIG), 3)} i ten sam odstęp ją przekracza (szansa przy zdrowym ${fmtPct(ksChance(B_LOST, N_KS_BIG), 1)}). Pytanie o konkretny fragment rozkładu wykrywa tę wadę od razu. W kroku ${stepNo('kontrola')} przechodzimy od jednego dnia do kontroli dzień po dniu.`,
    formulas: (s) => {
      const g = bGap(s);
      return [
        { result: term('granica 5%', ksLimit(N_KS), fmtFixed(ksLimit(N_KS), 3), 'granica'), expr: [term('współczynnik', KS_LIMIT_COEF, fmtNum(KS_LIMIT_COEF)), '/ √', term('sesje w próbie', N_KS, fmtInt(N_KS))],
          note: `Odstęp w tym losowaniu: ${fmtFixed(g.d, 3)}, przy ${fmtNum(g.at, 1)} min.` },
        { result: term('oczekiwane ponad próg', N_KS * B_LOST, fmtInt(N_KS * B_LOST), 'ogon'), expr: [term('sesje w próbie', N_KS, fmtInt(N_KS)), '×', term('odsetek ponad próg', B_LOST, fmtFixed(B_LOST, 4))] },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 4, bSample: Array.from(drawFixedSample(POP, { kind: 'B', rate: 1, lossA: 0, maxB: B_MAX_MIN, lossC: 0 }, N_KS, env.rng(STREAM_B))) }),
    animate: fadeIn('Rysujemy schodki długości: całości i próby z samplera B.'),
  },
  {
    id: 'kontrola', title: 'Stała kontrola',
    what: (s) => {
      const d = dayStats(s.days!), aft = DAYS - BREAK_DAY + 1;
      const band = d.inBand === DAYS ? `wszystkie ${dni(DAYS)} leżą w pasie` : `w pasie ${verbFor(d.inBand, 'leży', 'leżą', 'leży')} ${fmtInt(d.inBand)} z ${dni(DAYS)}`;
      const below = d.below === aft ? `wszystkie ${dni(aft)} od ${fmtInt(BREAK_DAY)}. dnia leżą poniżej środka` : `od ${fmtInt(BREAK_DAY)}. dnia poniżej środka ${verbFor(d.below, 'leży', 'leżą', 'leży')} ${fmtInt(d.below)} z ${dni(aft)}`;
      return `Na scenie [[wykres kontrolny]] (control chart): dzień po dniu liczba sesji w próbie, kreska środka ${e0} i pas od ${fmtInt(BAND_LO)} do ${fmtInt(BAND_HI)} (${e0} ± ${fmtInt(BAND_K)} rozrzuty po ${sd1}). Od ${fmtInt(BREAK_DAY)}. dnia sampler A gubi ${fmtPct(SHIFT_LOSS)} sesji słabego sprzętu, więc oczekujemy ${fmtInt(SHIFT_EXPECTED)} sesji dziennie: ${fmtNum(-SHIFT_Z, 2)} rozrzutu poniżej środka. W tym losowaniu ${band}; ${below}. Na dole linia sumy: odchylenia od ${e0} dodawane od początku miesiąca. Suma ${dni(d.sum.k)} od ${fmtInt(BREAK_DAY)}. dnia to ${fmtInt(d.sum.sum)} zamiast ${fmtInt(d.sum.exp)}, czyli ${fmtNum(-d.sum.z, 1)} rozrzutu sumy poniżej oczekiwanej. Przerywane granice linii sumy to ± ${fmtInt(BAND_K)} rozrzuty sumy: ${fmtInt(BAND_K)} × √(liczba dni × ${fmtInt(VAR_DAY)}), więc rozchodzą się z każdym dniem.`;
    },
    why: `Dzień ${fmtNum(-SHIFT_Z, 2)} rozrzutu poniżej środka to nic niezwykłego, więc pas zwykle milczy. Ale odchylenia dni się sumują: przez ${dni(daysAfter)} suma spada o ok. ${fmtInt(daysAfter)} × ${fmtInt(EXPECTED - SHIFT_EXPECTED)} = ${fmtInt(daysAfter * (EXPECTED - SHIFT_EXPECTED))}, a jej rozrzut rośnie tylko do √(${fmtInt(daysAfter)} × ${fmtInt(VAR_DAY)}) = ${fmtNum(Math.sqrt(daysAfter * VAR_DAY), 1)}. Małe trwałe przesunięcie widać w sumie dni, nie w pojedynczym dniu. Progi alarmów dla linii sumy to temat lekcji 10.6.`,
    formulas: (s) => {
      const z = dayStats(s.days!).sum;
      return [{
        result: term('z sumy', z.z, fmtNum(z.z, 1), 'suma'),
        expr: ['(', term(`suma ${dni(z.k)}`, z.sum, fmtInt(z.sum), 'dni'), '−', term('suma oczekiwanych', z.exp, fmtInt(z.exp), 'srodek'), ') / √(', term('liczba dni', z.k, fmtInt(z.k)), '×', term('wariancja dnia', VAR_DAY, fmtInt(VAR_DAY)), ')'],
        note: `Wariancja dnia = ${fmtInt(N_DAY)} × ${fmtNum(RATE)} × ${fmtNum(1 - RATE)} = ${fmtInt(VAR_DAY)}, czyli kwadrat typowego rozrzutu.`,
      }];
    },
    apply: (s, env) => ({ ...s, phase: 5, days: controlDays(env) }),
    animate: { duration: 2.5, lead: 'Dokładamy dzień po dniu kolejne liczby sesji w próbie.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next)
        : crossfade(view(prev), controlScene({ days: next.days!, expected: EXPECTED, varDay: VAR_DAY, showSum: true, grow: phase(t, 0.3, 1) }, view(next).caption ?? ''), Math.min(1, t / 0.3))) },
  },
  {
    id: 'awarie', title: 'Zgodny skład nie wystarcza',
    what: `Sampler C gubi ${fmtPct(C_LOSS)} sesji z awarią, w każdej klasie sprzętu. Z każdych ${sessions(N_DAY)} dnia zostaje średnio ${fmtNum(N_KEPT_C, 1)}, w tym ${fmtNum(CRASH_KEPT_C, 1)} z awarią; w dziennej próbie ${fmtPct(RATE)} to ok. ${sessions(Math.round(N_KEPT_C * RATE))} zamiast ${e0}. Skład próby: ${OBS_C.map((v) => fmtShare(v / OBS_C.reduce((a, b) => a + b, 0))).join(' / ')} — prawie jak w całości; chi-kwadrat takiej próby bez szumu losowania: ${CHI_C.parts.map(fmtChi).join(' + ')} = ${fmtChi(CHI_C.stat)}, daleko pod granicą ${fmtChi(CHI_LIMIT)}. Tymczasem odsetek awarii w próbie: ${fmtNum(CRASH_KEPT_C, 1)} / ${fmtNum(N_KEPT_C, 1)} = ${fmtCrash(CRASH_SHARE_C)} zamiast ${fmtCrash(POP_CRASH_SHARE)}.`,
    why: `Kontrola wykrywa tylko wady, które zostawiają ślad na sprawdzanych cechach. Awarie zdarzają się w każdej klasie, więc ich utrata prawie nie zmienia składu sprzętu. Liczebność i linia sumy pokażą, że brakuje ok. ${fmtPct(1 - N_KEPT_C / N_DAY)} sesji (ok. ${fmtInt(Math.round(N_KEPT_C * RATE))} zamiast ${e0} dziennie), ale nie powiedzą, których. To [[utrata logów przy awarii]] z lekcji 5.12: że giną właśnie sesje z awarią, pokaże dopiero cecha „awaria” z innego źródła, np. zerwane połączenia widziane przez serwer logowania.`,
    formulas: () => [{
      result: term('odsetek awarii w próbie', CRASH_SHARE_C, fmtCrash(CRASH_SHARE_C), 'awarie'),
      expr: [term('sesje z awarią, które zostały', CRASH_KEPT_C, fmtNum(CRASH_KEPT_C, 1), 'awarie'), '/', term('sesje, które zostały', N_KEPT_C, fmtNum(N_KEPT_C, 1))],
      note: `W całości: ${fmtCrash(POP_CRASH_SHARE)}.`,
    }],
    apply: (s) => ({ ...s, phase: 6 }),
    animate: fadeIn('Zamieniamy wykres kontrolny na skład próby samplera C i dokładamy parę „awarie”.'),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `Wczorajsza próba nie jest reprezentatywna. Liczebność leży ${fmtNum(Z_YEST, 2)} rozrzutu poniżej oczekiwanej, a skład sprzętu daje chi-kwadrat ${fmtChi(CHI_A.stat)} przy granicy ${fmtChi(CHI_LIMIT)}: sampler gubi słaby sprzęt (${fmtPct(A_LOSS)} jego sesji). [[waga|Ważenie]] po sprzęcie (lekcja 5.9) wyrówna skład, ale nie odtworzy tego, co zginęło razem z sesjami: jeśli giną sesje, w których klient padł, z próby znikają właśnie awarie słabego sprzętu.`,
    why: `To procedura na każdy dzień: liczebność w rozrzutach, skład 3–4 cech chi-kwadratem, licznik ogona długości i wykres kontrolny z linią sumy od początku miesiąca. Zgodność na tych cechach nie dowodzi zgodności na pozostałych (krok ${stepNo('awarie')}).`,
    apply: (s) => ({ ...s, phase: 7 }),
  },
];

const lesson: Lesson<State> = {
  id: '5.23', title: 'Jak poznać, że sampler się psuje?', part: 5, level: 'rdzeń', requires: ['5.5'], defaultSeed: 82,
  question: `Sampler pełnej telemetrii ma brać ${fmtPct(RATE)} sesji. Wczoraj wysłał ${fmtInt(YESTERDAY)} sesji zamiast ok. ${e0}, a słaby sprzęt stanowi w próbie ${fmtPct(OBS_A[0] / N_A, 1)}, podczas gdy w logach serwera logowania (które widzą wszystkie sesje) — ${fmtPct(SHARES[0])}. Czy próba jest reprezentatywna? Jak sprawdzać to codziennie, żeby wykryć psujący się sampler, zanim raporty z miesiąca okażą się bezwartościowe?`,
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

import { ease } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { DEFAULT_SEED_X, F_RULE, ODD_SHARE, WORLD0, analyze, drawPlayers, expected, guessVerdict, stepNo, type Players, type Stats } from './model';
import { LOOKS, fmtF, sceneOf } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: 0 | 1 | 2 | 3 | 4 | 5; d: Players }
const setup = (env: Env): State => ({ phase: 0, d: drawPlayers(env) });

const st = (s: State): Stats => analyze(s.d);
const view = (s: State): SceneSpec => sceneOf(st(s), LOOKS[s.phase]);

const f1 = (x: number): string => fmtFixed(x, 1), f2 = (x: number): string => fmtFixed(x, 2), f3 = (x: number): string => fmtFixed(x, 3), pp = (x: number): string => fmtPct(x, 1);
const term = (label: string, value: number, text: string): LiveFormula['result'] => ({ label, value, text });

/** Komentarz po predykcji: rozpoznaje pomyłkę po tym, do której liczby odpowiedź leży najbliżej. */
export function revealComment(g: number, a: Stats, verdict: 'trafione' | 'blisko' | 'daleko'): string {
  if (verdict === 'trafione') return 'Zgadza się: różnicę czasu przeliczasz na gracza, któremu zmieniło się ustawienie.';
  const dt = Math.abs(g - a.dTime), dr = Math.abs(g - (a.ratio as number));
  if (dt <= 0.15 && dt < dr) return 'To wpływ parzystości na czas sesji, a nie wpływ cieni. Cienie zmieniły się tylko u części graczy, więc ta różnica jest za mała, żeby opisywać jednego gracza.';
  const k1 = stepNo('naiwnie'), k2 = stepNo('przypadek');
  if (a.naive !== null && Math.abs(g - a.naive) <= 0.5) return `To naiwna różnica z kroku ${k1}: miesza wpływ cieni z tym, że wysokie cienie wybierają zapaleńcy. Licz na grupach wyznaczonych parzystością.`;
  if (g === 0 && a.dTime !== 0) return `Zero znaczyłoby, że cienie nie zmieniają czasu sesji, a różnica czasu z kroku ${k2} zerem nie jest. Podziel zmianę czasu przez zmianę odsetka z wysokimi cieniami.`;
  if (g * a.dTime < 0) return `Znak nie zgadza się z różnicą czasu z kroku ${k2}. Podziel zmianę czasu przez zmianę odsetka z wysokimi cieniami.`;
  return 'Kierunek się zgadza, ale liczba nie wynika z obu różnic: podziel zmianę czasu przez zmianę odsetka z wysokimi cieniami.';
}

const SAMPLE_EST =analyze(drawPlayers(makeEnv(DEFAULT_SEED_X, {}))).est as number;
export const PREDICT_RATIO = 'x-p-iloraz';
const predictRatio: PredictTask = {
  kind: 'predykcja', id: PREDICT_RATIO, title: 'ile zmieniają cienie',
  prompt: 'Parzystość zmieniła czas sesji i odsetek graczy z wysokimi cieniami (liczby z poprzedniego kroku). **O ile minut zmieniają czas sesji wysokie cienie u gracza, któremu domyślne ustawienie je przestawiło?** Wpisz liczbę minut; minus znaczy skrócenie sesji.',
  input: { type: 'number', min: -5, max: 5, step: 0.1, unit: 'min', format: (v) => `${fmtFixed(v, 1)} min` },
  hints: [
    'Czy cienie zmieniły się u wszystkich graczy z nieparzystymi identyfikatorami, czy tylko u części z nich?',
    'Różnicę czasu między grupami wywołała tylko ta część graczy, której parzystość zmieniła cienie. Jaka to część?',
    'Podziel wpływ parzystości na czas sesji przez wpływ parzystości na odsetek graczy z wysokimi cieniami, oba z poprzedniego kroku.',
  ],
  explanation: 'Różnica czasu dotyczy całej grupy, a cienie zmieniły się tylko u części graczy. Dzielenie przez tę część daje efekt na jednego gracza, któremu ustawienie się zmieniło.',
  reveal: (answer, state) => {
    const a = analyze((state as State).d), g = Number(answer), verdict = guessVerdict(g, a);
    return { truthText: `${f1(a.est as number)} min`, verdict, comment: revealComment(g, a, verdict) };
  },
  samples: { correct: SAMPLE_EST, wrong: 5 },
};

const steps: Array<Step<State>> = [
  { id: 'naiwnie', title: 'Naiwne porównanie',
    what: (s) => { const a = st(s); return `Dzielimy ${fmtInt(a.n)} graczy na tych z wysokimi cieniami (${pp(a.shareHigh)} graczy) i z niskimi (${pp(1 - a.shareHigh)}) i liczymy średnią długość sesji w Arenie. W tym losowaniu: ${f2(a.meanHigh as number)} − ${f2(a.meanLow as number)} = ${f2(a.naive as number)} min. Wygląda na to, że wysokie cienie wydłużają sesję.`; },
    why: () => `Wysokie cienie włączają sobie głównie zapaleńcy (obwódka na scenie: w symulacji ich znamy, w logach nie ma takiej kolumny), a oni grają dłużej niezależnie od cieni. To porównanie miesza wpływ cieni z tym, kim są gracze, którzy je wybrali: zapaleniec to [[zmienna zakłócająca]] (diagram po lewej). [[wyrównanie składu|Wyrównanie składu]] (lekcja 11.11) nic tu nie da, bo nie ma po czym wyrównywać. W kroku ${stepNo('przypadek')} szukamy porównania, w którym gracz nie wybiera sam.`,
    formulas: (s) => { const a = st(s); return [{ result: term('różnica średnich czasów sesji (min)', a.naive as number, f2(a.naive as number)), expr: [term('średni czas sesji z wysokimi cieniami (min)', a.meanHigh as number, f2(a.meanHigh as number)), '−', term('średni czas sesji z niskimi cieniami (min)', a.meanLow as number, f2(a.meanLow as number))] }]; },
    apply: (s) => ({ ...s, phase: 1 }),
    animate: { duration: 1.5, lead: 'Słupki rosną do długości wynikających z logów.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : sceneOf(st(next), { ...LOOKS[1], grow: ease(t) })) } },
  { id: 'przypadek', title: 'Błąd konfiguracji jak losowanie',
    what: (s) => { const a = st(s); return `Błąd w konfiguracji dał domyślnie wysokie cienie graczom z nieparzystym identyfikatorem, a parzystym niskie. To [[eksperyment naturalny]] (natural experiment): o przydziale zdecydowało coś niezależnego od graczy, choć nikt tego nie planował. Porównujemy grupy wyznaczone parzystością. Odsetek z wysokimi cieniami: ${pp(a.shareEven)} u parzystych i ${pp(a.shareOdd)} u nieparzystych, czyli ${f3(a.shareOdd)} − ${f3(a.shareEven)} = ${f3(a.dShare)} (${f1(a.dShare * 100)} punktu procentowego). Średni czas sesji: ${f2(a.timeOdd)} − ${f2(a.timeEven)} = ${f2(a.dTime)} min.`; },
    why: () => `Parzystość identyfikatora to los, nie wybór gracza, więc obie grupy są jak dwie losowe grupy z [[losowy przydział|losowego przydziału]] (lekcja 11.3): udziały zapaleńców różnią się w nich tylko przypadkiem (sprawdzimy to w kroku ${stepNo('warunki')}). Grupy różnią się jednak ustawieniem cieni tylko w części: zapaleńcy mają wysokie cienie w obu, a z pozostałych graczy zostawiła je tylko część nieparzystych. Różnica czasu dotyczy więc grup, które różnią się ustawieniem tylko częściowo.`,
    formulas: (s) => { const a = st(s); return [
      { result: term('wpływ parzystości na odsetek z wysokimi cieniami', a.dShare, f3(a.dShare)), expr: [term('odsetek z wysokimi cieniami, nieparzyści', a.shareOdd, f3(a.shareOdd)), '−', term('odsetek z wysokimi cieniami, parzyści', a.shareEven, f3(a.shareEven))] },
      { result: term('wpływ parzystości na czas sesji (min)', a.dTime, f2(a.dTime)), expr: [term('średni czas sesji, nieparzyści (min)', a.timeOdd, f2(a.timeOdd)), '−', term('średni czas sesji, parzyści (min)', a.timeEven, f2(a.timeEven))] },
    ]; },
    apply: (s) => ({ ...s, phase: 2 }) },
  { id: 'iloraz', title: 'Iloraz dwóch różnic', predict: predictRatio,
    what: (s) => { const a = st(s); return `Dzielimy zmianę czasu sesji przez zmianę odsetka graczy z wysokimi cieniami: ${f2(a.dTime)} / ${f3(a.dShare)} = ${f1(a.est as number)} min. Parzystość identyfikatora to tu [[zmienna instrumentalna]] (instrumental variable): działa jak los, przesuwa szansę na wysokie cienie i, jak zakładamy, nie wpływa na sesję żadną inną drogą. Wynik: ${f1(a.est as number)} min na gracza, któremu domyślne ustawienie przestawiło cienie.`; },
    why: (s) => `Różnica odsetków z kroku ${stepNo('przypadek')} mówi, że w grupie nieparzystych wysokie cienie ma o ${f1(st(s).dShare * 100)} punktu procentowego więcej graczy niż wśród parzystych. Tylu graczy na każdych 100 w tej grupie błąd przestawił, i tylko oni „pracowali” na różnicę czasu ${f2(st(s).dTime)} min. Dzielimy więc różnicę między grupami przez tę część i dostajemy efekt na jednego gracza, któremu ustawienie się zmieniło. Czy ten iloraz jest wiarygodny, zależy od trzech warunków z kroku ${stepNo('warunki')}.`,
    formulas: (s) => { const a = st(s); return [{ result: term('efekt wysokich cieni na czas sesji (min)', a.est as number, f1(a.est as number)), expr: [term('wpływ parzystości na czas sesji (min)', a.dTime, f2(a.dTime)), '/', term('wpływ parzystości na odsetek z wysokimi cieniami', a.dShare, f3(a.dShare))] }]; },
    apply: (s) => ({ ...s, phase: 3 }) },
  { id: 'warunki', title: 'Trzy warunki instrumentu',
    what: (s) => { const a = st(s); return `(a) Instrument zmienia cechę: parzystość przesunęła odsetek z wysokimi cieniami o ${f1(a.dShare * 100)} punktu procentowego. Czy to dużo na tle przypadku, mówi F pierwszego etapu (first-stage F). Pierwszy etap to sprawdzenie, jak instrument zmienia cechę. F = (różnica odsetków / jej [[błąd standardowy]])² = (${f3(a.dShare)} / ${fmtFixed(a.se1, 4)})² = ${fmtF(a.f)}. Błąd standardowy mówi, o ile taka różnica typowo waha się między losowaniami. Reguła: powyżej ${fmtInt(F_RULE)} instrument jest dość silny.\n\n(b) Instrument działa na wynik tylko przez cechę: błąd zmienił wyłącznie cienie. Gdyby zmienił też na przykład jasność, iloraz przypisałby jej wpływ cieniom.\n\n(c) Instrument jest jak losowy: parzystość nie zależy od tego, czy ktoś jest zapaleńcem, więc udziały zapaleńców w obu grupach różnią się tylko przypadkiem (w tym losowaniu ${pp(a.enthEven)} i ${pp(a.enthOdd)}, widać to tylko w symulacji). Ten przypadek jest wliczony w przedział z kroku ${stepNo('odpowiedz')}.\n\nWynik dotyczy graczy, którym instrument zmienił ustawienie (po angielsku local average treatment effect, LATE), a nie zapaleńców, którzy mają wysokie cienie zawsze.`; },
    why: () => 'Warunek (a) da się sprawdzić w danych: to właśnie F. Warunku (c) nie sprawdzimy, bo zapaleńców nie ma w logach. Warunku (b) też nie, bo droga obok cieni i droga przez cienie zmieniają ten sam czas sesji i w danych się zlewają. Oba opieramy na wiedzy o tym, jak powstał instrument. Dlatego przy każdym instrumencie trzeba pytać, skąd się wziął.',
    formulas: (s) => { const a = st(s); return [{ result: term('F pierwszego etapu', a.f, fmtF(a.f)), expr: ['(', term('wpływ parzystości na odsetek z wysokimi cieniami', a.dShare, f3(a.dShare)), '/', term('błąd standardowy różnicy odsetków', a.se1, fmtFixed(a.se1, 4)), ')²'] }]; },
    apply: (s) => ({ ...s, phase: 4 }) },
  { id: 'odpowiedz', title: 'Odpowiedź z przedziałem',
    what: (s) => {
      const a = st(s), est = a.est as number, hw = a.hw as number, lo = a.lo as number, hi = a.hi as number, zero = lo <= 0 && hi >= 0;
      const verdict = zero ? 'Przedział obejmuje zero, więc w tym losowaniu nie da się wykluczyć, że cienie nie zmieniają sesji.' : hi < 0 ? 'Przedział leży poniżej zera: wysokie cienie skracają sesję, a nie ją wydłużają.' : 'Przedział leży powyżej zera: wysokie cienie wydłużają sesję.';
      return `Wynik z danych: ${f1(est)} min, a [[przedział ufności]] 95% to ${f1(est)} ± ${f1(hw)} min: ${f1(est)} − ${f1(hw)} = ${f1(lo)} i ${f1(est)} + ${f1(hw)} = ${f1(hi)}. ${verdict} Naiwne porównanie z kroku ${stepNo('naiwnie')} dawało ${fmtSigned(a.naive as number, 2)} min, a ta liczba pokazywała zapaleńców.`;
    },
    why: () => `Błąd konfiguracji był eksperymentem naturalnym, a parzystość identyfikatora instrumentem. Takie okazje (błędy konfiguracji, awarie w części serwerów, losowe kolejki) warto zapisywać w dzienniku zmian. Lepiej jednak przydzielać ustawienia losowo i celowo, z [[grupa wstrzymana|grupą wstrzymaną]] (lekcja 11.15): wtedy o instrumencie nie trzeba niczego zakładać.`,
    formulas: (s) => { const a = st(s), est = a.est as number, hw = a.hw as number; return [
      { result: term('dolna granica przedziału (min)', a.lo as number, f1(a.lo as number)), expr: [term('wynik z danych (min)', est, f1(est)), '−', term('połowa przedziału (min)', hw, f1(hw))] },
      { result: term('górna granica przedziału (min)', a.hi as number, f1(a.hi as number)), expr: [term('wynik z danych (min)', est, f1(est)), '+', term('połowa przedziału (min)', hw, f1(hw))] },
    ]; },
    apply: (s) => ({ ...s, phase: 5 }) },
];

const lesson: Lesson<State> = {
  id: '11.16', title: 'Błąd w konfiguracji przestawił cienie połowie graczy — czy to prezent dla analityka?', part: 11, level: 'dodatek', requires: ['11.3', '11.5'], defaultSeed: DEFAULT_SEED_X,
  question: `Gracze z wysokimi cieniami grają w Arenie średnio o ${fmtNum(expected(WORLD0).naive as number, 1)} minuty dłużej niż gracze z niskimi. Ale wysokie cienie włączają sobie głównie zapaleńcy, a oni i tak grają dłużej. Przez miesiąc błąd w konfiguracji ustawiał domyślnie wysokie cienie graczom o nieparzystym identyfikatorze (${fmtPct(ODD_SHARE)} graczy), a większość z nich nie zmieniała ustawień. Czy z tego przypadku da się policzyć, jak cienie naprawdę wpływają na długość sesji?`,
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

import { ease } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BASE_OPTS, BUILD_A_NAME as A, BUILD_B_NAME as B, COEF, COEF_HI, COEF_LO, D_COEF, D_RATE, D_RATE_SIM, D_RATIO, D_SE, DEFAULT_SEED_99,
  GROUP_A, GROUP_B, HW_FACTOR, INTERCEPT, LONG_MIN, MINUTES_RATIO, RATE_A, RATE_B, RATE_RATIO, RATIO_HI, RATIO_LO, SE, SESSION_RATIO,
  SHORT_MAX, SUM_INVERSE, Z95, drawSessions, envRng, meanMinutes, olsLines, perSession, poissonFit, rd, stepNo, type Sessions,
} from './model';
import { COMPACT, FULL, LEVEL_PCT, barsPanel, ciPanel, CI_NARROW, familyTable, mainScene, type Curve } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; data: Sessions | null; hw: Sessions | null }
const setup = (_env: Env): State => ({ phase: 0, data: null, hw: null });

const PS_MAX = 4, RATE_MAX = 0.4;
const term = (label: string, value: number, d: number, tag?: string): FormulaTerm => ({ label, value, text: fmtFixed(value, d), tag });
export const ciText = (r: number, lo: number, hi: number): string => `${fmtFixed(r, D_RATIO)} (${fmtFixed(lo, D_RATIO)}–${fmtFixed(hi, D_RATIO)})`;
const rateCurves = (ra: number, rb: number, d: number): Curve[] => [
  { key: 'a', f: (x) => ra * x, label: `tempo ${fmtFixed(ra, d)}` },
  { key: 'b', f: (x) => rb * x, label: `tempo ${fmtFixed(rb, d)}` },
];
const sessionBars = (g = 1) => barsPanel('sesja', 'przycięcia na sesję', 4.3, [
  { key: 'sa', y: 3, value: perSession(GROUP_A), max: PS_MAX, build: 0, text: fmtFixed(perSession(GROUP_A), 1) },
  { key: 'sb', y: 1.6, value: perSession(GROUP_B), max: PS_MAX, build: 1, text: fmtFixed(perSession(GROUP_B), 1) },
], g);
const minuteBars = (g = 1) => barsPanel('minuta', 'przycięcia na minutę', -0.5, [
  { key: 'ra', y: -1.7, value: RATE_A, max: RATE_MAX, build: 0, text: fmtFixed(RATE_A, D_RATE) },
  { key: 'rb', y: -3.1, value: RATE_B, max: RATE_MAX, build: 1, text: fmtFixed(RATE_B, D_RATE) },
], g);
const tableCi = () => ciPanel([{ key: 'tablica', label: 'model Poissona', est: RATE_RATIO, lo: RATIO_LO, hi: RATIO_HI, color: 'orange', text: ciText(RATE_RATIO, RATIO_LO, RATIO_HI) }], { ...CI_NARROW, title: `iloraz temp (${LEVEL_PCT})` });

/** Wykres i panele dla stanu po danym kroku; g — postęp pojawiania się (krok 1), p — wyrastania promieni (krok 3). */
export function viewOf(s: State, env: Env, g = 1, p = 1): SceneSpec {
  const data = s.data;
  if (s.phase === 0 || !data) return mainScene({ lay: FULL, data: null, caption: 'Wykres czeka na sesje.' });
  const rays = { curves: rateCurves(RATE_A, RATE_B, D_RATE), p };
  if (s.phase === 1) return mainScene({ lay: FULL, data, grow: g, panel: sessionBars(g), caption: 'Słupki: przycięcia na sesję. Każda kulka to jedna sesja.' });
  if (s.phase === 2) return mainScene({ lay: FULL, data, panel: [...sessionBars(), ...minuteBars()], caption: 'Dołożone słupki: przycięcia na minutę.' });
  if (s.phase === 3) return mainScene({ lay: FULL, data, rays, panel: [...sessionBars(), ...minuteBars()], caption: 'Przerywane promienie: oczekiwane przycięcia = tempo × minuty.' });
  if (s.phase === 4) {
    const o = olsLines(data), on = Boolean(env.params.prosta);
    const lines: Curve[] = on ? [{ key: 'pa', f: (x) => o.at(0, x), label: '' }, { key: 'pb', f: (x) => o.at(1, x), label: '' }] : [];
    return mainScene({ lay: FULL, data, rays, lines, negBand: on, panel: [...sessionBars(), ...minuteBars()], caption: on ? 'Szare proste: zwykła regresja liniowa. Przerywane promienie: model Poissona.' : 'Przełącznik „prosta przez kulki” pokazuje zwykłą regresję liniową.' });
  }
  if (s.phase === 5 || s.phase === 7) return mainScene({ lay: FULL, data, rays, panel: tableCi(), caption: s.phase === 5 ? `Pasek: przedział ${LEVEL_PCT} dla ilorazu temp. Pionowa linia: bez zmian.` : `Na minutę gry build ${B} przycina rzadziej, choć na sesję częściej.` });
  // faza 6: te same sesje ze sprzętem w tempie
  const hw = Boolean(env.params.sprzet), fit = poissonFit(s.hw!, true, hw), ratio = fit.ratios[1];
  const b0 = fit.coefficients[0], b1 = fit.coefficients[1];
  return mainScene({
    lay: COMPACT, data: s.hw, rays: { curves: rateCurves(Math.exp(b0), Math.exp(b0 + b1), D_RATE_SIM), p: 1 },
    panel: ciPanel([{ key: 'model', label: hw ? 'ze sprzętem' : 'bez sprzętu', est: ratio.ratio, lo: ratio.lower, hi: ratio.upper, color: 'orange', text: ciText(ratio.ratio, ratio.lower, ratio.upper) }], { ...CI_NARROW, title: `iloraz temp (${LEVEL_PCT})` }),
    overlays: [familyTable()],
    caption: hw ? 'Promienie: tempo przy średnim sprzęcie. Pasek: iloraz temp buildu.' : 'Promienie: tempo wszystkich sesji razem, bez podziału na sprzęt.',
  });
}
const view = (s: State, env: Env): SceneSpec => viewOf(s, env);
/** Iloraz dwóch pokazanych (zaokrąglonych do 2 miejsc) odstępów — liczony z pokazanych liczb. */
const spreadRatio = (long: number, short: number): number => rd(rd(long, 2) / rd(short, 2), 2);

// ───────────── krok 2: predykcja ─────────────

export const PREDICT_RATE = 'p99-tempo';
const cmp = `${fmtFixed(SESSION_RATIO, 2)} / ${fmtFixed(MINUTES_RATIO, 2)} = ${fmtFixed(RATE_RATIO, D_RATIO)}`;
const predictRate: PredictTask = {
  kind: 'predykcja', id: PREDICT_RATE, title: 'przycięcia na minutę gry',
  prompt: `Na sesję build ${B} ma ${fmtFixed(perSession(GROUP_B), 1)} przycięcia, a build ${A} ${fmtFixed(perSession(GROUP_A), 1)}. Sesje buildu ${B} trwają jednak średnio ${fmtNum(meanMinutes(GROUP_B))} min zamiast ${fmtNum(meanMinutes(GROUP_A))} min. **Na minutę gry build ${B} ma przycięć:**`,
  input: { type: 'choice', options: [
    { id: 'wiecej', text: `więcej niż build ${A}` }, { id: 'mniej', text: `mniej niż build ${A}` },
    { id: 'tyle', text: 'tyle samo' }, { id: 'brak', text: 'nie da się powiedzieć z tych danych' },
  ] },
  hints: [
    'Porównaj, ile razy więcej jest przycięć na sesję i ile razy dłuższe są sesje.',
    `Przycięć na sesję jest ${krotnie(SESSION_RATIO, 2)} więcej, a sesje trwają ${krotnie(MINUTES_RATIO, 1)} dłużej.`,
    `Na minutę gry: ${cmp}, czyli mniej niż 1.`,
  ],
  explanation: `Na minutę gry wychodzi ${cmp}: przycięć na minutę jest mniej, bo sesje są dłuższe w większym stopniu, niż rośnie liczba przycięć na sesję.`,
  reveal: (answer) => {
    const a = String(answer);
    const comments: Record<string, string> = {
      wiecej: `Kusi, bo na sesję jest o ${fmtPct(SESSION_RATIO - 1)} więcej przycięć. Ale sesje buildu ${B} trwają ${krotnie(MINUTES_RATIO, 1)} dłużej, więc na minutę wychodzi mniej: ${cmp}.`,
      tyle: `Tyle samo wyszłoby, gdyby przycięć na sesję było ${krotnie(MINUTES_RATIO, 1)} więcej, czyli tyle razy, ile razy sesje są dłuższe. Jest ich tylko ${krotnie(SESSION_RATIO, 2)} więcej, więc na minutę wychodzi mniej: ${cmp}.`,
      brak: `Da się: iloraz na minutę to iloraz na sesję podzielony przez iloraz długości sesji, ${cmp}.`,
      mniej: `Dobrze: ${cmp}. Na sesję przycięć jest więcej tylko dlatego, że sesje są dłuższe.`,
    };
    return { truthText: `${fmtFixed(RATE_B, D_RATE)} wobec ${fmtFixed(RATE_A, D_RATE)} przycięcia na minutę`, verdict: a === 'mniej' ? 'trafione' : 'daleko', comment: comments[a] ?? comments.brak };
  },
  samples: { correct: 'mniej', wrong: 'wiecej' },
};

// ───────────── kroki ─────────────

const tA = 'build-a', tB = 'build-b';
const coefTerm = term('współczynnik buildu', COEF, D_COEF);
const steps: Array<Step<State>> = [
  { id: 'dane', title: `Raport mówi: +${fmtPct(SESSION_RATIO - 1)}`,
    what: `Dashboard podaje przycięcia na sesję: ${fmtFixed(perSession(GROUP_A), 1)} w buildzie ${A} i ${fmtFixed(perSession(GROUP_B), 1)} w buildzie ${B}, czyli ${fmtFixed(perSession(GROUP_B), 1)} / ${fmtFixed(perSession(GROUP_A), 1)} = ${fmtFixed(SESSION_RATIO, 2)}. W raporcie: „+${fmtPct(SESSION_RATIO - 1)}, build pogorszył płynność”. Pod słupkami wykres sesji (po ${fmtInt(GROUP_A.sessions)} z każdego buildu, wylosowanych z tymi samymi tempami i długościami sesji co w tablicy; ich liczby różnią się trochę od tablicy, bo to losowanie): kulka to jedna sesja.`,
    why: `Tak wygląda raport i łatwo z niego o wniosek. Wykres pokazuje jednak coś, czego słupki nie pokazują: kulki buildu ${B} leżą dalej w prawo, bo jego sesje są dłuższe (w tablicy średnio ${fmtNum(meanMinutes(GROUP_B))} min wobec ${fmtNum(meanMinutes(GROUP_A))} min).`,
    formulas: () => [
      { result: term(`przycięcia na sesję, build ${A}`, perSession(GROUP_A), 1, tA), expr: [term(`przycięcia, build ${A}`, GROUP_A.cuts, 0, tA), '/', term(`sesje, build ${A}`, GROUP_A.sessions, 0, tA)] },
      { result: term(`przycięcia na sesję, build ${B}`, perSession(GROUP_B), 1, tB), expr: [term(`przycięcia, build ${B}`, GROUP_B.cuts, 0, tB), '/', term(`sesje, build ${B}`, GROUP_B.sessions, 0, tB)] },
      { result: term('iloraz na sesję', SESSION_RATIO, 2), expr: [term(`na sesję, build ${B}`, perSession(GROUP_B), 1, tB), '/', term(`na sesję, build ${A}`, perSession(GROUP_A), 1, tA)] },
    ],
    apply: (s, env) => ({ ...s, phase: 1, data: drawSessions(envRng(env), BASE_OPTS) }),
    animate: { duration: 1.6, lead: 'Wpuszczamy sesje na wykres i dokładamy słupki z dashboardu.',
      frame: (prev, next, t, env) => (t <= 0 ? viewOf(prev, env) : t >= 1 ? viewOf(next, env) : viewOf(next, env, ease(t))) } },
  { id: 'naminute', title: 'Na minutę, nie na sesję', predict: predictRate,
    what: `Dzielimy przycięcia przez czas gry. [[tempo]] (rate) = przycięcia / [[czas obserwacji]] (exposure). Build ${A}: ${fmtInt(GROUP_A.cuts)} / ${fmtInt(GROUP_A.minutes)} = ${fmtFixed(RATE_A, D_RATE)} przycięcia na minutę, build ${B}: ${fmtInt(GROUP_B.cuts)} / ${fmtInt(GROUP_B.minutes)} = ${fmtFixed(RATE_B, D_RATE)}. Iloraz temp (incidence rate ratio) = tempo po / tempo przed = ${fmtFixed(RATE_B, D_RATE)} / ${fmtFixed(RATE_A, D_RATE)} = ${fmtFixed(RATE_RATIO, D_RATIO)}, czyli o ${fmtPct(1 - RATE_RATIO, 1)} mniej przycięć na minutę.`,
    why: `Liczba przycięć zależy od tego, jak długo patrzyliśmy: sesje buildu ${B} trwają średnio ${fmtNum(meanMinutes(GROUP_B))} min zamiast ${fmtNum(meanMinutes(GROUP_A))} min, więc mają więcej czasu na przycięcia. Tempo usuwa tę różnicę. W kroku ${stepNo('model')} zapiszemy je jako model.`,
    formulas: () => [
      { result: term(`tempo, build ${A}`, RATE_A, D_RATE, tA), expr: [term(`przycięcia, build ${A}`, GROUP_A.cuts, 0, tA), '/', term(`minuty, build ${A}`, GROUP_A.minutes, 0, tA)] },
      { result: term(`tempo, build ${B}`, RATE_B, D_RATE, tB), expr: [term(`przycięcia, build ${B}`, GROUP_B.cuts, 0, tB), '/', term(`minuty, build ${B}`, GROUP_B.minutes, 0, tB)] },
      { result: term('iloraz temp', RATE_RATIO, D_RATIO), expr: [term(`tempo, build ${B}`, RATE_B, D_RATE, tB), '/', term(`tempo, build ${A}`, RATE_A, D_RATE, tA)] },
    ],
    apply: (s) => ({ ...s, phase: 2 }) },
  { id: 'model', title: 'Model zliczeń',
    what: `Zapisujemy [[regresja Poissona|regresję Poissona]] (Poisson regression): oczekiwane przycięcia = minuty × e^([[przesunięcie]] + [[współczynnik|współczynnik buildu]] × build). Kolumna build ma 0 dla buildu ${A} i 1 dla buildu ${B}, a e ≈ ${fmtFixed(Math.E, 3)} odwraca logarytm ln. Z początku osi wyrastają dwa promienie, każdy o nachyleniu równym tempu: ${fmtFixed(RATE_A, D_RATE)} i ${fmtFixed(RATE_B, D_RATE)} przycięcia na minutę. Przesunięcie = ln ${fmtFixed(RATE_A, D_RATE)} = ${fmtFixed(INTERCEPT, D_COEF)}, współczynnik buildu = ln (${fmtFixed(RATE_B, D_RATE)} / ${fmtFixed(RATE_A, D_RATE)}) = ${fmtFixed(COEF, D_COEF)}.`,
    why: `Po obu stronach wzoru można wziąć logarytm: ln(oczekiwane przycięcia) = ln(minuty) + przesunięcie + współczynnik buildu × build. Składnik ln(minuty) to [[składnik czasu obserwacji]] (offset): wchodzi do modelu z mnożnikiem 1 na sztywno i model nie szuka jego współczynnika. Dzięki temu współczynnik buildu mówi o tempie, a e^współczynnik = ${fmtFixed(RATE_RATIO, D_RATIO)} to iloraz temp z poprzedniego kroku. Ta sama liczba, tylko w modelu, który przyjmie kolejne kolumny, na przykład sprzęt.`,
    formulas: () => [
      { result: term('przesunięcie', INTERCEPT, D_COEF), expr: ['ln', term(`tempo, build ${A}`, RATE_A, D_RATE, tA)] },
      { result: coefTerm, expr: ['ln (', term(`tempo, build ${B}`, RATE_B, D_RATE, tB), '/', term(`tempo, build ${A}`, RATE_A, D_RATE, tA), ')'] },
      { result: term('iloraz temp', RATE_RATIO, D_RATIO), expr: ['e^', coefTerm], note: `Współczynnik jest pokazany z ${D_COEF} miejscami po przecinku, żeby e^współczynnik zgadzał się z ilorazem.` },
    ],
    apply: (s) => ({ ...s, phase: 3 }),
    animate: { duration: 1.6, lead: 'Z początku osi wyrastają dwa promienie.',
      frame: (prev, next, t, env) => (t <= 0 ? viewOf(prev, env) : t >= 1 ? viewOf(next, env) : viewOf(next, env, 1, ease(t))) } },
  { id: 'prosta', title: 'Dlaczego nie zwykła prosta', controls: ['prosta'],
    what: (s) => {
      const o = olsLines(s.data!), a0 = o.at(0, 0), b0 = o.at(1, 0);
      const neg = a0 < 0 && b0 < 0 ? ', czyli w obu przypadkach liczbę ujemną, a sesja nie może mieć mniej niż zero przycięć'
        : a0 < 0 || b0 < 0 ? `, czyli dla buildu ${a0 < 0 ? A : B} liczbę ujemną, a sesja nie może mieć mniej niż zero przycięć`
          : ', czyli tu akurat wartości nieujemne, ale nic nie chroni prostej przed zejściem poniżej zera';
      return `Zwykła [[regresja liniowa]] z lekcji 9.1 (przycięcia od minut i buildu; przełącznik „prosta przez kulki”) daje dwie równoległe szare proste. Przy 0 minut przewiduje ${fmtFixed(a0, 2)} przycięcia dla buildu ${A} i ${fmtFixed(b0, 2)} dla buildu ${B}${neg}. Proste są równoległe: build dodaje stałą liczbę przycięć niezależnie od długości sesji. Typowy odstęp kulki od prostej (odchylenie standardowe liczone przez liczbę sesji) wynosi ${fmtFixed(o.sdShort, 2)} dla sesji do ${SHORT_MAX} minut i ${fmtFixed(o.sdLong, 2)} dla sesji od ${LONG_MIN} minut, czyli ${fmtFixed(spreadRatio(o.sdLong, o.sdShort), 2)} raza więcej.`;
    },
    why: 'Prosta nie zna zera i przesuwa efekt buildu o stałą liczbę przycięć, a rozrzut kulek rośnie z długością sesji, bo w [[rozkład poissona|rozkładzie Poissona]] [[wariancja]] równa się średniej. Model Poissona daje liczby całkowite od zera w górę, rozrzut rosnący ze średnią i wpływy, które mnożą tempo. Model wybieramy według rodzaju danych, nie z przyzwyczajenia.',
    formulas: (s) => {
      const o = olsLines(s.data!), a = rd(o.sdShort, 2), b = rd(o.sdLong, 2);
      return [{ result: term('ile razy szerzej rozrzucone są długie sesje', spreadRatio(o.sdLong, o.sdShort), 2), expr: [term(`odstęp kulki od prostej, sesje od ${LONG_MIN} min`, b, 2), '/', term(`odstęp kulki od prostej, sesje do ${SHORT_MAX} min`, a, 2)] }];
    },
    apply: (s) => ({ ...s, phase: 4 }) },
  { id: 'niepewnosc', title: 'Ile wiemy',
    what: `Niepewność współczynnika zależy od liczby przycięć, nie sesji. [[błąd standardowy|Błąd standardowy]] = √(1 / ${fmtInt(GROUP_A.cuts)} + 1 / ${fmtInt(GROUP_B.cuts)}) = √${fmtNum(SUM_INVERSE, 5)} = ${fmtFixed(SE, D_SE)}. [[przedział ufności|Przedział ${LEVEL_PCT}]] dla logarytmu: ${fmtFixed(COEF, D_COEF)} − ${fmtFixed(Z95, 2)} × ${fmtFixed(SE, D_SE)} = ${fmtFixed(COEF_LO, D_COEF)} i ${fmtFixed(COEF, D_COEF)} + ${fmtFixed(Z95, 2)} × ${fmtFixed(SE, D_SE)} = ${fmtFixed(COEF_HI, D_COEF)}. Po e^… iloraz temp leży między ${fmtFixed(RATIO_LO, D_RATIO)} a ${fmtFixed(RATIO_HI, D_RATIO)}, czyli build ${B} ma od ${fmtPct(1 - RATIO_HI)} do ${fmtPct(1 - RATIO_LO)} mniej przycięć na minutę.`,
    why: 'Iloraz 1 (zero zmian) leży poza przedziałem, więc różnica nie wygląda na przypadek, ale tylko wtedy, gdy przycięcia zachowują się jak w modelu Poissona: ten przedział zakłada, że wariancja równa się średniej, a przy [[nadmierna zmienność|nadmiernej zmienności]] jest za wąski (pułapka 1).',
    formulas: () => {
      const se = term('błąd standardowy', SE, D_SE), z = term(`mnożnik ${LEVEL_PCT}`, Z95, 2);
      return [
        { result: term('suma odwrotności przycięć', SUM_INVERSE, 5), expr: ['1', '/', term(`przycięcia, build ${A}`, GROUP_A.cuts, 0, tA), '+', '1', '/', term(`przycięcia, build ${B}`, GROUP_B.cuts, 0, tB)] },
        { result: se, expr: ['√', term('suma odwrotności przycięć', SUM_INVERSE, 5)] },
        { result: term('dolny kraniec logarytmu', COEF_LO, D_COEF), expr: [coefTerm, '−', z, '×', se] },
        { result: term('górny kraniec logarytmu', COEF_HI, D_COEF), expr: [coefTerm, '+', z, '×', se] },
        { result: term('iloraz temp, dolny kraniec', RATIO_LO, D_RATIO), expr: ['e^', term('dolny kraniec logarytmu', COEF_LO, D_COEF)] },
        { result: term('iloraz temp, górny kraniec', RATIO_HI, D_RATIO), expr: ['e^', term('górny kraniec logarytmu', COEF_HI, D_COEF)] },
      ];
    },
    apply: (s) => ({ ...s, phase: 5 }) },
  { id: 'rodzina', title: 'Jedna rodzina modeli', controls: ['sprzet'],
    what: (s) => {
      const no = poissonFit(s.hw!, true, false), yes = poissonFit(s.hw!, true, true);
      return `Tabela zestawia trzy modele o jednej konstrukcji: [[uogólniony model liniowy]] (generalized linear model, GLM). Część liniowa (przesunięcie + współczynniki × kolumny) liczy się zawsze tak samo, [[funkcja łącząca]] (link function) mówi, na jakiej skali ją przykładamy, a rozkład wyniku mówi, jak rozrzucone są wyniki wokół przewidywania. Dopasowanie zawsze przez największą [[wiarygodność]]. Wykres pokazuje te same sesje, ale z wpływem sprzętu na tempo: słaby × ${fmtNum(HW_FACTOR[0])}, średni × ${fmtNum(HW_FACTOR[1])}, mocny × ${fmtNum(HW_FACTOR[2])}. Przełącznik „dodaj sprzęt” dopisuje do modelu dwie kolumny 0/1 (sprzęt słaby i mocny; średni jest punktem odniesienia). W tym losowaniu iloraz temp buildu wynosi ${fmtFixed(no.ratios[1].ratio, D_RATIO)} bez sprzętu i ${fmtFixed(yes.ratios[1].ratio, D_RATIO)} ze sprzętem; [[wskaźnik rozproszenia]] z lekcji 3.5, tylko wokół przewidywań modelu: ${fmtFixed(no.dispersion, 2)} bez sprzętu i ${fmtFixed(yes.dispersion, 2)} ze sprzętem.`;
    },
    why: 'Jeden przepis zamiast trzech osobnych technik: wybierasz rodzaj wyniku, a funkcja łącząca i rozkład z niego wynikają. Sprzęt wchodzi jako kolejne kolumny, a współczynnik buildu nadal czyta się tak samo. Zanim przedział z modelu trafi do raportu, trzeba sprawdzić wskaźnik rozproszenia (pułapka 1).',
    formulas: (s, env) => {
      const hw = Boolean(env.params.sprzet), fit = poissonFit(s.hw!, true, hw), r = fit.ratios[1];
      const out: LiveFormula[] = [{
        result: term('iloraz temp buildu', r.ratio, D_RATIO), expr: ['e^', term('współczynnik buildu', fit.coefficients[1], D_COEF)],
        note: `${hw ? 'Model ze sprzętem' : 'Model bez sprzętu'}: przedział ${LEVEL_PCT} od ${fmtFixed(r.lower, D_RATIO)} do ${fmtFixed(r.upper, D_RATIO)}.`,
      }];
      if (hw) fit.ratios.slice(2).forEach((q, i) => out.push({ result: term(`iloraz temp: sprzęt ${i === 0 ? 'słaby' : 'mocny'} wobec średniego`, q.ratio, D_RATIO), expr: ['e^', term(`współczynnik: sprzęt ${i === 0 ? 'słaby' : 'mocny'}`, fit.coefficients[2 + i], D_COEF)] }));
      return out;
    },
    apply: (s, env) => ({ ...s, phase: 6, hw: drawSessions(envRng(env), { ...BASE_OPTS, hardware: true }) }) },
  { id: 'odpowiedz', title: 'Odpowiedź',
    what: `Build ${B} ma około ${fmtPct(1 - RATE_RATIO)} mniej przycięć na minutę gry niż build ${A}: iloraz temp ${fmtFixed(RATE_RATIO, D_RATIO)}, przedział od ${fmtFixed(RATIO_LO, D_RATIO)} do ${fmtFixed(RATIO_HI, D_RATIO)}. Na sesję przycięć jest o ${fmtPct(SESSION_RATIO - 1)} więcej tylko dlatego, że sesje są o ${fmtPct(MINUTES_RATIO - 1)} dłuższe: ${cmp}.`,
    why: 'Zanim przedział trafi do raportu, trzeba sprawdzić wskaźnik rozproszenia (pułapka 1): przedział z modelu Poissona jest uczciwy tylko wtedy, gdy zdarzenia zachowują się jak w Poissonie.',
    formulas: () => [{ result: term('iloraz temp', RATE_RATIO, D_RATIO), expr: [term('iloraz na sesję', SESSION_RATIO, 2), '/', term('iloraz długości sesji', MINUTES_RATIO, 2)] }],
    apply: (s) => ({ ...s, phase: 7 }) },
];

const params: ParamDef[] = [
  { id: 'prosta', label: 'prosta przez kulki', kind: 'toggle', default: true },
  { id: 'sprzet', label: 'dodaj sprzęt', kind: 'toggle', default: false },
];

const lesson: Lesson<State> = {
  id: '9.9', title: `Więcej przycięć na sesję — czy build ${B} przycina częściej?`, part: 9, level: 'pogłębienie', requires: ['9.1'], defaultSeed: DEFAULT_SEED_99,
  question: `Po wdrożeniu buildu ${B} dashboard pokazuje przycięcia na sesję: ${fmtFixed(perSession(GROUP_B), 1)} zamiast ${fmtFixed(perSession(GROUP_A), 1)} („+${fmtPct(SESSION_RATIO - 1)}, build pogorszył płynność”). Ale build ${B} dodał nową zawartość i sesje wydłużyły się średnio z ${fmtNum(meanMinutes(GROUP_A))} do ${fmtNum(meanMinutes(GROUP_B))} minut. Ile przycięć na minutę gry ma każdy build, o ile procent się to zmieniło, z jaką niepewnością i jak zapisać to jako model, do którego można dopisać sprzęt?`,
  params, setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

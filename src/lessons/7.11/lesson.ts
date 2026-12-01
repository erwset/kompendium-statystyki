/**
 * Lekcja 7.11 — Założenia i ich sprawdzanie. Każdy krok 1–5 liczy 100 eksperymentów w świecie bez efektu
 * (stały strumień na układ, wynik w stanie), krok 6 zestawia ranking, 7 mówi, jak sprawdzać, 8 odpowiada.
 */
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import { binomialCdf } from '../../stats/dist';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ALPHA, ANCHOR, BASE_N, CRIT, DEFAULT_SEED_X, EXPERIMENTS, ICC_SHOWN, KSZTALT, PROBKI, ROZRZUTY, SAMPLE_SD, SCN, SESSION_SD, STREAM, SZEREG,
  alarmVerdict, countAlarms, deff, firstWorld, pooledRateApprox, rateOf, runBatch, type Alarms, type Scenario, type TestKind,
} from './model';
import { sandbox } from './sandbox';
import { sceneOf, type Bar, type ViewSpec } from './scene';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export type RunId = 'wzorzec' | 'probki' | 'probkiSr' | 'szereg' | 'r80' | 'r80o' | 'r20' | 'r20o' | 'r50' | 'r50o' | 'ksztalt' | 'ksztaltLog' | 'moc' | 'mocLog';
export interface State {
  phase: number;
  runs: Readonly<Partial<Record<RunId, Alarms>>>;
}

export const STEP_ORDER = ['obietnica', 'probki', 'szereg', 'rozrzuty', 'ksztalt', 'ranking', 'jak-sprawdzac', 'odpowiedz'] as const;
const stepNo = (id: (typeof STEP_ORDER)[number]): number => STEP_ORDER.indexOf(id) + 1;
export const PARAM_SHORT = 'skrocenie';
const shortOn = (env: Env): boolean => env.params[PARAM_SHORT] === true;

const N100 = fmtInt(EXPERIMENTS);
const P5 = fmtPct(ALPHA);
const SHRINK = fmtPct(KSZTALT.shrink);
const alarmsOf = (k: number): string => `${fmtCount(k, 'alarm', 'alarmy', 'alarmów')} na ${N100}`;
const cnt = (s: State, id: RunId): number => countAlarms(s.runs[id] ?? []);

/** Liczby kroku 4 z pokazanych zaokrągleń. */
export const SD_BEFORE = Math.round(SESSION_SD * 10) / 10;
export const SD_AFTER = Math.round(ROZRZUTY.ratio * SESSION_SD * 10) / 10;
const SE_SEP = Math.round(Math.sqrt(SD_BEFORE ** 2 / ROZRZUTY.big + SD_AFTER ** 2 / ROZRZUTY.small) * 100) / 100;
const POOLED_SD = Math.round(Math.sqrt(((ROZRZUTY.big - 1) * SD_BEFORE ** 2 + (ROZRZUTY.small - 1) * SD_AFTER ** 2) / (ROZRZUTY.big + ROZRZUTY.small - 2)) * 10) / 10;
const ROOT_N = Math.sqrt(1 / ROZRZUTY.big + 1 / ROZRZUTY.small);
const SE_POOLED = POOLED_SD * ROOT_N;
const SAMPLES_GROUP = PROBKI.sessions * PROBKI.samples;
export const DEFF_SHOWN = Math.round(deff(PROBKI.samples) * 100) / 100;
export const EFF_N = SAMPLES_GROUP / DEFF_SHOWN;
const VAR_BETWEEN = SESSION_SD ** 2;
/** Zwykły zakres liczby alarmów na 100 przy spełnionych założeniach: od 2,5. do 97,5. percentyla rozkładu dwumianowego. */
const USUAL = (() => {
  let lo = 0;
  while (binomialCdf(lo, EXPERIMENTS, ALPHA) < 0.025) lo++;
  let hi = lo;
  while (binomialCdf(hi, EXPERIMENTS, ALPHA) < 0.975) hi++;
  const share = binomialCdf(hi, EXPERIMENTS, ALPHA) - (lo > 0 ? binomialCdf(lo - 1, EXPERIMENTS, ALPHA) : 0);
  return { lo, hi, share };
})();

function rateFormula(s: State, id: RunId, label = 'rzeczywisty odsetek fałszywych alarmów', what = 'eksperymenty bez efektu'): LiveFormula {
  const k = cnt(s, id);
  return {
    result: { label, value: k / EXPERIMENTS, text: fmtPct(k / EXPERIMENTS), tag: 'alarm' },
    expr: [{ label: 'alarmy', value: k, text: fmtInt(k), tag: 'alarm' }, '/', { label: what, value: EXPERIMENTS, text: N100 }],
  };
}

const setup = (): State => ({ phase: 0, runs: {} });
const batch = (env: Env, key: keyof typeof SCN, tests: TestKind[]): Alarms[] => runBatch(SCN[key], tests, env.rng(STREAM[key]));

const bar = (s: State, key: RunId, label: string, color: Bar['color']): Bar => ({ key, label, rate: s.runs[key] ? rateOf(s.runs[key]!) : null, color });
const NULL_TITLE = `${N100} eksperymentów bez efektu`;
const R80 = `${fmtInt(ROZRZUTY.big)}:${fmtInt(ROZRZUTY.small)}`;
const R20 = `${fmtInt(ROZRZUTY.small)}:${fmtInt(ROZRZUTY.big)}`;
const R50 = `${fmtInt(ROZRZUTY.equal)}:${fmtInt(ROZRZUTY.equal)}`;

function rankingBars(s: State): Bar[] {
  return [bar(s, 'wzorzec', 'wzorzec', 'blue'), bar(s, 'probki', 'próbki', 'accent'), bar(s, 'szereg', 'minuty', 'accent'), bar(s, 'r80', 'rozrzuty', 'accent'), bar(s, 'ksztalt', 'długi ogon', 'accent')];
}

const CHECK_TABLE = {
  kind: 'table' as const,
  id: 'jak-sprawdzac',
  title: 'Jak sprawdzać założenia',
  placement: 'full' as const,
  columns: ['założenie', 'jak sprawdzić', 'gdy złamane'],
  rows: [
    { header: 'niezależność', cells: [{ text: 'z projektu: co było jednostką przydziału, czy próbki dzielą sesję, czy minuty dzielą szereg; liczbowo: korelacja w grupach i efekt schematu' }, { text: 'test na jednostkach (średnie sesji), bootstrap grupowy', strong: true }] },
    { header: 'równość rozrzutów', cells: [{ text: 'porównaj odchylenia grup; patrz, czy liczebności są nierówne' }, { text: 'z góry błąd standardowy osobno dla grup', strong: true }] },
    { header: 'kształt', cells: [{ text: 'histogram i wykres kwantyl–kwantyl, nie test normalności' }, { text: 'zwykle nic przy podobnych grupach; dla mocy — logarytm', strong: true }] },
  ],
};

function viewSpec(s: State, env: Env, shown = EXPERIMENTS): ViewSpec {
  const strip = (sc: Scenario) => ({ s: sc, w: firstWorld(sc, env) });
  const grid = (id: RunId, title = NULL_TITLE) => ({ alarms: s.runs[id] ?? [], shown, title });
  const base = { barsTitle: 'rzeczywisty odsetek fałszywych alarmów', ranking: false };
  switch (s.phase) {
    case 0:
      return { ...base, strip: null, grid: { alarms: [], shown: 0, title: NULL_TITLE }, bars: [bar(s, 'wzorzec', `${fmtInt(BASE_N)} + ${fmtInt(BASE_N)} sesji`, 'accent')], caption: `Za chwilę: ${N100} eksperymentów w świecie, w którym build nic nie zmienia.` };
    case 1:
      return { ...base, strip: strip(SCN.wzorzec), grid: grid('wzorzec'), bars: [bar(s, 'wzorzec', `${fmtInt(BASE_N)} + ${fmtInt(BASE_N)} sesji`, 'accent')], caption: `Niebieskie: sesje przed, pomarańczowe: po. Fioletowe pole = alarm, który zawsze jest fałszywy. Przerywana kreska: obiecane ${P5}.` };
    case 2:
      return { ...base, strip: strip(SCN.probki), grid: grid('probki'), bars: [bar(s, 'probki', 'próbki', 'accent'), bar(s, 'probkiSr', 'średnie sesji', 'blueSoft')], caption: 'Każda kolumna to jedna sesja z jej próbkami. Siatka: test na próbkach jak na niezależnych.' };
    case 3:
      return { ...base, strip: strip(SCN.szereg), grid: grid('szereg'), bars: [bar(s, 'szereg', 'minuty', 'accent')], caption: 'Jeden szereg minut: przed i po kresce wdrożenia. Siatka: test na minutach jak na niezależnych.' };
    case 4:
      return {
        ...base, strip: strip(SCN.r80), grid: grid('r80'),
        bars: [bar(s, 'r80', R80, 'accent'), bar(s, 'r20', R20, 'accent'), bar(s, 'r50', R50, 'accent'), bar(s, 'r80o', R80, 'blueSoft'), bar(s, 'r20o', R20, 'blueSoft'), bar(s, 'r50o', R50, 'blueSoft')],
        caption: `Słupki podpisane „sesje przed:po”. Fioletowe: test ze wspólnym odchyleniem. Niebieskie: błąd standardowy osobno dla grup. Siatka: układ ${R80}.`,
      };
    case 5:
      return shortOn(env)
        ? { strip: strip(SCN.moc), grid: grid('moc', `${N100} światów ze skróceniem`), bars: [bar(s, 'moc', 'test średnich', 'orange'), bar(s, 'mocLog', 'na logarytmach', 'orangeSoft')], barsTitle: `moc: wykrycia na ${N100}`, ranking: false, caption: `Sesje „po” są naprawdę krótsze o ${SHRINK}. Fioletowe pole = trafny alarm.` }
        : { ...base, strip: strip(SCN.ksztalt), grid: grid('ksztalt'), bars: [bar(s, 'ksztalt', 'test średnich', 'accent'), bar(s, 'ksztaltLog', 'na logarytmach', 'blueSoft')], caption: 'Długości sesji: większość krótka, pojedyncze bardzo długie. Siatka: test średnich.' };
    default:
      return {
        strip: null, grid: null, bars: rankingBars(s), barsTitle: 'rzeczywisty odsetek fałszywych alarmów: ranking', ranking: true,
        caption: `Wyniki kroków ${stepNo('obietnica')}–${stepNo('ksztalt')} w tym losowaniu. Przerywana kreska: obiecane ${P5}.`,
        overlays: s.phase === 7 ? [CHECK_TABLE] : undefined,
      };
  }
}

const view = (s: State, env: Env): SceneSpec => sceneOf(viewSpec(s, env));

function fillAnimation(lead: string): Step<State>['animate'] {
  return {
    duration: 2.5,
    lead,
    frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneOf(viewSpec(next, env, Math.floor(t * EXPERIMENTS)))),
  };
}

export const PREDICT_SAMPLES = '7.11-p-probki';
const NAIVE = 10;
const HIT = 8;
const SAMPLE_TRUTH = (() => {
  const env = makeEnv(DEFAULT_SEED_X, {});
  return countAlarms(batch(env, 'probki', ['wspolny'])[0]);
})();
const predictSamples: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SAMPLES,
  title: 'ile alarmów na próbkach',
  prompt: `${fmtInt(PROBKI.sessions)} sesji na grupę, po ${fmtInt(PROBKI.samples)} próbek czasu klatki. Test traktuje ${fmtInt(SAMPLES_GROUP)} + ${fmtInt(SAMPLES_GROUP)} próbek jak niezależne sesje. Efektu nie ma. **Ile alarmów padnie na ${N100} eksperymentów?**`,
  input: { type: 'slider', min: 0, max: 100, step: 1, format: (v) => `${fmtInt(v)} na ${N100}` },
  hints: [
    'Zastanów się, czy próbki jednej sesji są do siebie podobne.',
    `Test widzi ${krotnie(PROBKI.samples, 0)} więcej wartości niż sesji, więc uważa różnicę średnich za znacznie pewniejszą, niż jest.`,
    `Próbki tej samej sesji są skorelowane (ok. ${fmtNum(ICC_SHOWN)}), efekt schematu to ok. ${fmtNum(DEFF_SHOWN)}: test zaniża błąd standardowy ok. ${krotnie(Math.sqrt(DEFF_SHOWN))}. Alarmów jest kilka razy więcej niż obiecane ${fmtInt(ALPHA * EXPERIMENTS)}.`,
  ],
  explanation: `Próbki z jednej sesji niosą w dużej części tę samą informację. Test myśli, że ma ${fmtInt(SAMPLES_GROUP)} obserwacji w grupie, a ma ich ok. ${fmtNum(EFF_N, 1)}. W symulacji offline alarm pada w ok. ${fmtPct(ANCHOR.probki)} eksperymentów.`,
  reveal: (answer, state) => {
    const k = cnt(state as State, 'probki');
    const verdict = alarmVerdict(Number(answer), k, NAIVE, HIT);
    const comment = Number(answer) <= NAIVE
      ? `To intuicja „obietnica ${P5} trzyma”. Test liczy próbki, a niezależnych jest tyle, ile sesji z poprawką na podobieństwo próbek, więc alarmów jest wielokrotnie więcej.`
      : verdict === 'trafione'
        ? 'Dobrze: zależność próbek w sesji mnoży fałszywe alarmy.'
        : `Kierunek dobry, skala inna: w symulacji offline wychodzi ok. ${fmtPct(ANCHOR.probki)}, a pojedyncze ${N100} eksperymentów waha się wokół tej liczby.`;
    return { truthText: alarmsOf(k), verdict, comment };
  },
  samples: { correct: SAMPLE_TRUTH, wrong: 5 },
};

const steps: Array<Step<State>> = [
  {
    id: 'obietnica',
    title: 'Obietnica i sprawdzian',
    what: (s) =>
      `Losujemy ${N100} eksperymentów bez efektu: w każdym ${fmtInt(BASE_N)} + ${fmtInt(BASE_N)} sesji z Areny, a build nic nie zmienia. W każdym liczymy test z dzwonu z lekcji 7.3: [[miara testowa]] = różnica średnich / błąd standardowy różnicy, alarm, gdy wychodzi poza ±${fmtFixed(CRIT, 2)}. To skrót tasowania z lekcji 7.1, który daje te same odsetki. Każdy alarm (fioletowe pole) jest fałszywy.\n\nW tym losowaniu: ${alarmsOf(cnt(s, 'wzorzec'))}. Tak liczony odsetek to [[rzeczywisty odsetek fałszywych alarmów]] (actual type I error rate): ${fmtInt(cnt(s, 'wzorzec'))} / ${N100} = ${fmtPct(cnt(s, 'wzorzec') / EXPERIMENTS)}.`,
    why: `Test obiecuje ${P5} ([[poziom istotności]]), ale tylko przy spełnionych warunkach. Każdy taki warunek to [[założenie testu]] (test assumption). Każde założenie sprawdzimy tym samym miernikiem: świat bez efektu, ${N100} eksperymentów, liczymy alarmy. Przy spełnionych założeniach wynik zwykle (w ok. ${fmtPct(USUAL.share)} powtórzeń) leży między ${fmtInt(USUAL.lo)} a ${fmtInt(USUAL.hi)} na ${N100}.`,
    formulas: (s) => [rateFormula(s, 'wzorzec')],
    apply: (s, env) => ({ phase: 1, runs: { ...s.runs, wzorzec: batch(env, 'wzorzec', ['wspolny'])[0] } }),
    animate: fillAnimation(`Liczymy ${N100} eksperymentów na sesjach z Areny.`),
  },
  {
    id: 'probki',
    title: 'Niezależność: próbki zamiast sesji',
    predict: predictSamples,
    what: (s) =>
      `Teraz grupa to ${fmtInt(PROBKI.sessions)} sesji po ${fmtInt(PROBKI.samples)} próbek czasu klatki (szum próbki ${fmtInt(SAMPLE_SD)} ms wokół poziomu sesji). Test liczy ${fmtInt(SAMPLES_GROUP)} + ${fmtInt(SAMPLES_GROUP)} próbek, jakby każda była osobną sesją. W tym losowaniu: ${alarmsOf(cnt(s, 'probki'))}. Ten sam test na średnich sesji (${fmtInt(PROBKI.sessions)} + ${fmtInt(PROBKI.sessions)} wartości): ${alarmsOf(cnt(s, 'probkiSr'))}.\n\nDlaczego tak dużo: [[korelacja wewnątrzgrupowa|korelacja próbek w sesji]] = rozrzut między sesjami² / (rozrzut między sesjami² + szum próbki²) = ${fmtFixed(VAR_BETWEEN, 2)} / (${fmtFixed(VAR_BETWEEN, 2)} + ${fmtInt(SAMPLE_SD ** 2)}) ≈ ${fmtNum(ICC_SHOWN)}. [[efekt schematu|Efekt schematu]] = 1 + (${fmtInt(PROBKI.samples)} − 1) × ${fmtNum(ICC_SHOWN)} = 1 + ${fmtInt(PROBKI.samples - 1)} × ${fmtNum(ICC_SHOWN)} = ${fmtNum(DEFF_SHOWN)}.`,
    why: `To najczęstsze naruszenie w telemetrii i najgroźniejsze (lekcja 5.8, pułapka 4 w lekcji 7.1). Próbki jednej sesji są do siebie podobne, więc niosą mniej informacji, niż wynika z ich liczby. Test myśli, że ma ${fmtInt(SAMPLES_GROUP)} obserwacji w grupie, a [[efektywna liczebność]] to ok. ${fmtInt(SAMPLES_GROUP)} / ${fmtNum(DEFF_SHOWN)} = ${fmtNum(EFF_N, 1)}. Zaniża więc błąd standardowy i alarmuje za często. Lekarstwo: test na jednostkach, czyli na średnich sesji.`,
    formulas: (s) => [
      { result: { label: 'efekt schematu', value: DEFF_SHOWN, text: fmtNum(DEFF_SHOWN) }, expr: ['1', '+', { label: '(próbki w sesji − 1)', value: PROBKI.samples - 1, text: fmtInt(PROBKI.samples - 1) }, '×', { label: 'korelacja w sesji', value: ICC_SHOWN, text: fmtNum(ICC_SHOWN) }] },
      { result: { label: 'efektywna liczebność', value: EFF_N, text: fmtNum(EFF_N, 1) }, expr: [{ label: 'próbki w grupie', value: SAMPLES_GROUP, text: fmtInt(SAMPLES_GROUP) }, '/', { label: 'efekt schematu', value: DEFF_SHOWN, text: fmtNum(DEFF_SHOWN) }] },
      rateFormula(s, 'probki'),
    ],
    apply: (s, env) => {
      const [a, b] = batch(env, 'probki', ['wspolny', 'srednie']);
      return { phase: 2, runs: { ...s.runs, probki: a, probkiSr: b } };
    },
    animate: fillAnimation(`Liczymy ${N100} eksperymentów, test na próbkach.`),
  },
  {
    id: 'szereg',
    title: 'Niezależność: minuty w szeregu',
    what: (s) =>
      `Bierzemy jeden szereg minutowy z pamięcią: odchylenie każdej minuty od poziomu to ${fmtNum(SZEREG.phi)} × odchylenie poprzedniej minuty plus świeży szum. ${fmtInt(SZEREG.minutes)} minut przed wdrożeniem i ${fmtInt(SZEREG.minutes)} po; wdrożenie nic nie zmienia. Test traktuje ${fmtInt(SZEREG.minutes)} + ${fmtInt(SZEREG.minutes)} minut jak niezależne obserwacje. W tym losowaniu: ${alarmsOf(cnt(s, 'szereg'))}.`,
    why: `Sąsiednie chwile też nie są niezależne: gdy jedna minuta jest wolna, następna zwykle też. Godzina przed i godzina po różnią się więc przypadkiem znacznie bardziej, niż zakłada test. Porównanie „godzina przed kontra godzina po” na minutach to fałszywa liczebność w czasie (lekcje 10.2 i 11.7).`,
    formulas: (s) => [rateFormula(s, 'szereg')],
    apply: (s, env) => ({ phase: 3, runs: { ...s.runs, szereg: batch(env, 'szereg', ['wspolny'])[0] } }),
    animate: fillAnimation(`Liczymy ${N100} eksperymentów na minutach jednego szeregu.`),
  },
  {
    id: 'rozrzuty',
    title: 'Rozrzuty i nierówne grupy',
    what: (s) =>
      `Przed: ${fmtInt(ROZRZUTY.big)} sesji z odchyleniem ${fmtNum(SD_BEFORE, 1)} ms. Po: ${fmtInt(ROZRZUTY.small)} sesji wczesnego wdrożenia z odchyleniem ${fmtInt(ROZRZUTY.ratio)} razy większym (${fmtNum(SD_AFTER, 1)} ms, przycięcia na nowym buildzie). Średnia ta sama, efektu brak. To model uproszczony: odchylenia sesji od średniej rozciągamy ${fmtInt(ROZRZUTY.ratio)} razy, więc pojedyncza sesja może wypaść nawet poniżej zera; liczy się tu tylko rozrzut.\n\nTest ze wspólnym odchyleniem (to robi tasowanie z lekcji 7.1): ${alarmsOf(cnt(s, 'r80'))}. Odwrócone liczebności (${fmtInt(ROZRZUTY.small)} przed, ${fmtInt(ROZRZUTY.big)} po): ${alarmsOf(cnt(s, 'r20'))}. Równe grupy ${fmtInt(ROZRZUTY.equal)} + ${fmtInt(ROZRZUTY.equal)}: ${alarmsOf(cnt(s, 'r50'))}. Test liczący błąd standardowy osobno dla grup daje w tych trzech układach ${fmtInt(cnt(s, 'r80o'))}, ${fmtInt(cnt(s, 'r20o'))} i ${fmtInt(cnt(s, 'r50o'))} na ${N100}.`,
    why: `Tasowanie zakłada, że grupy różnią się co najwyżej średnią ([[wymienialność]]). Tu chodzi o [[równość rozrzutów]] (homogeneity of variance). Wspólne odchylenie wychodzi głównie z dużej grupy. Gdy duża grupa ma mały rozrzut, test zaniża błąd (${fmtNum(SE_POOLED, 2)} zamiast ${fmtNum(SE_SEP, 2)} ms) i alarmuje za często; dzwon podpowiada ok. ${fmtPct(pooledRateApprox(ROZRZUTY.big, ROZRZUTY.small, ROZRZUTY.ratio))}. Gdy mała grupa ma mały rozrzut, test zawyża błąd i prawie nie alarmuje, także przy prawdziwym efekcie. Przy równych grupach błąd wspólny i osobny są równe. Lekarstwo: [[błąd standardowy różnicy]] liczony osobno dla grup.`,
    formulas: () => [
      {
        result: { label: 'błąd standardowy różnicy, osobno', value: SE_SEP, text: fmtFixed(SE_SEP, 2) },
        expr: ['√(', { label: 'odchylenie przed²', value: SD_BEFORE ** 2, text: `${fmtNum(SD_BEFORE, 1)}²` }, '/', { label: 'sesje przed', value: ROZRZUTY.big, text: fmtInt(ROZRZUTY.big) }, '+', { label: 'odchylenie po²', value: SD_AFTER ** 2, text: `${fmtNum(SD_AFTER, 1)}²` }, '/', { label: 'sesje po', value: ROZRZUTY.small, text: fmtInt(ROZRZUTY.small) }, ')'],
        note: 'Tyle naprawdę skacze różnica średnich między eksperymentami.',
      },
      {
        result: { label: 'błąd standardowy różnicy, wspólne odchylenie', value: SE_POOLED, text: fmtFixed(SE_POOLED, 2) },
        expr: [{ label: 'wspólne odchylenie', value: POOLED_SD, text: fmtNum(POOLED_SD, 1) }, '×', { label: `√(1/${ROZRZUTY.big} + 1/${ROZRZUTY.small})`, value: ROOT_N, text: fmtNum(ROOT_N, 2) }],
        note: 'Tyle zakłada test ze wspólnym odchyleniem: za mało, więc alarmuje za często.',
      },
    ],
    apply: (s, env) => {
      const [r80, r80o] = batch(env, 'r80', ['wspolny', 'osobny']);
      const [r20, r20o] = batch(env, 'r20', ['wspolny', 'osobny']);
      const [r50, r50o] = batch(env, 'r50', ['wspolny', 'osobny']);
      return { phase: 4, runs: { ...s.runs, r80, r80o, r20, r20o, r50, r50o } };
    },
    animate: fillAnimation(`Liczymy ${N100} eksperymentów w trzech układach liczebności.`),
  },
  {
    id: 'ksztalt',
    title: 'Kształt: długi ogon',
    controls: [PARAM_SHORT],
    what: (s, env) =>
      shortOn(env)
        ? `Teraz sesje „po” są naprawdę krótsze o ${SHRINK}, po ${fmtInt(KSZTALT.powerN)} sesji w grupie. Test średnich wykrywa skrócenie w ${fmtInt(cnt(s, 'moc'))} eksperymentach na ${N100}, ten sam test na logarytmach długości w ${fmtInt(cnt(s, 'mocLog'))}. To [[moc testu]] w tym losowaniu.`
        : `Długość sesji ma [[długi ogon]]: połowa sesji trwa krócej niż ${fmtInt(KSZTALT.median)} min, a pojedyncze ponad godzinę. Porównujemy ${fmtInt(KSZTALT.n)} + ${fmtInt(KSZTALT.n)} sesji bez efektu. Test średnich: ${alarmsOf(cnt(s, 'ksztalt'))}. Ten sam test na logarytmach długości: ${alarmsOf(cnt(s, 'ksztaltLog'))}. Przełącz „prawdziwe skrócenie sesji o ${SHRINK}”, żeby zobaczyć, ile kosztuje długi ogon.`,
    why: `Przy porównaniu dwóch grup o podobnym kształcie długi ogon rzadko psuje fałszywe alarmy: średnie grup mają kształt bliski dzwonu ([[centralne twierdzenie graniczne]], lekcja 6.3). Psuje za to moc: pojedyncze bardzo długie sesje zagłuszają sygnał. W symulacji offline przy skróceniu o ${SHRINK} test średnich wykrywa je w ok. ${fmtPct(ANCHOR.mocSrednie)} eksperymentów, a test na logarytmach w ok. ${fmtPct(ANCHOR.mocLogi)}.`,
    formulas: (s, env) => (shortOn(env) ? [rateFormula(s, 'moc', 'moc testu średnich', 'eksperymenty ze skróceniem')] : [rateFormula(s, 'ksztalt')]),
    apply: (s, env) => {
      const [ksztalt, ksztaltLog] = batch(env, 'ksztalt', ['wspolny', 'logi']);
      const [moc, mocLog] = batch(env, 'moc', ['wspolny', 'logi']);
      return { phase: 5, runs: { ...s.runs, ksztalt, ksztaltLog, moc, mocLog } };
    },
    animate: fillAnimation(`Liczymy ${N100} eksperymentów na długościach sesji.`),
  },
  {
    id: 'ranking',
    title: 'Ranking',
    what: (s) =>
      `Zestawiamy wyniki kroków ${stepNo('obietnica')}–${stepNo('ksztalt')} w tym losowaniu (alarmy na ${N100}): wzorzec ${fmtInt(cnt(s, 'wzorzec'))}, próbki ${fmtInt(cnt(s, 'probki'))}, minuty ${fmtInt(cnt(s, 'szereg'))}, rozrzuty przy ${fmtInt(ROZRZUTY.big)} + ${fmtInt(ROZRZUTY.small)} sesji ${fmtInt(cnt(s, 'r80'))}, długi ogon ${fmtInt(cnt(s, 'ksztalt'))}. Jak mało test traci, gdy założenie jest trochę złamane, to [[odporność testu]] (robustness).`,
    why: `Test jest odporny na długi ogon, wrażliwy na różne rozrzuty przy nierównych grupach i bezbronny wobec zależności. To odpowiada na pytanie lekcji i ustala kolejność sprawdzania: najpierw niezależność, potem rozrzuty, na końcu kształt.`,
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'jak-sprawdzac',
    title: 'Jak sprawdzać',
    what: `Niezależność sprawdzamy **z projektu**, nie z danych: co było jednostką przydziału ([[jednostka analizy]], lekcje 0.3 i 5.6), czy próbki dzielą sesję, czy minuty dzielą szereg. Liczbowo: korelacja w grupach i efekt schematu (lekcja 5.8), pamięć szeregu (lekcja 10.2). Rozrzuty: porównaj odchylenia grup; przy nierównych liczebnościach z góry licz błąd standardowy osobno dla grup (8.B3). Kształt: histogram i [[wykres kwantyl–kwantyl]] (lekcja 1.8). Przy dużych próbach test normalności odrzuca prawie zawsze (8.E4), a liczy się, *jak bardzo* dane odbiegają.`,
    why: 'Sprawdzanie zaczyna się od pytania „co jest jednym wierszem”, nie od testu normalności. Złe jednostki psują wynik najbardziej, a żaden test kształtu ich nie wykryje.',
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: `Najgroźniejsze w telemetrii jest złamanie niezależności (próbki, minuty, sesje jednego gracza): obietnica ${P5} zamienia się w ${fmtNum(ANCHOR.p40x5 * 100)}–${fmtNum(ANCHOR.p8x50 * 100)}% (symulacja offline). Drugie: różne rozrzuty przy nierównych grupach, ok. ${fmtPct(ANCHOR.r80)} albo prawie ślepy test; lekarstwo to błąd standardowy liczony osobno dla grup. Długi ogon zwykle nie psuje fałszywych alarmów, ale kosztuje moc.`,
    why: `Stąd kolejność pracy: najpierw ustal jednostkę i niezależność, potem porównaj rozrzuty i liczebności, na końcu obejrzyj kształt na wykresie.`,
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '7.11',
  title: 'Kiedy test przestaje dotrzymywać obietnicy 5%?',
  part: 7,
  level: 'rdzeń',
  requires: ['7.1'],
  defaultSeed: DEFAULT_SEED_X,
  question: `Test z lekcji 7.1 obiecuje: gdy build nic nie zmienia, alarm padnie w ${P5} porównań. Ta obietnica stoi na założeniach. W telemetrii Stacji łamiemy je codziennie: liczymy próbki czasu klatki zamiast sesji, porównujemy minuty z jednego szeregu, zestawiamy ${fmtInt(ROZRZUTY.big)} sesji „przed” z ${fmtInt(ROZRZUTY.small)} sesjami wczesnego wdrożenia o ${fmtInt(ROZRZUTY.ratio)} razy większym rozrzucie, a długości sesji mają długi ogon. Które z tych naruszeń naprawdę psuje obietnicę i jak bardzo?`,
  params: [{ id: PARAM_SHORT, label: `prawdziwe skrócenie sesji o ${SHRINK}`, kind: 'toggle', default: false }],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};
export default lesson;

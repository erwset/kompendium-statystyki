/**
 * Lekcja 13.S5 — studium: zmiana kroku zapisu pozycji (0,5 s → 2 s) razem z prawdziwą zmianą zachowania
 * (mniej postojów). Siedem etapów: panel → metryki placebo → ile zjada krok → wspólny krok → mnożnik → karuzela → odpowiedź.
 */
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  CAROUSEL, DEFAULT_SEED_S5, DIGITS, DURATION, MIN_VISIT, N_SESS, PAUSE_B, STEPS, STEP_A, STEP_B, STOP_THR,
  apparent, at, drawData, factsOf, fragmentOf, maxFaithfulStep, nearestMultiple, rd, rel, sampleRate, seedB, stepNo, type Data, type Facts,
} from './model';
import {
  BOX_MAIN, answerTable, carouselActors, carouselTable, fragTitle, mTxt, mainTable, pctAbs, pctTxt, rTxt, ratioTable, sTxt, sceneOf, sec, speedOf, trackActors, vTxt, visTxt,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; d: Data }
const factsCache = new WeakMap<Data, Facts>();
export const F = (d: Data): Facts => {
  let f = factsCache.get(d);
  if (!f) factsCache.set(d, (f = factsOf(d)));
  return f;
};

export const KROK = 'krok';
const KROKI = STEPS.filter((s) => s > STEP_B);
const params: ParamDef[] = [
  { id: KROK, label: 'Krok zapisu (pomarańczowy)', kind: 'slider', default: STEP_A, values: [...KROKI], format: (v) => sec(v), help: `Co ile sekund zostawiamy zapis z sesji buildu 1.7 (etap ${stepNo('zjada')}).` },
];
const krokOf = (env: Env): number => {
  const v = Number(env.params[KROK] ?? STEP_A);
  return (KROKI as number[]).includes(v) ? v : STEP_A;
};

const setup = (env: Env): State => ({ phase: 0, d: drawData(env) });
const CAPTIONS = [
  `Fragment jednej sesji buildu 1.7 z góry: cienka linia to prawdziwa droga, niebieskie kropki — zapis co ${sec(STEP_B)}.`,
  `Panel: build 1.7 zapisywany co ${sec(STEP_B)}, build 1.8 co ${sec(STEP_A)}. Na trasie: ten sam fragment przy obu krokach.`,
  'Metryki, które nie zależą od kroku zapisu, stoją w miejscu.',
  'Te same sesje buildu 1.7 przy rzadszym zapisie: droga i postój maleją, choć gracze są ci sami.',
  `Oba buildy przy tym samym kroku ${sec(STEP_A)}: porównanie mierzy graczy, nie zapis.`,
  'Iloraz drogi różni się między sesjami i między buildami — jeden mnożnik nie pasuje do wszystkich.',
  `Kąt karuzeli w czasie: zapis co ${sec(STEP_A)} łączy punkty w powolny obrót w lewo.`,
  'Odpowiedź: co zmienił zapis, a co gracze.',
];
function view(s: State, env: Env): SceneSpec {
  const p = s.phase, f = F(s.d), frag = fragmentOf(seedB(env.seed, 1), PAUSE_B);
  if (p === 6) return sceneOf(carouselActors(CAROUSEL, [{ step: STEP_B, color: 'blue' }, { step: STEP_A, color: 'orange' }], -0.3, 7.2, 9.4), carouselTable(CAROUSEL, [STEP_B, STEP_A]), CAPTIONS[p]);
  const orange = p === 0 ? null : p === 3 ? krokOf(env) : STEP_A;
  const actors = trackActors({ frag, blue: STEP_B, orange, thr: STOP_THR, showLen: p >= 3, title: fragTitle('1.7', frag) }, BOX_MAIN);
  const table = p === 0 ? null : p <= 4 ? mainTable(p, s.d, krokOf(env)) : p === 5 ? ratioTable(f) : answerTable(s.d, f);
  return sceneOf(actors, table, CAPTIONS[p]);
}

// ───────────── wzory ─────────────
const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });
const Lm = (label: string, x: number, tag: string) => term(label, rd(x, DIGITS.L), mTxt(x), tag);
const Sm = (label: string, x: number, tag: string) => term(label, rd(x, DIGITS.S), sTxt(x), tag);
function ratioFormula(label: string, num: ReturnType<typeof term>, den: ReturnType<typeof term>, tag: string): LiveFormula {
  const r = rd(num.value / den.value, DIGITS.R);
  return { result: term(`${label} (iloraz)`, r, rTxt(r), tag), expr: [num, '/', den], note: `Iloraz − 1 = ${rTxt(r)} − 1, czyli zmiana ${pctTxt(r - 1)}.` };
}
const panelL = (d: Data) => ratioFormula('zmiana drogi: panel', Lm(`droga buildu 1.8 co ${sec(STEP_A)}`, d.a.L[at(STEP_A)], 'rzadki'), Lm(`droga buildu 1.7 co ${sec(STEP_B)}`, d.b.L[at(STEP_B)], 'gesty'), 'panel');
const panelS = (d: Data) => ratioFormula('zmiana postoju: panel', Sm(`postój buildu 1.8 co ${sec(STEP_A)}`, d.a.S[at(STEP_A)], 'rzadki'), Sm(`postój buildu 1.7 co ${sec(STEP_B)}`, d.b.S[at(STEP_B)], 'gesty'), 'panel');
const lossL = (d: Data, k: number) => ratioFormula(`ile zjada zapis co ${sec(k)}: droga`, Lm(`droga buildu 1.7 co ${sec(k)}`, d.b.L[at(k)], 'przeprobkowane'), Lm(`droga buildu 1.7 co ${sec(STEP_B)}`, d.b.L[at(STEP_B)], 'gesty'), 'przeprobkowane');
const lossS = (d: Data, k: number) => ratioFormula(`ile zjada zapis co ${sec(k)}: postój`, Sm(`postój buildu 1.7 co ${sec(k)}`, d.b.S[at(k)], 'przeprobkowane'), Sm(`postój buildu 1.7 co ${sec(STEP_B)}`, d.b.S[at(STEP_B)], 'gesty'), 'przeprobkowane');
const commonL = (d: Data) => ratioFormula('zmiana drogi: wspólny krok', Lm(`droga buildu 1.8 co ${sec(STEP_A)}`, d.a.L[at(STEP_A)], 'rzadki'), Lm(`droga buildu 1.7 co ${sec(STEP_A)}`, d.b.L[at(STEP_A)], 'przeprobkowane'), 'wspolny');
const commonS = (d: Data) => ratioFormula('zmiana postoju: wspólny krok', Sm(`postój buildu 1.8 co ${sec(STEP_A)}`, d.a.S[at(STEP_A)], 'rzadki'), Sm(`postój buildu 1.7 co ${sec(STEP_A)}`, d.b.S[at(STEP_A)], 'przeprobkowane'), 'wspolny');
const ROOT = Math.sqrt(2 / N_SESS);
function seFormulas(f: Facts): LiveFormula[] {
  const sdP = rd(f.sdPooled, 1), se = rd(f.se, DIGITS.se);
  return [
    { result: term('błąd standardowy różnicy', se, `${fmtFixed(se, DIGITS.se)} m`), expr: [term('odchylenie standardowe drogi między sesjami (przez liczbę sesji − 1)', sdP, fmtFixed(sdP, 1)), '× √(2 /', term('liczba sesji w buildzie', N_SESS, fmtInt(N_SESS)), ')'], note: `√(2 / ${fmtInt(N_SESS)}) = ${fmtNum(ROOT, 4)}, więc ${fmtFixed(sdP, 1)} × ${fmtNum(ROOT, 4)} = ${fmtFixed(se, DIGITS.se)} m.` },
    { result: term('różnica w błędach standardowych', f.z, fmtFixed(f.z, DIGITS.z), 'wspolny'), expr: [term('różnica dróg [m]', f.diff, fmtFixed(f.diff, DIGITS.L)), '/', term('błąd standardowy', se, fmtFixed(se, DIGITS.se))] },
  ];
}

// ───────────── predykcje ─────────────
export const PREDICT_PLACEBO = 's5-p-placebo', PREDICT_LOSS = 's5-p-zjada';
const predictPlacebo: PredictTask = {
  kind: 'predykcja', id: PREDICT_PLACEBO, title: 'czym sprawdzić porównywalność', revealAt: 'placebo',
  prompt: 'Między buildami zmienił się krok zapisu pozycji. **Która metryka powinna być niezależna od kroku zapisu i może rozstrzygnąć, czy dane są porównywalne?**',
  input: { type: 'choice', options: [{ id: 'sesje', text: 'liczba sesji i ich długość' }, { id: 'droga', text: 'droga w sesji' }, { id: 'postoj', text: 'czas postoju' }] },
  hints: ['Szukaj miary, której nie liczymy z pozycji.', 'Droga i postój powstają z odcinków między kolejnymi zapisami pozycji.', 'Liczba sesji i ich długość biorą się z początku i końca sesji, nie z zapisu pozycji.'],
  explanation: 'Liczba i długość sesji nie zależą od tego, jak często zapisujemy pozycję. Jeśli one się nie zmieniły, dane z obu buildów obejmują te same sesje.',
  reveal: (answer) => answer === 'sesje'
    ? { truthText: 'liczba sesji i ich długość', verdict: 'trafione', comment: 'Tak. Te metryki nie widzą kroku zapisu, więc ich spokój mówi, że porównujemy podobne sesje.' }
    : { truthText: 'liczba sesji i ich długość', verdict: 'daleko', comment: answer === 'droga'
      ? 'Droga to suma odcinków między zapisami, więc właśnie ją zmiana kroku przesuwa najbardziej. Nie może być sprawdzianem pomiaru.'
      : 'Czas postoju liczymy z prędkości na odcinkach między zapisami. Rzadszy zapis zlewa krótkie postoje z marszem, więc ta metryka zależy od kroku.' },
  samples: { correct: 'sesje', wrong: 'droga' },
};
/** Ocena przewidywanej straty drogi przy 2 s (w %, dodatnio). „Droga to droga” (0–5%) — zawsze daleko. */
export function lossVerdict(g: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  if (g <= 5) return 'daleko';
  const d = Math.abs(g - truth);
  return d <= 2 ? 'trafione' : d <= 5 ? 'blisko' : 'daleko';
}
const SAMPLE_LOSS = -factsOf(drawData(makeEnv(DEFAULT_SEED_S5, {}))).loss[at(STEP_A)] * 100;
const predictLoss: PredictTask = {
  kind: 'predykcja', id: PREDICT_LOSS, title: 'ile drogi zjada sam krok',
  prompt: `Bierzemy te same sesje buildu 1.7 i zostawiamy tylko zapisy co ${sec(STEP_A)}. **O ile procent krótsza wyjdzie średnia droga niż przy zapisie co ${sec(STEP_B)}?**`,
  input: { type: 'number', min: 0, max: 50, step: 0.5, unit: '%', format: (v) => `${fmtNum(v, 1)}%` },
  hints: ['Gracze są ci sami, zmienia się tylko to, co widzi zapis.', `Między zapisami co ${sec(STEP_A)} mieszczą się zakręty, które odcinek prosty ścina. Spójrz na trasę: pomarańczowa łamana jest wyraźnie krótsza od niebieskiej.`, `Policz: droga przy ${sec(STEP_A)} / droga przy ${sec(STEP_B)} − 1. Zapis zabiera więcej, niż spadła droga w panelu.`],
  explanation: 'Sam krok zapisu zjada kilkanaście procent drogi, bo odcinki proste między rzadkimi zapisami ścinają zakręty.',
  reveal: (answer, state) => {
    const truth = -F((state as State).d).loss[at(STEP_A)] * 100, g = Number(answer), v = lossVerdict(g, truth);
    return { truthText: `${fmtFixed(truth, DIGITS.pct)}%`, verdict: v, comment: g <= 5
      ? '„Droga to droga” — ale droga z zapisu to suma odcinków prostych między zapisami. Im rzadziej zapisujemy, tym więcej zakrętów ścinamy.'
      : v === 'trafione' ? 'Dobrze. Strata z samego zapisu jest większa niż cały spadek z panelu.' : 'Kierunek dobry, wielkość nie. Zakręty w marszu są częste, więc rzadki zapis ścina ich dużo.' };
  },
  samples: { correct: Math.round(SAMPLE_LOSS * 2) / 2, wrong: 2 },
};

// ───────────── kroki ─────────────
const steps: Array<Step<State>> = [
  {
    id: 'panel', title: 'Panel po buildzie 1.8', predict: predictPlacebo,
    what: (s) => {
      const { b, a } = s.d, f = F(s.d);
      return `Panel porównuje ${fmtCount(N_SESS, 'sesję', 'sesje', 'sesji')} buildu 1.7 (zapis co ${sec(STEP_B)}) z ${sesjami(N_SESS)} buildu 1.8 (zapis co ${sec(STEP_A)}). Droga: ${mTxt(a.L[at(STEP_A)])} / ${mTxt(b.L[at(STEP_B)])} = ${rTxt((f.panelL) + 1)}, czyli ${pctTxt(f.panelL)}. Prędkość: ${vTxt(speedOf(a.L[at(STEP_A)]))} / ${vTxt(speedOf(b.L[at(STEP_B)]))} = ${rTxt((rel(speedOf(a.L[at(STEP_A)]), speedOf(b.L[at(STEP_B)]))) + 1)}, czyli ${pctTxt(rel(speedOf(a.L[at(STEP_A)]), speedOf(b.L[at(STEP_B)])))}. Postój: ${sTxt(a.S[at(STEP_A)])} / ${sTxt(b.S[at(STEP_B)])} = ${rTxt((f.panelS) + 1)}, czyli ${pctTxt(f.panelS)}. W odtworzeniu karuzela w Arenie kręci się powoli w lewo.`;
    },
    why: 'Są dwie hipotezy: zmienili się gracze (nowy układ korytarzy) albo zmienił się pomiar (krok zapisu). Zanim przypiszemy zmianę graczom, czytamy dziennik zmian pomiaru. Zmiana kroku zapisu to [[zagrożenie porównania przed/po]] (threat to validity): drugi powód zmiany obok badanego.',
    formulas: (s) => [panelL(s.d), panelS(s.d)],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'placebo', title: 'Metryki, które nie powinny drgnąć',
    what: (s) => {
      const b = s.d.b;
      return `Liczba sesji: ${fmtInt(N_SESS)} w obu buildach. Długość każdej sesji: ${fmtInt(DURATION)} s w obu buildach. Wizyty w strefach liczymy na tych samych sesjach buildu 1.7 przy obu krokach: ${visTxt(b.V[at(STEP_B)])} przy zapisie co ${sec(STEP_B)} i ${visTxt(b.V[at(STEP_A)])} przy zapisie co ${sec(STEP_A)}. To [[metryka placebo]] (placebo metric) w roli sprawdzianu pomiaru.`;
    },
    why: `Wizyta w strefie trwa co najmniej ${sec(MIN_VISIT)}, więc przy zapisie co ${sec(STEP_A)} dostaje co najmniej ${fmtCount(Math.floor(MIN_VISIT / STEP_A), 'zapis', 'zapisy', 'zapisów')} i prawie nigdy nie ginie. Te metryki wolno porównać od razu. Drogi, prędkości i postoju — jeszcze nie: liczymy je z odcinków między zapisami, a te zmieniły długość.`,
    formulas: (s) => [ratioFormula('zmiana wizyt przez sam zapis', term(`wizyty buildu 1.7 co ${sec(STEP_A)}`, rd(s.d.b.V[at(STEP_A)], DIGITS.Vis), visTxt(s.d.b.V[at(STEP_A)]), 'przeprobkowane'), term(`wizyty buildu 1.7 co ${sec(STEP_B)}`, rd(s.d.b.V[at(STEP_B)], DIGITS.Vis), visTxt(s.d.b.V[at(STEP_B)]), 'gesty'), 'placebo')],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'zjada', title: 'Ile zjada sam krok', predict: predictLoss, controls: [KROK],
    what: (s) => {
      const b = s.d.b, k = STEP_A / STEP_B, f = F(s.d);
      return `Bierzemy te same ${fmtCount(N_SESS, 'sesję', 'sesje', 'sesji')} buildu 1.7 i zostawiamy jeden zapis na ${fmtInt(k)}: tak wyglądałyby przy zapisie co ${sec(STEP_A)}. To [[przepróbkowanie]] (resampling to a common step) gęstego zapisu do rzadszego. Droga: ${mTxt(b.L[at(STEP_A)])} / ${mTxt(b.L[at(STEP_B)])} = ${rTxt(rd(b.L[at(STEP_A)], DIGITS.L) / rd(b.L[at(STEP_B)], DIGITS.L))}, czyli ${pctTxt(f.loss[at(STEP_A)])}. Postój: ${sTxt(b.S[at(STEP_A)])} / ${sTxt(b.S[at(STEP_B)])} = ${rTxt((f.lossS) + 1)}, czyli ${pctTxt(f.lossS)}. Suwakiem „Krok zapisu (pomarańczowy)” sprawdź też ${fmtList0(KROKI.filter((x) => x !== STEP_A))}.`;
    },
    why: (s) => {
      const f = F(s.d), loss = -f.loss[at(STEP_A)], panel = -f.panelL;
      return `Odcinek prosty między rzadkimi zapisami jest krótszy od zakrętu, który omija — to [[ścinanie zakrętów]] (corner cutting); krótkie postoje zlewają się z marszem. Sam zapis zabiera drodze ${pctAbs(loss)}, ${loss > panel ? `więcej niż cały spadek z panelu (${pctAbs(panel)}). Skoro tak, gracze buildu 1.8 musieli chodzić **więcej**, nie mniej.` : `prawie tyle, ile spadek z panelu (${pctAbs(panel)}). Sam zapis wyjaśnia więc prawie cały spadek.`}`;
    },
    formulas: (s, env) => [lossL(s.d, krokOf(env)), lossS(s.d, krokOf(env))],
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'wspolny', title: 'Wspólny, rzadszy krok',
    what: (s) => {
      const { b, a } = s.d, f = F(s.d), vb = speedOf(b.L[at(STEP_A)]), va = speedOf(a.L[at(STEP_A)]);
      return `Oba buildy przy zapisie co ${sec(STEP_A)}. Droga: ${mTxt(a.L[at(STEP_A)])} / ${mTxt(b.L[at(STEP_A)])} = ${rTxt((f.commonL) + 1)}, czyli ${pctTxt(f.commonL)}. Prędkość: ${vTxt(va)} / ${vTxt(vb)} = ${rTxt((rel(va, vb)) + 1)}, czyli ${pctTxt(rel(va, vb))}. Postój: ${sTxt(a.S[at(STEP_A)])} / ${sTxt(b.S[at(STEP_A)])} = ${rTxt((f.commonS) + 1)}, czyli ${pctTxt(f.commonS)}. Różnica dróg: ${mTxt(a.L[at(STEP_A)])} − ${mTxt(b.L[at(STEP_A)])} = ${mTxt(f.diff)} m, a [[błąd standardowy]] (standard error) różnicy wynosi ${fmtFixed(f.se, DIGITS.se)} m. Różnica to ${fmtFixed(f.diff, DIGITS.L)} / ${fmtFixed(f.se, DIGITS.se)} = ${fmtFixed(f.z, DIGITS.z)} błędu standardowego.`;
    },
    why: (s) => {
      const z = F(s.d).z;
      return `Przy tym samym kroku oba buildy mierzymy tą samą miarką, więc różnica nie bierze się ze zmiany zapisu. Przepróbkowujemy gęsty zapis do rzadszego, nigdy odwrotnie: z zapisu co ${sec(STEP_A)} zakrętów nie odtworzymy. Jednostką jest sesja, nie pojedynczy zapis — liczenie zapisów jak niezależnych powtórzeń to [[pseudoreplikacja]] (pseudoreplication). ${Math.abs(z) > 2 ? `Różnica ${fmtFixed(z, DIGITS.z)} błędu standardowego jest za duża na przypadek.` : 'Różnica mieści się w zasięgu przypadku.'}`;
    },
    formulas: (s) => [commonL(s.d), commonS(s.d), ...seFormulas(F(s.d))],
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'mnoznik', title: 'Czy wystarczy stały mnożnik?',
    what: (s) => {
      const f = F(s.d), a = s.d.a;
      return `Dzielimy drogę przy ${sec(STEP_A)} przez drogę przy ${sec(STEP_B)} w każdej sesji osobno. W buildzie 1.7 iloraz wynosi średnio ${rTxt(f.ratioB)}, ale od ${rTxt(f.rMin)} do ${rTxt(f.rMax)}. W symulacji znamy też zapis buildu 1.8 co ${sec(STEP_B)}: tam iloraz wynosi średnio ${rTxt(f.ratioA)}. Przeliczenie buildu 1.8 mnożnikiem z buildu 1.7: ${mTxt(a.L[at(STEP_A)])} / ${rTxt(f.ratioB)} = ${mTxt(f.converted)} m zamiast ${mTxt(a.L[at(STEP_B)])} m.`;
    },
    why: (s) => {
      const f = F(s.d), lower = rd(f.ratioA, DIGITS.R) < rd(f.ratioB, DIGITS.R);
      return `Mnożnik zależy od tego, jak gracze chodzą${lower ? ': mniej postojów to więcej marszu z zakrętami, a zakręty zapis ścina' : ''}. Właśnie zachowanie chcemy zmierzyć, więc mnożnik z buildu 1.7 przekłamuje efekt. Uczciwe są tylko porównania przy wspólnym kroku albo okres podwójnego zapisu: przez kilka tygodni oba zapisy naraz, żeby zmierzyć mnożnik na nowym zachowaniu.`;
    },
    formulas: (s) => {
      const f = F(s.d), a = s.d.a, conv = rd(f.converted, DIGITS.L);
      return [
        { result: term(`droga buildu 1.8 przeliczona na zapis co ${sec(STEP_B)}`, conv, mTxt(conv), 'rzadki'), expr: [Lm(`droga buildu 1.8 co ${sec(STEP_A)}`, a.L[at(STEP_A)], 'rzadki'), '/', term('mnożnik z buildu 1.7', rd(f.ratioB, DIGITS.R), rTxt(f.ratioB), 'gesty')] },
        ratioFormula('błąd przeliczenia', term('przeliczona', conv, mTxt(conv), 'rzadki'), Lm(`droga buildu 1.8 co ${sec(STEP_B)} (symulacja)`, a.L[at(STEP_B)], 'gesty'), 'rzadki'),
      ];
    },
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'karuzela', title: 'Karuzela kręci się w lewo',
    what: () => {
      const fa = apparent(CAROUSEL, STEP_A);
      return `Karuzela w Arenie robi ${fmtNum(CAROUSEL)} obrotu na sekundę w prawo. Zapis co ${sec(STEP_B)} to ${fmtNum(sampleRate(STEP_B))} zapisy na sekundę — ponad dwa razy więcej niż ${fmtNum(CAROUSEL)}, więc odtworzenie jest wierne. Zapis co ${sec(STEP_A)} to ${fmtNum(sampleRate(STEP_A))} zapisu na sekundę. Wielokrotności ${fmtNum(sampleRate(STEP_A))} to ${[1, 2, 3].map((k) => fmtFixed(k * sampleRate(STEP_A), 1)).join('; ')}…; najbliżej ${fmtNum(CAROUSEL)} leży ${fmtInt(nearestMultiple(CAROUSEL, STEP_A))} × ${fmtNum(sampleRate(STEP_A))} = ${fmtFixed(nearestMultiple(CAROUSEL, STEP_A) * sampleRate(STEP_A), 1)}. Pozorna prędkość = prawdziwa − najbliższa całkowita wielokrotność częstości zapisu = ${fmtNum(CAROUSEL)} − ${fmtInt(nearestMultiple(CAROUSEL, STEP_A))} × ${fmtNum(sampleRate(STEP_A))} = ${fmtNum(fa)} obrotu na sekundę: jeden obrót na ${sec(1 / Math.abs(fa))} ${fa < 0 ? 'w lewo' : 'w prawo'}. To [[aliasing]] (aliasing).`;
    },
    why: () => `Według [[reguła Nyquista|reguły Nyquista]] (Nyquist criterion) wierny zapis wymaga więcej niż 2 × ${fmtNum(CAROUSEL)} = ${fmtNum(2 * CAROUSEL)} zapisu na sekundę, czyli kroku krótszego niż 1 / ${fmtNum(2 * CAROUSEL)} = ${fmtFixed(maxFaithfulStep(CAROUSEL), 2)} s. Przy kroku ${sec(STEP_A)} karuzelę lepiej zapisywać jako [[zapis zagregowany]] (aggregated logging) — kąt i prędkość obrotu raz na sekundę — albo odtwarzać z jej znanego ruchu. Błąd w odtworzeniu to nie usterka renderera, tylko skutek tej samej zmiany zapisu.`,
    formulas: () => {
      const n = nearestMultiple(CAROUSEL, STEP_A), fs = sampleRate(STEP_A), fa = apparent(CAROUSEL, STEP_A);
      return [
        { result: term('pozorna prędkość [obr/s]', fa, fmtNum(fa), 'rzadki'), expr: [term('prawdziwa prędkość [obr/s]', CAROUSEL, fmtNum(CAROUSEL)), '−', term('najbliższa liczba całkowita do: prawdziwa / zapisy na sekundę', n, fmtInt(n)), '×', term('zapisy na sekundę', fs, fmtNum(fs), 'rzadki')] },
        { result: term('najdłuższy wierny krok [s]', maxFaithfulStep(CAROUSEL), fmtFixed(maxFaithfulStep(CAROUSEL), 2)), expr: [term('jedna sekunda', 1, '1'), '/ (2 ×', term('prawdziwa prędkość [obr/s]', CAROUSEL, fmtNum(CAROUSEL)), ')'] },
      ];
    },
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź dla projektantów',
    what: (s) => {
      const f = F(s.d), { b, a } = s.d, more = f.commonL > 0;
      return `Zapis co ${sec(STEP_A)} zamiast co ${sec(STEP_B)} zaniża drogę o ${pctAbs(f.loss[at(STEP_A)])} i postój o ${pctAbs(f.lossS)}. Przy wspólnym kroku ${sec(STEP_A)} gracze buildu 1.8 chodzą o ${pctAbs(f.commonL)} ${more ? '**więcej**' : 'mniej'} i stoją o ${pctAbs(f.commonS)} ${f.commonS < 0 ? 'krócej' : 'dłużej'}${more && f.commonS < 0 ? ' — nowy układ działa zgodnie z zamiarem' : ''}. W symulacji znamy prawdziwą drogę: ${mTxt(a.trueL)} / ${mTxt(b.trueL)} = ${rTxt((f.trueChange) + 1)}, czyli ${pctTxt(f.trueChange)}. Karuzela w lewo to aliasing.`;
    },
    why: 'Zalecenia: raporty trasy tylko przy wspólnym kroku (stare dane przepróbkowane do nowego kroku); adnotacja zmiany zapisu na wykresach (lekcja 13.3); przy następnej zmianie dwa tygodnie podwójnego zapisu; dla szybkich obiektów zapis zagregowany. Prawdziwa droga jest tylko w symulacji — w danych z gry zostaje porównanie przy wspólnym kroku.',
    formulas: (s) => [ratioFormula('prawdziwa zmiana drogi (symulacja)', Lm('prawdziwa droga buildu 1.8', s.d.a.trueL, 'prawda'), Lm('prawdziwa droga buildu 1.7', s.d.b.trueL, 'prawda'), 'prawda')],
    apply: (s) => ({ ...s, phase: 7 }),
  },
];
function sesjami(n: number): string { return `${fmtInt(n)} ${n === 1 ? 'sesją' : 'sesjami'}`; }
function fmtList0(xs: readonly number[]): string { return xs.map((x) => sec(x)).join(' i '); }

const lesson: Lesson<State> = {
  id: '13.S5', title: 'Zmieniliśmy krok zapisu pozycji i metryki się rozjechały', part: 13, level: 'rdzeń', requires: ['5.13', '5.14'], defaultSeed: DEFAULT_SEED_S5,
  question: (s) => {
    const { b, a } = s.d, f = F(s.d);
    return `**Po buildzie 1.8 gracze chodzą o ${fmtFixed(-f.panelL * 100, 0)}% mniej i stoją o ${fmtFixed(-f.panelS * 100, 0)}% krócej — kto im to zrobił?**\n\nBuild 1.8 przyniósł nowy układ korytarzy (mniej miejsc, w których gracze się zatrzymują) i — dla oszczędności — zapis pozycji co ${sec(STEP_A)} zamiast co ${sec(STEP_B)}. Panel z ${fmtInt(N_SESS)} sesji po ${fmtInt(DURATION / 60)} minut na każdym buildzie: średnia droga w sesji spadła z ${mTxt(b.L[at(STEP_B)])} do ${mTxt(a.L[at(STEP_A)])} m, średnia prędkość z ${vTxt(speedOf(b.L[at(STEP_B)]))} do ${vTxt(speedOf(a.L[at(STEP_A)]))} m/s, czas postoju z ${sTxt(b.S[at(STEP_B)])} do ${sTxt(a.S[at(STEP_A)])} s, a odtworzenie sesji pokazuje karuzelę w Arenie kręcącą się powoli w lewo. Projektanci pytają, czy nowy układ zniechęcił graczy do chodzenia.\n\n**Które z tych zmian zrobili gracze, a które zapis?**`;
  },
  params, setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

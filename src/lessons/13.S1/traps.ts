/** Lekcja 13.S1 — pułapki: trzy ślepe uliczki tej analizy. */
import { fmtFixed, fmtInt, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { BASE_CONFIG, SESSIONS_ARENA, WEEK, WEEKS, analyze, drawWorld, truthOf, type World } from './model';
import { barsScene, waterfallBars, type WaterBar } from './scene';

const f2 = (x: number): string => fmtFixed(x, 2);
const T = truthOf(BASE_CONFIG);
const T0 = truthOf({ ...BASE_CONFIG, build: 0 });
const TT = truthOf({ ...BASE_CONFIG, trend: 0 });
interface W { world: World }

const demo1: Demo<W> = {
  params: [{ id: 'zero', label: 'Efekt buildu 0', kind: 'toggle', default: false }],
  init: (env) => ({ world: drawWorld(env, { ...BASE_CONFIG, build: env.params.zero === true ? 0 : BASE_CONFIG.build }) }),
  view: (s) => barsScene(waterfallBars(truthOf(s.world.cfg), [1, 1, 1, 1]), 'wodospad: wartości oczekiwane', 'Klocek buildu to jedyna prawdziwa część zmiany.'),
  readouts: (s) => {
    const a = analyze(s.world);
    return [
      { label: 'naiwnie (dane)', text: `${f2(a.naive)} ms`, value: a.naive, strong: true },
      { label: 'odległość od zera w błędach', text: fmtInt(a.z), value: a.z },
      { label: 'to samo z uczciwym błędem (szum dni)', text: fmtInt(a.honestZ), value: a.honestZ },
      { label: 'wartość p', text: a.p < 1e-6 ? '< 0,000001' : fmtP(a.p) },
    ];
  },
};

const residual = (cfg: typeof BASE_CONFIG): WaterBar[] => {
  const t = truthOf(cfg);
  return [
    { key: 'naiwnie', name: 'naiwnie', from: 0, to: t.naiveA, color: 'orange', text: f2(t.naiveA), op: 1 },
    { key: 'sklad', name: 'skład', from: t.naiveA, to: t.naiveA - t.compA, color: 'orangeSoft', text: fmtSigned(-t.compA, 2), op: 1 },
    { key: 'reszta', name: 'reszta', from: 0, to: t.adjA, color: 'orange', text: f2(t.adjA), op: 1 },
    { key: 'build', name: 'build', from: 0, to: t.build, color: 'accent', text: f2(t.build), op: 1 },
  ];
};
const demo2: Demo<W> = {
  params: [{ id: 'bezTrendu', label: 'Trend 0', kind: 'toggle', default: false }],
  init: (env) => ({ world: drawWorld(env, { ...BASE_CONFIG, trend: env.params.bezTrendu === true ? 0 : BASE_CONFIG.trend }) }),
  view: (s) => barsScene(residual(s.world.cfg), 'po wyrównaniu składu: reszta kontra build', '„Reszta” to zmiana w składzie sprzed (wartości oczekiwane).'),
  readouts: (s) => {
    const a = analyze(s.world);
    return [
      { label: 'Arena w składzie sprzed (dane)', text: `${f2(a.adjChange)} ms`, value: a.adjChange, strong: true },
      { label: 'prawda: efekt buildu', text: `${f2(s.world.cfg.build)} ms`, value: s.world.cfg.build },
    ];
  },
};

const did = (adj: boolean): WaterBar[] => [
  { key: 'arena', name: 'Arena', from: 0, to: adj ? T.adjA : T.naiveA, color: 'orange', text: f2(adj ? T.adjA : T.naiveA), op: 1 },
  { key: 'hol', name: 'Hol', from: 0, to: adj ? T.adjH : T.naiveH, color: 'neutral', text: f2(adj ? T.adjH : T.naiveH), op: 1 },
  { key: 'did', name: 'Arena − Hol', from: 0, to: adj ? T.didAdj : T.didRaw, color: 'accent', text: f2(adj ? T.didAdj : T.didRaw), op: 1 },
];
const demo3: Demo<W> = {
  params: [{ id: 'wyrownane', label: 'W składzie sprzed', kind: 'toggle', default: false }],
  init: (env) => ({ world: drawWorld(env) }),
  view: (_s, env) => barsScene(did(env.params.wyrownane === true), env.params.wyrownane === true ? 'zmiany w składzie sprzed' : 'zmiany na surowych średnich',
    'Słupki: wartości oczekiwane. Przerywana kreska: prawdziwy efekt buildu.', T.build),
  readouts: (s, env) => {
    const a = analyze(s.world), adj = env.params.wyrownane === true, v = adj ? a.did : a.didRaw;
    return [{ label: adj ? 'różnica w różnicach w składzie sprzed (dane)' : 'różnica w różnicach na surowych średnich (dane)', text: `${f2(v)} ms`, value: v, strong: true }];
  },
};

const overshoot = T.adjA / T.build - 1;
export const traps: Trap[] = [
  {
    id: 'pewny-wynik', title: 'Ogromna próba = pewny wynik',
    claim: `„Mam ${fmtInt(SESSIONS_ARENA * WEEKS * WEEK * 2)} sesji — wynik jest pewny.”`,
    body: `Kusi, bo wartość p jest praktycznie zerem. Ale p mówi tylko, że różnica nie jest przypadkiem. Nie mówi, skąd się wzięła. Przy efekcie buildu równym 0 naiwna różnica wynosi bez szumu ${f2(T0.compA)} ms (skład) plus ${f2(T0.trendA)} ms (trend), razem ${f2(T0.naiveA)} ms, i test dalej daje p praktycznie 0. Cała ta różnica jest pozorna. Test na sesjach traktuje je jak niezależne; uczciwy błąd, z szumem dni, jest kilka razy większy, ale i on mówi tylko „nie przypadek”, a nie „build”.`,
    watch: 'Włącz „Efekt buildu 0” i porównaj odczyty: odległość od zera maleje, ale wartość p zostaje praktycznie zerem. W wodospadzie znika tylko klocek buildu.',
    demo: demo1, fix: { lessonId: '5.2', text: 'Błąd losowy i obciążenie' },
  },
  {
    id: 'jedna-poprawka', title: 'Jedna poprawka wystarczy',
    claim: '„Wyrównałem skład — reszta to build.”',
    body: `Kusi, bo skład był najbardziej widocznym zagrożeniem: tablica wprost pokazuje więcej mocnego sprzętu. Ale trend zostaje w reszcie: bez szumu ${f2(T.adjA)} ms zamiast ${f2(T.build)} ms, czyli buildowi przypisano o ${fmtPct(overshoot)} za dużo. Pułapki się sumują: każde zagrożenie z listy trzeba usunąć osobno.`,
    watch: `Włącz „Trend 0”: dopiero wtedy reszta po wyrównaniu składu (${f2(TT.adjA)} ms) równa się efektowi buildu.`,
    demo: demo2, fix: { lessonId: '11.4', text: 'Lista zagrożeń porównania przed/po' },
  },
  {
    id: 'surowa-roznica', title: 'Różnica w różnicach na surowych średnich',
    claim: '„Hol też spadł — odejmę surowe średnie i po kłopocie.”',
    body: `Kusi, bo [[różnica w różnicach]] „usuwa wszystko, co wspólne”. Ale skład zmienił się w obu strefach tak samo, a jego skutek jest różny: w Arenie ${f2(T.compA)} ms, w Holu ${f2(T.compH)} ms, bo klasy sprzętu mają tam inne czasy klatki. Na surowych średnich wychodzi ${f2(T.naiveA)} − (${f2(T.naiveH)}) = ${f2(T.didRaw)} ms zamiast ${f2(T.didAdj)} ms.`,
    watch: 'Przełącz „W składzie sprzed”: słupek Arena − Hol staje na przerywanej kresce efektu buildu.',
    demo: demo3, fix: { lessonId: '11.11', text: 'Wyrównywanie składu' },
  },
];

/**
 * Lekcja 5.2 — pięć zadań ze specyfikacji: 1 predykcja (główne zadanie planu), 2 manipulacja składem,
 * 3 wybór, 4 liczbowe, 5 znajdź błąd. Liczby w treściach z model.ts (prawda bez losowania) i src/world.
 */
import { fmtCount, fmtFixed, fmtInt, fmtSigned } from '../../engine/format';
import type { ActorSpec, AxisSpec, CameraSpec, Demo, LabelItem, LineSeries, Readout, Task } from '../../engine/types';
import { BETA, BIG, RANGE_K, CLASS_CRASH, CLASS_MS, DAILY, NIGHT, P7, SHARES_BETA, SHARES_NIGHT, SIMS, STREAM_TASK, TRUTH, Z2, Z3, Z5, drawCloud, meanAbsError, meanDistance, normalize, seMean, stepNo, truthOf, z2Check } from './model';
import { SHIFT_MS, ms, msSigned, pct, prob, sesjach, sesji, sesjiDop, shareText, stripScene } from './scene';

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const r2 = (x: number): number => Math.round(x * 100) / 100;

// ───────────────────────────── zadanie 1: predykcja ─────────────────────────────

interface Z1State {
  ms: Float64Array;
}

const STRIP_ROWS = 20;

/** Zadanie 1 — kanał nocny: przesunięcie z liczb pokazanych (dwa miejsca), średnie odległości bez losowania. */
export const NIGHT_SHIFT = r2(NIGHT.ms) - r2(TRUTH.ms);
export const NIGHT_SD = r2(NIGHT.sd);
export const MAD_NIGHT_DAILY = meanAbsError(NIGHT.ms - TRUTH.ms, seMean(NIGHT.sd, DAILY));
export const MAD_NIGHT_BIG = meanAbsError(NIGHT.ms - TRUTH.ms, seMean(NIGHT.sd, BIG));
export const SE_NIGHT_DAILY = NIGHT_SD / Math.sqrt(DAILY);
export const SE_NIGHT_BIG = NIGHT_SD / Math.sqrt(BIG);
/** Nazwana pomyłka: całość podzielona przez pierwiastek ze stosunku liczebności. */
export const NIGHT_NAIVE = MAD_NIGHT_DAILY / Math.sqrt(BIG / DAILY);

export function z1Reveal(answer: unknown, truth: number): { truthText: string; verdict: 'trafione' | 'blisko' | 'daleko'; comment: string } {
  const a = Number(answer);
  const miss = Math.abs(a - truth);
  const shift = ms(Math.abs(NIGHT_SHIFT));
  const truthText = `${ms(truth)} — średnio z ${prob(SIMS)} po ${sesjiDop(BIG)} z kanału nocnego`;
  // nazwana pomyłka (dzielenie całości przez pierwiastek) zawsze „daleko” — sprawdzana przed progami
  if (Math.abs(a - NIGHT_NAIVE) < miss)
    return { truthText, verdict: 'daleko', comment: `Podzieliłeś całość przez pierwiastek z ${fmtInt(BIG / DAILY)} — tak maleje tylko błąd losowy. Przesunięcie ${shift} wynika ze składu kanału i zostaje przy każdej liczebności.` };
  const verdict = miss <= P7.hit ? 'trafione' : miss <= P7.near ? 'blisko' : 'daleko';
  const tail = `Przesunięcie ${shift} nie zależy od liczebności, a typowy błąd losowy przy ${sesjach(BIG)} to tylko ${ms(SE_NIGHT_BIG)} — średnia odległość od prawdy to prawie samo przesunięcie.`;
  return { truthText, verdict, comment: verdict === 'trafione' ? `Trafione. ${tail}` : tail };
}

const z1Demo: Demo<Z1State> = {
  params: [],
  init(env) {
    return { ms: drawCloud(env.rng(STREAM_TASK), SHARES_NIGHT, BIG, SIMS).ms };
  },
  view(s) {
    return stripScene({
      values: s.ms.subarray(0, STRIP_ROWS),
      domain: [17, 23],
      rowName: (i) => `próba ${fmtInt(i + 1)}`,
      title: `pierwsze ${fmtInt(STRIP_ROWS)} z ${prob(SIMS)} po ${sesjiDop(BIG)} z kanału nocnego`,
      caption: 'Każdy wiersz to jedna próba. Pomarańczowa linia: środek oszacowań, przerywana: prawda.',
    });
  },
  readouts(s): Readout[] {
    const d = meanDistance(s.ms, TRUTH.ms);
    return [{ label: `średnia odległość od prawdy (${prob(SIMS)})`, text: ms(d.mean), value: d.mean, strong: true }];
  },
};

// ───────────────────────────── zadanie 2: manipulacja składem ─────────────────────────────

interface Z2State {
  pct: [number, number, number];
}

const CAM_Z2: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 10.4, viewWidth: 17.4 };
const AX = { w: 13, msY: 1.6, pctY: -3.2 };
const msX = (v: number): number => -AX.w / 2 + ((v - 15) / 10) * AX.w;
const pctX = (f: number): number => -AX.w / 2 + (f / 0.3) * AX.w;

function marker(key: string, x: number, y: number, color: 'orange' | 'ink', dashed: boolean, tags: string[]): LineSeries {
  return { key, points: [[x, y, 0.1], [x, y + 1.6, 0.1]], color, width: dashed ? 2 : 4, dashed, tags };
}

const z2Demo: Demo<Z2State> = {
  params: [
    { id: 'slaby', label: 'Udział słabego sprzętu', kind: 'slider', default: 25, min: 0, max: 100, step: 1, format: (v) => `${fmtInt(v)}%` },
    { id: 'sredni', label: 'Udział średniego sprzętu', kind: 'slider', default: 45, min: 0, max: 100, step: 1, format: (v) => `${fmtInt(v)}%` },
    { id: 'mocny', label: 'Udział mocnego sprzętu', kind: 'slider', default: 30, min: 0, max: 100, step: 1, format: (v) => `${fmtInt(v)}%` },
  ],
  intro: 'Trzy suwaki ustawiają skład próby; udziały są przeliczane do 100%. Górna oś: środek wyników czasu klatki, dolna: środek wyników odsetka awarii.',
  init(env) {
    return { pct: [num(env.params.slaby, 25), num(env.params.sredni, 45), num(env.params.mocny, 30)] };
  },
  view(s) {
    const sh = normalize(s.pct);
    const tr = truthOf(sh);
    const zero = s.pct[0] + s.pct[1] + s.pct[2] <= 0;
    const axes: AxisSpec[] = [
      { kind: 'axis', id: 'os-ms', from: [-AX.w / 2, AX.msY, 0], to: [AX.w / 2, AX.msY, 0], ticks: [15, 17, 19, 21, 23, 25].map((v) => ({ t: (v - 15) / 10, label: fmtInt(v) })), title: 'środek wyników: czas klatki (ms)' },
      { kind: 'axis', id: 'os-pct', from: [-AX.w / 2, AX.pctY, 0], to: [AX.w / 2, AX.pctY, 0], ticks: [0, 0.1, 0.2, 0.3].map((v) => ({ t: v / 0.3, label: pct(v, 0) })), title: 'środek wyników: odsetek awarii' },
    ];
    const lines: LineSeries[] = [marker('prawda-ms', msX(TRUTH.ms), AX.msY, 'ink', true, ['prawda']), marker('prawda-pct', pctX(TRUTH.crash), AX.pctY, 'ink', true, ['prawda'])];
    if (!zero) lines.push(marker('sklad-ms', msX(tr.ms), AX.msY, 'orange', false, ['sklad']), marker('sklad-pct', pctX(tr.crash), AX.pctY, 'orange', false, ['sklad']));
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [-AX.w / 2, AX.msY + 3.3, 0], text: zero ? 'skład: wszystkie udziały zerowe' : `skład próby (słaby / średni / mocny): ${shareText(sh)}`, style: 'title', anchor: 'left', keepLit: true },
      { key: 'ms', pos: [msX(tr.ms), AX.msY + 1.75, 0], text: zero ? '' : ms(tr.ms), style: 'value', color: 'orange', anchor: 'bottom', tags: ['sklad'], opacity: zero ? 0 : 1 },
      { key: 'pct', pos: [pctX(tr.crash), AX.pctY + 1.75, 0], text: zero ? '' : pct(tr.crash, 2), style: 'value', color: 'orange', anchor: 'bottom', tags: ['sklad'], opacity: zero ? 0 : 1 },
    ];
    const band: ActorSpec = { kind: 'plane', id: 'pas', center: [msX(TRUTH.ms), AX.msY + 0.8, -0.1], size: [Z2.tol * 2 * (AX.w / 10), 1.6], normal: 'z', color: 'accent', opacity: 0.35, tags: ['pas'] };
    return {
      camera: CAM_Z2,
      actors: [band, { kind: 'lines', id: 'znaczniki', series: lines }, ...axes, { kind: 'labels', id: 'podpisy', items: labels.filter((l) => l.text !== '') }],
      caption: `Przerywane kreski: prawda dla całej Stacji. Pomarańczowe: środek wyników przy tym składzie. Pasek przy prawdzie: ± ${ms(Z2.tol, 1)}.`,
    };
  },
  readouts(s): Readout[] {
    const sh = normalize(s.pct);
    const tr = truthOf(sh);
    return [
      { label: 'skład po przeliczeniu do 100%', text: shareText(sh) },
      { label: 'przesunięcie czasu klatki', text: msSigned(tr.ms - TRUTH.ms, 3), strong: true },
      { label: 'przesunięcie odsetka awarii (punkty procentowe)', text: fmtSigned((tr.crash - TRUTH.crash) * 100, 2) },
    ];
  },
};

function z2Status(s: Z2State): { ok: boolean; status: string } {
  const c = z2Check(s.pct);
  if (c.total <= 0) return { ok: false, status: 'Wszystkie udziały są zerowe — ustaw jakiś skład.' };
  const sh = normalize(s.pct);
  const tr = truthOf(sh);
  const head = `Skład ${shareText(sh)}: przesunięcie ${msSigned(tr.ms - TRUTH.ms, 3)}, mocny sprzęt ${pct(sh[2], 1)}.`;
  if (c.shiftOk && c.strongOk) return { ok: true, status: `${head} Oba warunki spełnione.` };
  const miss = [
    ...(c.shiftOk ? [] : [`przesunięcie musi leżeć między ${fmtSigned(-Z2.tol, 1)} a ${fmtSigned(Z2.tol, 1)} ms`]),
    ...(c.strongOk ? [] : [`mocnego sprzętu ma być co najmniej ${pct(Z2.strongMin, 0)}`]),
  ];
  return { ok: false, status: `${head} Jeszcze nie: ${miss.join(', a ')}.` };
}

const EX = Z2.example;
const exShares = normalize(EX);
const exTruth = truthOf(exShares);
const near = truthOf(normalize(Z2.nearMiss));
/** „0,32 × 25 = 8” — składnik średniej ważonej z liczb pokazanych. */
const termMs = (sh: number, k: number): string => `${fmtFixed(sh, 2)} × ${fmtInt(CLASS_MS[k])}`;
const prodMs = (sh: number, k: number): string => fmtFixed(r2(sh * CLASS_MS[k]), 2);
const prodCrash = (sh: number, k: number): string => fmtFixed(r2(sh * CLASS_CRASH[k] * 100), 2);
/** „0,32 × 25 = 8,00; 0,28 × 20 = 5,60; 0,40 × 16 = 6,40” — każdy iloczyn osobno (bez łańcucha działań). */
const productsMs = (sh: readonly number[]): string => sh.map((v, k) => `${termMs(v, k)} = ${prodMs(v, k)}`).join('; ');
const sumMs = (sh: readonly number[]): string => sh.map((v, k) => prodMs(v, k)).join(' + ');

// ───────────────────────────── zadanie 3: wybór ─────────────────────────────

const z3Line = (z: (typeof Z3)[number]): string => `${sesji(z.n)} ${z.source === 'beta' ? 'z kanału beta' : 'losowanych z całej Stacji'}: ${ms(z.ms, 1)}`;
const seOf = (z: (typeof Z3)[number]): number => seMean(z.source === 'beta' ? BETA.sd : TRUTH.sd, z.n);
const distOf = (z: (typeof Z3)[number]): number => Math.abs(z.ms - r2(TRUTH.ms));
const [ZA, ZB, ZC, ZD] = Z3;

// ───────────────────────────── zadanie 5: znajdź błąd ─────────────────────────────

const SE5 = seMean(BETA.sd, Z5.n);
const LO5 = r2(BETA.ms) - RANGE_K * r2(SE5);
const HI5 = r2(BETA.ms) + RANGE_K * r2(SE5);
const RANGE_TXT = fmtCount(RANGE_K, 'błąd standardowy', 'błędy standardowe', 'błędów standardowych');

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'predykcja',
    id: '5.2-z1',
    title: 'Dziesięć razy więcej sesji z kanału nocnego',
    prompt: `Kanał nocny ma skład ${shareText(SHARES_NIGHT)} (słaby / średni / mocny sprzęt). Średni czas klatki klas w Arenie: ${CLASS_MS.map((v) => fmtInt(v)).join(' / ')} ms, odchylenie standardowe czasu klatki między sesjami w kanale nocnym: ${ms(NIGHT_SD)}. Prawda dla całej Stacji: ${ms(TRUTH.ms)}. Próby po ${sesjiDop(DAILY)} z kanału nocnego mylą się średnio o ${ms(MAD_NIGHT_DAILY)}.\n\n**O ile ms myli się średnio oszacowanie z ${sesjiDop(BIG)} z kanału nocnego?**`,
    input: { type: 'number', min: 0, max: 10, step: 0.01, unit: 'ms', format: (v) => ms(v) },
    hints: [
      'Policz środek wyników kanału nocnego. Która część błędu zależy od liczebności próby, a która nie?',
      `Środek wyników: ${productsMs(SHARES_NIGHT)}; razem ${sumMs(SHARES_NIGHT)} = ${fmtFixed(NIGHT.ms, 2)} ms. Przesunięcie: ${fmtFixed(NIGHT.ms, 2)} − ${fmtFixed(TRUTH.ms, 2)} = ${fmtSigned(NIGHT_SHIFT, 2)} ms — przy każdej liczebności.`,
      `Typowy błąd losowy przy ${sesjach(BIG)}: błąd standardowy = ${fmtFixed(NIGHT_SD, 2)} / ${fmtFixed(Math.sqrt(BIG), 2)} = ${fmtFixed(SE_NIGHT_BIG, 2)} ms, dużo mniej niż przesunięcie ${ms(Math.abs(NIGHT_SHIFT))}. Średnia odległość od prawdy to więc prawie samo przesunięcie: ok. ${ms(Math.abs(NIGHT_SHIFT))}.`,
    ],
    explanation: `Błąd oszacowania = przesunięcie + błąd losowy (ze znakiem). Przesunięcie kanału nocnego (${fmtSigned(NIGHT_SHIFT, 2)} ms) wynika z jego składu i nie zależy od liczebności. Typowy błąd losowy spada z ${ms(SE_NIGHT_DAILY)} przy ${sesjach(DAILY)} do ${ms(SE_NIGHT_BIG)} przy ${sesjach(BIG)}. Przesunięcie jest dużo większe, więc średnia odległość od prawdy prawie się nie zmienia — tak samo jak w kanale beta w kroku ${stepNo('odpowiedz')}.`,
    demo: z1Demo,
    reveal(answer, state) {
      const s = state as Z1State;
      return z1Reveal(answer, meanDistance(s.ms, TRUTH.ms).mean);
    },
    samples: { correct: r2(MAD_NIGHT_BIG), wrong: r2(NIGHT_NAIVE) },
  },
  {
    kind: 'manipulacja',
    id: '5.2-z2',
    title: 'Skład, który przypadkiem trafia',
    prompt: `Ustaw skład próby tak, żeby przesunięcie oszacowania średniego czasu klatki mieściło się między ${fmtSigned(-Z2.tol, 1)} a ${fmtSigned(Z2.tol, 1)} ms, a mocny sprzęt miał co najmniej ${pct(Z2.strongMin, 0)} udziału. Prawda dla całej Stacji: ${ms(TRUTH.ms)}.`,
    hints: [
      'Środek wyników to średnia ważona: udział klasy × czas klatki klasy, zsumowane. Więcej mocnego sprzętu ściąga środek w dół — czym to zrównoważyć?',
      `Zacznij od ${shareText(normalize(Z2.nearMiss))}: środek wychodzi ${ms(near.ms)}, za nisko. Przesuń kilka punktów procentowych ze średniego do słabego.`,
      `Np. ${shareText(exShares)}: ${productsMs(exShares)}; razem ${sumMs(exShares)} = ${fmtFixed(exTruth.ms, 2)} ms. Przesunięcie ${fmtFixed(exTruth.ms, 2)} − ${fmtFixed(TRUTH.ms, 2)} = ${fmtFixed(r2(exTruth.ms) - r2(TRUTH.ms), 2)} ms.`,
    ],
    explanation: `Przesunięcie zależy od składu, nie od liczebności. Inny skład może „przypadkiem” trafić w prawdę dla jednej metryki: przy ${shareText(exShares)} czas klatki wychodzi ${ms(exTruth.ms)}. Odsetek awarii przy tym składzie: ${prodCrash(exShares[0], 0)} + ${prodCrash(exShares[1], 1)} + ${prodCrash(exShares[2], 2)} = ${fmtFixed(exTruth.crash * 100, 2)}% wobec prawdy ${pct(TRUTH.crash, 2)} — prawie trafiony, ale nie dokładnie. Przy innej metryce (np. długości sesji) ten sam skład mógłby chybić mocno. Dlatego zgodność jednej liczby z prawdą nie dowodzi, że źródło jest dobre.`,
    demo: z2Demo,
    check: (state) => z2Status(state as Z2State),
    samples: { correct: { slaby: EX[0], sredni: EX[1], mocny: EX[2] }, wrong: { slaby: 25, sredni: 45, mocny: 30 } },
  },
  {
    kind: 'wybor',
    id: '5.2-z3',
    title: 'Największe obciążenie',
    prompt: `Cztery oszacowania średniego czasu klatki w Arenie. Prawda: ${ms(TRUTH.ms)}.\n\n**Który wynik pochodzi ze sposobu zbierania danych o największym obciążeniu?**`,
    options: [
      { id: ZA.id, text: z3Line(ZA), correct: false, why: `Kusi, bo ${ms(ZA.ms, 1)} różni się od prawdy o ${ms(distOf(ZA))}. Ale to zwykły błąd losowy próby ${sesjiDop(ZA.n)}: błąd standardowy to ${ms(seOf(ZA))}. Kolejna taka próba poleci gdzie indziej, a środek takich prób to prawda.` },
      { id: ZB.id, text: z3Line(ZB), correct: true, why: `Dobrze. Próby z kanału beta celują w ${ms(BETA.ms)}, ${ms(Math.abs(SHIFT_MS))} poniżej prawdy, bo beta ma za dużo mocnego sprzętu. ${sesji(ZB.n)} tego nie zmieni; mały błąd standardowy (${ms(seOf(ZB))}) tylko utrwala zły wynik.` },
      { id: ZC.id, text: z3Line(ZC), correct: false, why: `Kusi, bo leży najdalej od prawdy (${ms(distOf(ZC))}). Ale przy ${sesjach(ZC.n)} błąd standardowy to ${ms(seOf(ZC))}, więc taki wynik to zwykły błąd losowy małej próby. Kolejna próba poleci w inne miejsce.` },
      { id: ZD.id, text: z3Line(ZD), correct: false, why: `Kusi, bo ${sesji(ZD.n)} to dużo, a duże zbiory też bywają podejrzane. Ale sesje są losowane z całej Stacji, więc środek wyników to prawda; ${ms(ZD.ms, 1)} różni się od niej o ${ms(distOf(ZD))}, mniej niż błąd standardowy ${ms(seOf(ZD))}.` },
    ],
    hints: [
      'Obciążenie to cecha sposobu zbierania danych, a nie jednego wyniku. Która metoda celuje w zły punkt?',
      'Jeden wynik = prawda + przesunięcie + błąd losowy. Małe próby mają duży błąd losowy, więc daleki wynik z małej próby nie musi oznaczać przesunięcia.',
      `Błąd standardowy: ${[ZA, ZC, ZD].map((z) => `przy ${sesjach(z.n)} z całej Stacji ${ms(seOf(z))}`).join(', ')} — trzy wyniki z całej Stacji mieszczą się w zwykłym błędzie losowym. Kanał beta ma przesunięcie ${msSigned(SHIFT_MS)} przy każdej liczebności, więc największe obciążenie ma wynik z beta.`,
    ],
    explanation: `Wynik z kanału beta: przesunięcie wynika ze źródła, więc nie maleje z liczebnością. Wynik z ${sesjiDop(ZC.n)} jest najdalej od prawdy, ale to błąd losowy małej próby — przy kolejnej próbie poleci gdzie indziej.`,
    samples: { correct: [ZB.id], wrong: [ZC.id] },
  },
  {
    kind: 'liczbowe',
    id: '5.2-z4',
    title: 'Obciążenie kanału beta',
    prompt: `Kanał beta ma skład ${shareText(SHARES_BETA)} (słaby / średni / mocny sprzęt). Średni czas klatki klas w Arenie: ${CLASS_MS.map((v) => fmtInt(v)).join(' / ')} ms. Prawda dla całej Stacji: ${ms(TRUTH.ms)}.\n\n**Jakie jest obciążenie oszacowania średniego czasu klatki z prób z kanału beta?** Podaj w ms, ze znakiem.`,
    answer: SHIFT_MS,
    tolerance: 0.02,
    unit: 'ms',
    answerText: msSigned(SHIFT_MS),
    mistakes: [
      { value: -SHIFT_MS, message: 'Odjąłeś w odwrotnej kolejności. Obciążenie = środek wyników − prawda; ujemne znaczy, że oszacowania są za niskie.' },
      { value: r2(BETA.ms), tolerance: 0.05, message: 'To środek wyników z kanału beta. Obciążenie to jego odległość od prawdy.' },
    ],
    solution: [
      'Środek wyników z beta = średnia ważona czasów klas z wagami równymi udziałom w becie.',
      `${productsMs(SHARES_BETA)}.`,
      `Środek wyników: ${sumMs(SHARES_BETA)} = ${fmtFixed(BETA.ms, 2)} ms.`,
      `Obciążenie = środek wyników − prawda = ${fmtFixed(BETA.ms, 2)} − ${fmtFixed(TRUTH.ms, 2)} = ${fmtFixed(SHIFT_MS, 2)} ms.`,
    ],
    hints: [
      'Policz najpierw środek wyników z beta jako średnią ważoną: udział klasy × czas klasy, zsumowane.',
      `${productsMs(SHARES_BETA)}. Dodaj iloczyny i porównaj sumę z prawdą.`,
      `${productsMs(SHARES_BETA)}; razem ${sumMs(SHARES_BETA)} = ${fmtFixed(BETA.ms, 2)} ms. Obciążenie: ${fmtFixed(BETA.ms, 2)} − ${fmtFixed(TRUTH.ms, 2)} = ${fmtFixed(SHIFT_MS, 2)} ms.`,
    ],
    explanation: `Obciążenie wynika tylko ze składu źródła i czasów klas — nie ma w nim liczebności próby ani losowania. Dlatego próby po ${sesjiDop(DAILY)} i po ${sesjiDop(BIG)} z beta mają to samo obciążenie.`,
    samples: { correct: fmtFixed(SHIFT_MS, 2), wrong: fmtFixed(-SHIFT_MS, 2) },
  },
  {
    kind: 'znajdz-blad',
    id: '5.2-z5',
    title: 'Wąski zakres z beta',
    prompt: 'Wskaż błędne fragmenty wniosku.',
    context: 'Analityk pisze w raporcie wydajności:',
    segments: [
      { id: 's1', text: `Zebraliśmy ${sesji(Z5.n)} z kanału beta,`, isError: false, why: 'To opis danych. Sama liczba sesji nie jest błędem.' },
      { id: 's2', text: `błąd standardowy średniego czasu klatki to ${ms(SE5)},`, isError: false, why: `Rachunek się zgadza: ${fmtFixed(BETA.sd, 2)} / pierwiastek z ${fmtInt(Z5.n)} ≈ ${ms(SE5)}. To poprawny rozrzut wyników wokół środka wyników z beta.` },
      { id: 's3', text: `więc prawdziwy średni czas klatki w Arenie leży między ${fmtFixed(LO5, 2)} a ${ms(HI5)},`, isError: true, why: `Zasięg błędu (19 z 20), czyli ± ${RANGE_TXT}, obejmuje tylko błąd losowy. Środek wyników z beta jest przesunięty o ${msSigned(SHIFT_MS)}, więc prawda (${ms(TRUTH.ms)}) leży daleko poza tym zakresem.` },
      { id: 's4', text: `i możemy ogłosić, że Arena mieści się w budżecie ${fmtInt(Z5.budget)} ms.`, isError: true, why: `Wniosek o całej Stacji z obciążonego źródła. Prawda to ${ms(TRUTH.ms)} — ponad budżetem ${fmtInt(Z5.budget)} ms.` },
    ],
    correctReasoning: `${sesji(Z5.n)} z beta daje bardzo dokładny wynik dla kanału beta: ok. ${ms(BETA.ms)} ± ${ms(RANGE_K * SE5)}. O całej Stacji ten wynik nie mówi wiele, bo beta ma inny skład sprzętu. Żeby ocenić budżet, trzeba losować sesje z całej Stacji albo przeważyć wynik beta składem sprzętu całej Stacji.`,
    hints: [
      'Który fragment mówi o kanale beta, a który o całej Stacji?',
      'Błąd standardowy opisuje rozrzut wokół środka wyników. Czy ten środek to prawda dla całej Stacji?',
      `Pierwszy i drugi fragment są prawdziwe dla beta. Trzeci przenosi zakres z beta na całą Stację, choć środek beta jest przesunięty o ${msSigned(SHIFT_MS)}; czwarty buduje na nim decyzję — prawda ${ms(TRUTH.ms)} przekracza budżet ${fmtInt(Z5.budget)} ms.`,
    ],
    explanation: `Błędne są fragmenty trzeci i czwarty: zakres z błędu losowego nie obejmuje przesunięcia, a wniosek o całej Stacji pochodzi z obciążonego źródła. Drugi fragment jest prawdziwy jako rozrzut wokół środka wyników z beta.`,
    samples: { correct: ['s3', 's4'], wrong: ['s2'] },
  },
];

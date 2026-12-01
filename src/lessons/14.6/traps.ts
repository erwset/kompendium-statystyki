import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, LiveFormula, Trap } from '../../engine/types';
import {
  ARPU, CHEAP_PACK, LEVEL_ALPHA, MEAN_A, MEAN_B, NEW_CHEAP, PAYERS_A, SHARE_A, SHARE_B, STREAM_TRAP, TRAP2_PAYERS_B, TRAP2_TOTAL_B, WHALE,
  addWhale, arppuOf, arpuOf, meanTest, stepGroupA, stepGroupB, type Group,
} from './model';
import { decompRange, fmtArppu, fmtArpu, fmtPv, fmtSharePct, partOf, sceneDecomp, sceneHist } from './scene';

const r3 = (x: number): number => Math.round(x * 1000) / 1000;

// ───────────────────────── 1: ta sama średnia ─────────────────────────
interface T1 { shareB: number; meanB: number }
const T1_SHARE_MIN = 0.02, T1_SHARE_MAX = 0.08;
const T1_RANGE = decompRange([{ share: T1_SHARE_MAX, arppu: ARPU / T1_SHARE_MIN }]);
export const trap1Demo: Demo<T1> = {
  params: [
    { id: 'shareB', label: 'Odsetek płacących po', kind: 'slider', default: 0.05, min: T1_SHARE_MIN, max: T1_SHARE_MAX, step: 0.005, format: (v) => fmtPct(v, 1) },
    { id: 'match', label: 'Kwota dopasowana, by średnia stała', kind: 'toggle', default: true },
  ],
  init: (env) => {
    const shareB = Number(env.params.shareB);
    return { shareB, meanB: env.params.match === true ? ARPU / shareB : MEAN_A };
  },
  view: (s) => sceneDecomp({ a: { share: SHARE_A, arppu: MEAN_A }, b: { share: s.shareB, arppu: s.meanB }, ...T1_RANGE }, 'Pole prostokąta = przychód na gracza. Niebieski: przed, pomarańczowy: po.'),
  formulas: (s): LiveFormula[] => {
    const rs = r3(s.shareB / SHARE_A), rm = r3(s.meanB / MEAN_A);
    return [{ result: { label: 'iloraz przychodów', value: rs * rm, text: fmtFixed(rs * rm, 2) }, expr: [{ label: 'iloraz odsetków', value: rs, text: fmtFixed(rs, 3), tag: 'rozbicie-b' }, '×', { label: 'iloraz średnich na płacącego', value: rm, text: fmtFixed(rm, 3), tag: 'rozbicie-b' }] }];
  },
  readouts: (s) => [
    { label: 'przychód na gracza po', text: `${fmtArpu(s.shareB * s.meanB)} zł`, strong: true },
    { label: 'średnia na płacącego po', text: `${fmtArppu(s.meanB)} zł` },
  ],
};

// ───────────────────────── 2: test t i wieloryb ─────────────────────────
interface T2 { a: Group; b: Group; side: string; p: number }
export const trap2Demo: Demo<T2> = {
  params: [{ id: 'whale', label: `Wieloryb (jedna wpłata ${fmtInt(WHALE)} zł)`, kind: 'choice', default: 'brak', options: [{ value: 'brak', label: 'brak' }, { value: 'przed', label: 'w grupie „przed”' }, { value: 'po', label: 'w grupie „po”' }] }],
  init: (env) => {
    const r = env.rng(STREAM_TRAP), a0 = stepGroupA(r.fork()), b0 = stepGroupB(r.fork(), TRAP2_PAYERS_B, TRAP2_TOTAL_B), side = String(env.params.whale);
    const a = side === 'przed' ? addWhale(a0) : a0, b = side === 'po' ? addWhale(b0) : b0;
    return { a, b, side, p: meanTest(a, b) };
  },
  view: (s) => sceneHist({ a: s.a, b: s.b, scale: [s.a, s.b], whale: s.side === 'brak' ? null : { drop: 1, color: s.side === 'przed' ? 'blue' : 'orange', side: s.side === 'przed' ? 'a' : 'b' } },
    `Test t na przychodzie na gracza: p = ${fmtPv(s.p)}${s.p < LEVEL_ALPHA ? ', „istotne”' : ', „nieistotne”'}.`),
  readouts: (s) => [
    { label: 'przychód na gracza przed', text: `${fmtArpu(arpuOf(s.a))} zł` },
    { label: 'przychód na gracza po', text: `${fmtArpu(arpuOf(s.b))} zł` },
    { label: 'różnica (po − przed)', text: `${fmtArpu(arpuOf(s.b) - arpuOf(s.a))} zł` },
    { label: 'p testu t na przychodzie na gracza', text: fmtPv(s.p), strong: true },
  ],
};

// ───────────────────────── 3: nowi płacący, tani pakiet ─────────────────────────
interface T3 { old: Group; b: Group; cheap: boolean }
export const trap3Demo: Demo<T3> = {
  params: [{ id: 'cheap', label: 'Nowi płacący kupują tylko najtańszy pakiet', kind: 'toggle', default: false }],
  init: (env) => {
    const old = stepGroupA(env.rng(STREAM_TRAP).fork()), cheap = env.params.cheap === true;
    const b: Group = cheap ? { n: old.n, payers: Float64Array.from([...old.payers, ...new Array<number>(NEW_CHEAP).fill(CHEAP_PACK)]) } : old;
    return { old, b, cheap };
  },
  view: (s) => {
    const pa = partOf(s.old), pb = partOf(s.b);
    return sceneDecomp({ a: pa, b: pb, ...decompRange([pa, { share: (PAYERS_A + NEW_CHEAP) / s.old.n, arppu: pa.arppu }]) }, 'Niebieski: przed, pomarańczowy: po. Dotychczasowi płacący wydają po buildzie dokładnie tyle samo.');
  },
  readouts: (s) => [
    { label: 'średnia na płacącego przed', text: `${fmtArppu(arppuOf(s.old))} zł` },
    { label: 'średnia na płacącego po', text: `${fmtArppu(arppuOf(s.b))} zł`, strong: true },
    { label: 'średnia dotychczasowych płacących po', text: `${fmtArppu(arppuOf(s.old))} zł` },
    { label: 'odsetek płacących po', text: fmtSharePct(partOf(s.b).share) },
    { label: 'przychód na gracza przed → po', text: `${fmtArpu(arpuOf(s.old))} → ${fmtArpu(arpuOf(s.b))} zł` },
  ],
};

export const traps: Trap[] = [
  {
    id: 'ta-sama-srednia', title: 'Ta sama średnia, więc nic się nie stało',
    claim: '„Przychód na gracza bez zmian, więc build nie wpłynął na zakupy.”',
    body: `Myśl: średnia streszcza wszystko. Błąd: przychód na gracza to iloczyn dwóch części, odsetka płacących i średniej na płacącego. W krokach odsetek wzrósł ${krotnie(SHARE_B / SHARE_A, 2)}, a kwota spadła do ${fmtFixed(MEAN_B / MEAN_A, 2)} dawnej: ${fmtFixed(SHARE_B / SHARE_A, 2)} × ${fmtFixed(MEAN_B / MEAN_A, 2)} = ${fmtFixed((SHARE_B / SHARE_A) * (MEAN_B / MEAN_A), 2)}. Iloczyn stoi, choć obie części się ruszyły.\n\nZawsze rozbijaj średnią na części i porównuj każdą osobno.`,
    watch: 'Przesuwaj suwak „Odsetek płacących po”. Przy włączonym dopasowaniu kwoty prostokąt zmienia kształt, a pole (przychód na gracza) stoi. Wyłącz dopasowanie: pole rośnie i maleje razem z odsetkiem.',
    demo: trap1Demo,
    fix: { lessonId: '11.12', text: 'Rozkład zmiany metryki na części' },
  },
  {
    id: 'test-t-na-przychodzie', title: 'Test t na przychodzie na gracza',
    claim: '„Test t na przychodzie na gracza dał p = 0,03, więc mamy efekt.”',
    body: `Myśl: próba jest duża, więc średnia ma rozkład normalny i test t działa. Błąd: przy długim ogonie jedna wpłata przesuwa średnią o kilkanaście procent. Wieloryb za ${fmtInt(WHALE)} zł zmienia sumę jednej grupy o ${fmtInt(WHALE)} zł, a do tego mocno podnosi jej rozrzut, więc wynik testu bywa decyzją jednego gracza.\n\nW pokazie grupa „po” naprawdę wydaje więcej (${fmtInt(TRAP2_PAYERS_B)} płacących po ${fmtNum(TRAP2_TOTAL_B / TRAP2_PAYERS_B)} zł). Patrz, co z p robi jeden gracz. Przy jeszcze dłuższym ogonie (prawo potęgowe, rozkład Pareto) średnia nie uspokaja się nawet przy ogromnych próbach. Bezpieczniej: model dwuczęściowy, średnia winsoryzowana (kwoty powyżej progu ustalonego przed testem zastąpione progiem) albo bootstrap z przedziałem.`,
    watch: 'Wybierz wieloryba „w grupie „przed””: różnica średnich topnieje, a p rośnie z kilku setnych do prawie połowy (przy ziarnie domyślnym przeskakuje przez 0,05). Wybierz „w grupie „po””: różnica rośnie o połowę, ale p prawie stoi, bo razem z różnicą rośnie rozrzut.',
    demo: trap2Demo,
    fix: { lessonId: '1.3', text: 'Odporność: mediana i średnia ucinana' },
  },
  {
    id: 'tylko-placacy', title: 'Zera to szum, liczmy tylko płacących',
    claim: '„Zera to szum. Porównajmy kwoty płacących i po sprawie.”',
    body: `Myśl: analizujemy kwoty płacących, a reszta nie ma znaczenia. Błąd: jeśli build zmienił, KTO płaci (przybyło drobnych kupujących), średnia na płacącego spada, choć nikt nie wydaje mniej. Porównanie kwot płacących przed i po to porównanie różnych grup ludzi.\n\nW pokazie ${fmtInt(PAYERS_A)} dotychczasowych płacących wydaje dokładnie tyle samo, a dochodzi ${fmtInt(NEW_CHEAP)} nowych, każdy po ${fmtInt(CHEAP_PACK)} zł. Średnia na płacącego = (${fmtInt(Math.round(PAYERS_A * MEAN_A))} + ${fmtInt(NEW_CHEAP)} × ${fmtInt(CHEAP_PACK)}) / ${fmtInt(PAYERS_A + NEW_CHEAP)} = ${fmtArppu((PAYERS_A * MEAN_A + NEW_CHEAP * CHEAP_PACK) / (PAYERS_A + NEW_CHEAP))} zł, choć przychód na gracza wzrósł. Spadek średniej na płacącego trzeba czytać razem z odsetkiem płacących.`,
    watch: 'Włącz „Nowi płacący kupują tylko najtańszy pakiet”: prostokąt „po” robi się szerszy i niższy, średnia na płacącego spada, a średnia dotychczasowych płacących stoi.',
    demo: trap3Demo,
    fix: { lessonId: '1.14', text: 'Paradoks Simpsona: zmiana składu' },
  },
];

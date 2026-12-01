/**
 * Lekcja 1.14 — pułapki (sceny płaskie, kamera ortograficzna):
 *   1. „Odsetki są bezpieczne” — odsetek sesji z awarią: w każdej klasie mniej, razem prawie dwa razy więcej.
 *   2. „Rozbijmy na wszystko” — te same 400 sesji (szum losowy) w 84 drobnych warstwach: różnice to głównie szum.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import { median } from '../../stats/describe';
import type { ActorSpec, BlockItem, CameraSpec, Demo, Env, LabelItem, LiveFormula, Readout, Trap } from '../../engine/types';
import { CRASH, FINE, FINE_TYPICAL, IMPROVE, N_AFTER, N_BEFORE, STREAM_TRAP2, fineStrata, type FineStrata } from './model';
import { T, sesji } from './scene';

const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0.3, 0], viewHeight: 11.6, viewWidth: 21.4 };
const p1 = (x: number): string => fmtPct(x, 1);
const warstw = (n: number): string => fmtCount(n, 'warstwa', 'warstwy', 'warstw');
const FINE_ALL = FINE.klasy * FINE.pory * FINE.dni;

// ───────────────────────────── pułapka 1: odsetki ─────────────────────────────

const crashes = (n: number, r: number): number => Math.round(n * r);
const B = CRASH.before;
const A = CRASH.after;
const totB = { n: B.nW + B.nS, k: crashes(B.nW, B.rW) + crashes(B.nS, B.rS) };
const totA = { n: A.nW + A.nS, k: crashes(A.nW, A.rW) + crashes(A.nS, A.rS) };

const BAR = { scale: 42, w: 1.1, y0: -2.6 };

function crashView(): ReturnType<Demo<null>['view']> {
  const groups = [
    { key: 'slaby', name: 'słaby', x: -6.5, b: B.rW, a: A.rW, nb: B.nW, na: A.nW },
    { key: 'mocny', name: 'mocny', x: 0, b: B.rS, a: A.rS, nb: B.nS, na: A.nS },
    { key: 'razem', name: 'razem', x: 6.5, b: totB.k / totB.n, a: totA.k / totA.n, nb: totB.n, na: totA.n },
  ];
  const items: BlockItem[] = [];
  const labels: LabelItem[] = [];
  for (const g of groups) {
    for (const [p, r, n] of [
      ['przed', g.b, g.nb],
      ['po', g.a, g.na],
    ] as const) {
      const h = r * BAR.scale;
      const x = g.x + (p === 'przed' ? -0.7 : 0.7);
      items.push({ key: `${g.key}-${p}`, pos: [x, BAR.y0 + h / 2, 0], size: [BAR.w, h, 0.3], color: p === 'przed' ? 'blue' : 'orange', tags: [g.key, p], info: `${g.name}, ${p}: ${p1(r)} z ${sesji(n)}` });
      labels.push({ key: `${g.key}-${p}`, pos: [x, BAR.y0 + h + 0.35, 0], text: p1(r), style: g.key === 'razem' ? 'value' : 'normal', tags: [g.key] });
    }
    labels.push({ key: `${g.key}-nazwa`, pos: [g.x, BAR.y0 - 0.45, 0], text: g.name, style: 'title', anchor: 'top', keepLit: true });
    labels.push({ key: `${g.key}-n`, pos: [g.x, BAR.y0 - 1.15, 0], text: `${fmtInt(g.nb)} → ${fmtInt(g.na)} sesji`, style: 'muted', anchor: 'top' });
  }
  labels.push({ key: 'legenda', pos: [-10.2, 4.9, 0], text: 'odsetek sesji z awarią: niebieski — przed, pomarańczowy — po', style: 'muted', anchor: 'left' });
  const actors: ActorSpec[] = [
    { kind: 'lines', id: 'podstawa', series: [{ key: 'os', points: [[-9.6, BAR.y0, 0], [9.6, BAR.y0, 0]], color: 'ink', width: 1.5 }] },
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: FLAT, actors, caption: 'W każdej klasie sprzętu odsetek awarii po wdrożeniu jest niższy, a razem — wyższy.' };
}

function crashFormula(p: 'przed' | 'po'): LiveFormula {
  const g = p === 'przed' ? B : A;
  const t = p === 'przed' ? totB : totA;
  const kW = crashes(g.nW, g.rW);
  const kS = crashes(g.nS, g.rS);
  return {
    result: T(`odsetek awarii razem ${p}`, t.k / t.n, p1(t.k / t.n), 'razem'),
    expr: ['(', T(`awarie na słabym sprzęcie ${p}`, kW, fmtInt(kW), 'slaby'), '+', T(`awarie na mocnym sprzęcie ${p}`, kS, fmtInt(kS), 'mocny'), ')', '/', T(`wszystkie sesje ${p}`, t.n, fmtInt(t.n))],
    note: `Awarie w klasach: ${fmtInt(g.nW)} × ${fmtNum(g.rW, 3)} = ${fmtInt(kW)} i ${fmtInt(g.nS)} × ${fmtNum(g.rS, 3)} = ${fmtInt(kS)}.`,
  };
}

const trapRates: Trap = {
  id: '1.14-t1',
  title: 'Odsetki są bezpieczne',
  claim: '„Paradoks dotyczy średnich czasu klatki. Odsetek awarii to zwykłe liczenie — tu nic takiego się nie zdarzy.”',
  body: `Odsetek to też średnia: średnia z zer i jedynek, gdzie 1 to sesja z awarią ([[odsetek]], lekcja 0.2). Odsetek całości jest więc średnią ważoną odsetków w klasach, z udziałami klas jako wagami — tak samo jak czas klatki.\n\nPrzed wdrożeniem: ${fmtInt(B.nW)} sesji na słabym sprzęcie (${p1(B.rW)} awarii) i ${fmtInt(B.nS)} na mocnym (${p1(B.rS)}) — razem ${fmtInt(totB.k)} awarii na ${fmtInt(totB.n)} sesji, ${p1(totB.k / totB.n)}. Po: ${fmtInt(A.nW)} słabych (${p1(A.rW)}) i ${fmtInt(A.nS)} mocnych (${p1(A.rS)}) — ${fmtInt(totA.k)} na ${fmtInt(totA.n)}, ${p1(totA.k / totA.n)}. W każdej klasie awarii jest mniej, a razem ${krotnie(totA.k / totA.n / (totB.k / totB.n))} więcej.`,
  watch: 'Porównaj parę słupków w każdej klasie z parą „razem”. Potem sprawdź pod słupkami, jak zmieniła się liczba sesji w klasach.',
  demo: {
    params: [],
    init: () => null,
    view: () => crashView(),
    formulas: () => [crashFormula('przed'), crashFormula('po')],
    readouts: () => [
      { label: 'słaby sprzęt: przed → po', text: `${p1(B.rW)} → ${p1(A.rW)}`, tag: 'slaby' },
      { label: 'mocny sprzęt: przed → po', text: `${p1(B.rS)} → ${p1(A.rS)}`, tag: 'mocny' },
      { label: 'razem: przed → po', text: `${p1(totB.k / totB.n)} → ${p1(totA.k / totA.n)}`, tag: 'razem', strong: true },
    ],
  },
  fix: { lessonId: '2.5', text: 'Prawdopodobieństwo całkowite: szansa ogólna jako suma „udział grupy × szansa w grupie”' },
};

// ───────────────────────────── pułapka 2: za drobne warstwy ─────────────────────────────

interface FineState {
  split: 'sprzet' | 'wszystko';
  f: FineStrata;
}

const DIFF = { min: -8, max: 8, bin: 0.5, x0: -9, x1: 9, y0: -3.2, pitch: 0.3 };
const dx = (v: number): number => DIFF.x0 + ((v - DIFF.min) / (DIFF.max - DIFF.min)) * (DIFF.x1 - DIFF.x0);
const worse = (f: FineStrata): number => f.diffs.filter((d) => d > 0).length;

function fineInit(env: Env): FineState {
  const split = env.params.rozbicie === 'sprzet' ? 'sprzet' : 'wszystko';
  return { split, f: fineStrata(env.rng(STREAM_TRAP2), split) };
}

function fineView(s: FineState): ReturnType<Demo<FineState>['view']> {
  const bins = Math.round((DIFF.max - DIFF.min) / DIFF.bin);
  const fill = new Array<number>(bins).fill(0);
  const bw = (DIFF.x1 - DIFF.x0) / bins;
  const items: BlockItem[] = s.f.diffs.map((d, k) => {
    const b = Math.min(bins - 1, Math.max(0, Math.floor((d - DIFF.min) / DIFF.bin)));
    const h = fill[b]++;
    const [nb, na] = s.f.sizes[k];
    return {
      key: `w${k}`,
      pos: [DIFF.x0 + (b + 0.5) * bw, DIFF.y0 + (h + 0.5) * DIFF.pitch, 0],
      size: [bw * 0.85, DIFF.pitch * 0.85, 0.3],
      color: d > 0 ? 'accent' : 'neutral',
      tags: [d > 0 ? 'gorzej' : 'lepiej'],
      info: `warstwa: ${fmtInt(nb)} przed, ${fmtInt(na)} po, różnica ${fmtFixed(d, 1)} ms`,
    };
  });
  const top = DIFF.y0 + Math.max(4, ...fill) * DIFF.pitch + 0.3;
  const ticks = [-8, -4, 0, 4, 8];
  const n = s.f.diffs.length;
  const labels: LabelItem[] = [
    { key: 'zero', pos: [dx(0) + 0.15, top + 0.2, 0], text: 'zero: bez zmiany', style: 'muted', anchor: 'left' },
    { key: 'prawda', pos: [dx(-IMPROVE) - 0.15, top + 0.2, 0], text: `prawdziwa zmiana ${fmtFixed(-IMPROVE, 1)} ms`, style: 'normal', anchor: 'right', color: 'blue' },
    { key: 'tytul', pos: [DIFF.x0 - 0.3, 5.1, 0], text: `różnica średnich po − przed w ${n === 1 ? 'warstwie' : 'warstwach'} z sesjami przed i po: ${fmtInt(n)}`, style: 'title', anchor: 'left', keepLit: true },
  ];
  return {
    camera: FLAT,
    actors: [
      { kind: 'axis', id: 'os', from: [DIFF.x0, DIFF.y0, 0], to: [DIFF.x1, DIFF.y0, 0], ticks: ticks.map((v) => ({ t: (v - DIFF.min) / (DIFF.max - DIFF.min), label: fmtInt(v) })), title: 'różnica czasu klatki w warstwie (ms)' },
      { kind: 'blocks', id: 'warstwy', shape: 'box', items },
      {
        kind: 'lines',
        id: 'linie',
        series: [
          { key: 'zero', points: [[dx(0), DIFF.y0, 0.2], [dx(0), top, 0.2]], color: 'ink', width: 2, dashed: true },
          { key: 'prawda', points: [[dx(-IMPROVE), DIFF.y0, 0.2], [dx(-IMPROVE), top, 0.2]], color: 'blue', width: 2.5 },
        ],
      },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    caption: 'Każdy klocek to jedna warstwa. Na prawo od zera — warstwy, w których po wdrożeniu wyszło gorzej (klocki wyróżnione).',
  };
}

function fineReadouts(s: FineState): Readout[] {
  const n = s.f.diffs.length;
  const w = worse(s.f);
  return [
    { label: 'warstw w rozbiciu', text: fmtInt(s.f.strata), value: s.f.strata },
    { label: 'warstw z sesjami przed i po', text: fmtInt(n), value: n },
    { label: 'pokazuje pogorszenie', text: `${fmtInt(w)} z ${fmtInt(n)} (${fmtPct(n > 0 ? w / n : 0)})`, tag: 'gorzej', strong: true },
    { label: 'typowa liczba sesji w warstwie (mediana przed / po)', text: `${fmtNum(median(s.f.sizes.map((x) => x[0])), 1)} / ${fmtNum(median(s.f.sizes.map((x) => x[1])), 1)}` },
  ];
}

const trapFine: Trap = {
  id: '1.14-t2',
  title: 'Rozbijmy na wszystko naraz',
  claim: '„Skoro jedno rozbicie pokazało prawdę, rozbijmy na wszystko: sprzęt × pora dnia × dzień tygodnia. Więcej rozbić — więcej prawdy.”',
  body: `Każde rozbicie zmniejsza liczbę sesji w warstwie. Przy ${FINE.klasy} × ${FINE.pory} × ${FINE.dni} = ${FINE_ALL} warstwach z tych samych ${fmtInt(N_BEFORE + N_AFTER)} sesji w warstwie zostaje po kilka sesji przed i po. Średnia z kilku sesji skacze o parę milisekund, więc różnica w warstwie to głównie [[szum]]. Prawdziwa zmiana wynosi ${fmtFixed(-IMPROVE, 1)} ms w każdej warstwie, a mimo to „pogorszenie” pokazuje zwykle od ${fmtPct(FINE_TYPICAL[0])} do ${fmtPct(FINE_TYPICAL[1])} warstw.\n\nWarstwuj po zmiennych, które zmieniły skład między okresami i wpływają na wynik — tu po klasie sprzętu. Pora dnia i dzień tygodnia nie zmieniły tu niczego, więc rozbicie po nich tylko dzieli dane na okruchy. Które zmienne kontrolować, a których nie, mówi lekcja 11.5.`,
  watch: 'Przełącz „Rozbicie” na „tylko sprzęt”: dwa klocki stoją przy prawdziwej zmianie. Wróć do „wszystko naraz” i policz wyróżnione klocki na prawo od zera.',
  demo: {
    params: [
      {
        id: 'rozbicie',
        label: 'Rozbicie',
        kind: 'choice',
        default: 'wszystko',
        options: [
          { value: 'sprzet', label: `tylko sprzęt (${warstw(FINE.klasy)})` },
          { value: 'wszystko', label: `wszystko naraz (${warstw(FINE_ALL)})` },
        ],
      },
    ],
    init: fineInit,
    view: fineView,
    readouts: fineReadouts,
    intro: 'Szum jest tu losowy: zmień ziarno, żeby zobaczyć, jak bardzo skacze liczba warstw z „pogorszeniem”.',
  },
  fix: { lessonId: '11.11', text: 'Wyrównywanie składu: porównanie przy tym samym składzie dla wielu warstw' },
};

export const traps: Trap[] = [trapRates, trapFine];

/**
 * Lekcja 5.22 — pułapki: zero w próbie, błąd „po zdarzeniach” przy próbie sesji, szkic liczony na podpróbce.
 */
import { axisTicks } from '../../engine/scales';
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Demo, LineSeries, SceneSpec, Trap } from '../../engine/types';
import { normalSf, sampleBinomial } from '../../stats/dist';
import {
  CLUSTER_M, P, SIMS, STREAM_TRAP, TRUE_ERRORS, WEIGHT, accuracy, clusters, drawGroups, estimate, exactZeroBound, playerChance,
  ruleOfThreeBound, seEvents, seEventsTrue, seGroups, seGroupsTrue, zeroChance,
} from './model';

/** Przykład z treści pułapek (= ustawienia domyślne pokazów). */
const Z_EXAMPLE = 100, B_EXAMPLE = 50;
/** Prawdziwy błąd próby sesji / błąd próby zdarzeń i odsetek zakresów „po zdarzeniach” z prawdą (rachunek z dzwonu). */
const RATIO = seGroupsTrue(clusters(TRUE_ERRORS, CLUSTER_M), P) / seEventsTrue(TRUE_ERRORS, P);
const NAIVE_COVER = 1 - 2 * normalSf(2 / RATIO);

const TCAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 10, viewWidth: 15 };
const AX0 = -5, AX1 = 6.5, AY0 = -3.4, AY1 = 3.4;
const P_TEXT = fmtNum(P, 2), PCT = fmtPct(P);
const lin = (v: number, lo: number, hi: number, a: number, b: number): number => a + ((Math.min(Math.max(v, lo), hi) - lo) / (hi - lo)) * (b - a);

// ── 1. Zero w próbie ──
const ZMAX = 300;
interface ZeroState { total: number }
const zx = (t: number): number => lin(t, 0, ZMAX, AX0, AX1), zy = (q: number): number => lin(q, 0, 1, AY0, AY1);
const zeroDemo: Demo<ZeroState> = {
  params: [{ id: 'total', label: 'Prawdziwa liczba shader_crash w bazie', kind: 'slider', default: Z_EXAMPLE, min: 0, max: ZMAX, step: 10, format: (v) => fmtInt(v) }],
  init: (env) => ({ total: Number(env.params.total) }),
  view: (s): SceneSpec => {
    const q = zeroChance(s.total, P), rule = ruleOfThreeBound(P);
    const curve: LineSeries = { key: 'c', points: Array.from({ length: 61 }, (_, i) => [zx((i * ZMAX) / 60), zy(zeroChance((i * ZMAX) / 60, P)), 0] as [number, number, number]), color: 'blue', width: 3 };
    return { camera: TCAM, caption: 'Krzywa: szansa, że podpróbka 2% nie złapie ani jednego zdarzenia.', actors: [
      { kind: 'axis', id: 'ox', from: [AX0, AY0, 0], to: [AX1, AY0, 0], ticks: axisTicks([0, ZMAX], 6, fmtInt), title: 'prawdziwa liczba shader_crash w bazie' },
      { kind: 'axis', id: 'oy', from: [AX0, AY0, 0], to: [AX0, AY1, 0], ticks: axisTicks([0, 1], 4, (v) => fmtPct(v)), tickDir: [-1, 0, 0], title: 'szansa zera w podpróbce' },
      { kind: 'lines', id: 'krzywa', series: [curve,
        { key: 'r', points: [[zx(rule), AY0, 0.1], [zx(rule), zy(0.6), 0.1]], color: 'accent', width: 2, dashed: true },
        { key: 'h', points: [[AX0, zy(0.05), 0.1], [AX1, zy(0.05), 0.1]], color: 'accent', width: 2, dashed: true }] },
      { kind: 'blocks', id: 'punkt', shape: 'sphere', items: [{ key: 'p', pos: [zx(s.total), zy(q), 0.2], size: 0.3, color: 'orange', info: `szansa zera ${fmtPct(q)}` }] },
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'p', pos: [zx(s.total) + (s.total > ZMAX / 2 ? -0.3 : 0.3), zy(q) + (q > 0.7 ? -0.45 : 0.35), 0.2], text: `zero w ${fmtPct(q)} podpróbek`, style: 'value', color: 'orange', anchor: s.total > ZMAX / 2 ? 'right' : 'left' },
        { key: 'r', pos: [zx(rule) + 0.15, zy(0.6) + 0.3, 0.2], text: `reguła trzech: 3 / ${P_TEXT} = ${fmtInt(rule)}`, color: 'accent', anchor: 'left' },
      ] },
    ] };
  },
  formulas: (s) => [{ result: { label: 'szansa zera w próbie', value: zeroChance(s.total, P), text: fmtPct(zeroChance(s.total, P)) },
    expr: [{ label: '(1 − szansa wylosowania)', value: 1 - P, text: fmtNum(1 - P, 2) }, 'do potęgi', { label: 'prawdziwa liczba zdarzeń', value: s.total, text: fmtInt(s.total) }] }],
  readouts: (s) => [{ label: 'szansa, że podpróbka nie złapie żadnego', text: fmtPct(zeroChance(s.total, P)), value: zeroChance(s.total, P), strong: true }],
};

// ── 2. Błąd „po zdarzeniach” przy próbie sesji ──
interface CoverState { est: number[]; seE: number[]; seS: number[] }
const SHOW = 40, CX0 = 5_000, CX1 = 13_000;
const cx = (v: number): number => lin(v, CX0, CX1, AX0, AX1);
const coverOf = (s: CoverState, sess: boolean): number =>
  s.est.reduce((a, e, i) => a + (Math.abs(e - TRUE_ERRORS) <= accuracy(sess ? s.seS[i] : s.seE[i]) ? 1 : 0), 0);
const coverDemo: Demo<CoverState> = {
  params: [{ id: 'wzor', label: 'Wzór po sesjach', help: 'Wyłączone: błąd liczony tak, jakby losowano zdarzenia.', kind: 'toggle', default: false }],
  init: (env) => {
    const rng = env.rng(STREAM_TRAP), c = clusters(TRUE_ERRORS, CLUSTER_M), out: CoverState = { est: [], seE: [], seS: [] };
    for (let i = 0; i < SIMS; i++) {
      const g = drawGroups(rng, c, P);
      out.est.push(estimate(g.k, P)); out.seE.push(seEvents(g.k, P)); out.seS.push(seGroups(g.sumSq, P));
    }
    return out;
  },
  view: (s, env): SceneSpec => {
    const sess = env.params.wzor === true, series: LineSeries[] = [], dy = (AY1 - AY0 - 0.6) / SHOW;
    for (let i = 0; i < SHOW; i++) {
      const acc = accuracy(sess ? s.seS[i] : s.seE[i]), hit = Math.abs(s.est[i] - TRUE_ERRORS) <= acc, y = AY0 + 0.3 + i * dy;
      series.push({ key: `z${i}`, points: [[cx(s.est[i] - acc), y, 0], [cx(s.est[i] + acc), y, 0]], color: hit ? 'orange' : 'muted', width: 2, tags: [hit ? 'trafia' : 'chybia'] });
    }
    const xt = cx(TRUE_ERRORS);
    return { camera: TCAM, caption: `Pierwsze ${fmtInt(SHOW)} z ${fmtInt(SIMS)} podpróbek sesji. Pomarańczowe zakresy obejmują prawdę, szare chybiają.`, actors: [
      { kind: 'axis', id: 'ox', from: [AX0, AY0, 0], to: [AX1, AY0, 0], ticks: axisTicks([CX0, CX1], 5, fmtInt), title: 'liczba błędów renderowania w miesiącu' },
      { kind: 'lines', id: 'zakresy', series },
      { kind: 'lines', id: 'prawda', series: [{ key: 't', points: [[xt, AY0, 0.2], [xt, AY1, 0.2]], color: 'ink', width: 2, dashed: true }] },
      { kind: 'labels', id: 'podpisy', items: [{ key: 't', pos: [xt, AY1 + 0.2, 0.2], text: `prawda: ${fmtInt(TRUE_ERRORS)}`, color: 'ink', anchor: 'bottom' }] },
    ] };
  },
  formulas: (s, env) => {
    const c = coverOf(s, env.params.wzor === true);
    return [{ result: { label: 'odsetek zakresów z prawdą', value: c / SIMS, text: fmtPct(c / SIMS, 1) },
      expr: [{ label: 'zakresy obejmujące prawdę', value: c, text: fmtInt(c) }, '/', { label: 'liczba podpróbek', value: SIMS, text: fmtInt(SIMS) }] }];
  },
  readouts: (s, env) => [{ label: 'prawda w zakresie', text: `${fmtInt(coverOf(s, env.params.wzor === true))} z ${fmtInt(SIMS)} podpróbek`, value: coverOf(s, env.params.wzor === true), strong: true }],
};

// ── 3. Szkic na podpróbce ──
interface SketchState { b: number; users: number; inSub: number }
const PER_PLAYER = [1, 2, 5, 10, 20, 50], SX1 = 12_000;
const sx = (v: number): number => lin(v, 0, SX1, AX0, AX1);
const chance3 = (b: number): number => Math.round(playerChance(b) * 1000) / 1000;
const sketchDemo: Demo<SketchState> = {
  params: [{ id: 'b', label: 'Błędów na gracza z błędem', kind: 'slider', default: B_EXAMPLE, values: PER_PLAYER, format: (v) => fmtInt(v) }],
  init: (env) => {
    const b = Number(env.params.b), users = TRUE_ERRORS / b;
    return { b, users, inSub: sampleBinomial(env.rng(STREAM_TRAP), users, playerChance(b)) };
  },
  view: (s): SceneSpec => {
    const scaled = s.inSub * WEIGHT;
    const bar = (key: string, v: number, y: number, color: 'blue' | 'orange'): BlockItem => {
      const w = Math.max(0.02, sx(v) - AX0);
      return { key, pos: [AX0 + w / 2, y, 0], size: [w, 1, 0.2], color, info: fmtInt(v) };
    };
    const actors: ActorSpec[] = [
      { kind: 'axis', id: 'ox', from: [AX0, AY0, 0], to: [AX1, AY0, 0], ticks: axisTicks([0, SX1], 6, fmtInt), title: 'liczba unikalnych graczy z błędem' },
      { kind: 'blocks', id: 'slupki', shape: 'box', items: [bar('u', s.users, 1.6, 'blue'), bar('s', scaled, -1.4, 'orange')] },
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'u0', pos: [AX0, 2.6, 0.2], text: 'naprawdę (szkic na pełnej tabeli)', style: 'title', anchor: 'left' },
        { key: 's0', pos: [AX0, -0.4, 0.2], text: `szkic na podpróbce × ${fmtInt(WEIGHT)} (w tym losowaniu)`, style: 'title', anchor: 'left' },
        { key: 'u1', pos: [Math.min(sx(s.users), AX1 - 1.2) + 0.2, 1.6, 0.2], text: fmtInt(s.users), style: 'value', color: 'blue', anchor: 'left' },
        { key: 's1', pos: [Math.min(sx(scaled), AX1 - 1.2) + 0.2, -1.4, 0.2], text: fmtInt(scaled), style: 'value', color: 'orange', anchor: 'left' },
      ] },
    ];
    return { camera: TCAM, actors, caption: `Każdy z graczy z błędem ma ich tyle samo (założenie pokazu); razem ${fmtInt(TRUE_ERRORS)} błędów.` };
  },
  formulas: (s) => [
    { result: { label: 'szansa gracza w podpróbce', value: chance3(s.b), text: fmtFixed(chance3(s.b), 3) },
      expr: ['1 −', { label: '(1 − szansa wylosowania)', value: 1 - P, text: fmtNum(1 - P, 2) }, 'do potęgi', { label: 'liczba błędów gracza', value: s.b, text: fmtInt(s.b) }] },
    { result: { label: 'ilu graczy średnio „udaje” jeden prawdziwy gracz', value: WEIGHT * chance3(s.b), text: fmtFixed(WEIGHT * chance3(s.b), 1) },
      expr: [{ label: 'waga', value: WEIGHT, text: fmtInt(WEIGHT) }, '×', { label: 'szansa gracza w podpróbce', value: chance3(s.b), text: fmtFixed(chance3(s.b), 3) }] },
  ],
  readouts: (s) => [
    { label: 'unikalnych graczy naprawdę', text: fmtInt(s.users), value: s.users },
    { label: 'unikalnych w podpróbce (szkic dokładny)', text: fmtInt(s.inSub), value: s.inSub },
    { label: `× ${fmtInt(WEIGHT)}`, text: fmtInt(s.inSub * WEIGHT), value: s.inSub * WEIGHT, strong: true },
    { label: 'wynik / prawda', text: krotnie((s.inSub * WEIGHT) / s.users, 1), value: (s.inSub * WEIGHT) / s.users },
  ],
};

export const traps: Trap[] = [
  {
    id: 'zero', title: 'Zero w próbie to nie zero w bazie',
    claim: `„\`shader_crash\` nie wystąpił w podpróbce, więc problemu nie ma”.`,
    body: `Zero w próbie mówi tylko, że problem jest rzadki. Przy szansie ${PCT} zdarzenie wpada do próby rzadko, więc nawet ${fmtInt(Z_EXAMPLE)} prawdziwych zdarzeń daje zero w ${fmtPct(zeroChance(Z_EXAMPLE, P))} podpróbek (${fmtNum(1 - P, 2)} do potęgi ${fmtInt(Z_EXAMPLE)}). [[reguła trzech|Reguła trzech]] daje granicę: w bazie najpewniej jest mniej niż 3 / ${P_TEXT} = ${fmtInt(ruleOfThreeBound(P))} takich zdarzeń (dokładnie ${fmtInt(exactZeroBound(P))}: tyle, że zero zdarza się jeszcze w 5% podpróbek). Do raportu: „poniżej ${fmtInt(ruleOfThreeBound(P))} w miesiącu”, nie „zero”.`,
    watch: `Przesuwaj prawdziwą liczbę. Przy ${fmtInt(Z_EXAMPLE)} zero wypada w ${fmtPct(zeroChance(Z_EXAMPLE, P))} podpróbek, a krzywa schodzi do 5% dopiero przy przerywanej kresce reguły trzech.`,
    demo: zeroDemo,
    fix: { lessonId: '5.10', text: 'reguła trzech' },
  },
  {
    id: 'po-zdarzeniach', title: 'Błąd liczony po zdarzeniach, gdy losowano sesje',
    claim: '„Błąd standardowy liczby z próby to zawsze √(liczba w próbie × (1 − szansa)) / szansa, niezależnie od tego, co losowano”.',
    body: `Wzór „po zdarzeniach” zakłada, że każde zdarzenie trafiło do próby osobno. Gdy losowano sesje, błędy jednej sesji wchodzą do próby razem, więc oszacowanie skacze bardziej. Wzór po zdarzeniach zaniża [[błąd standardowy]]: w modelu tej lekcji prawdziwy błąd próby sesji jest ${krotnie(RATIO, 1)} większy, więc zakres „± 2 błędy” obejmuje prawdę tylko w ok. ${fmtPct(NAIVE_COVER)} podpróbek zamiast 95% (rachunek z dzwonu: 2 / ${fmtFixed(RATIO, 2)} = ${fmtFixed(2 / Number(RATIO.toFixed(2)), 2)} prawdziwego błędu w każdą stronę; pokaz liczy to z ${fmtInt(SIMS)} podpróbek). Po sesjach liczy się sumę kwadratów liczb błędów w wylosowanych sesjach (krok 5). Ten sam problem przy przedziałach rozwiązuje bootstrap grupowy (lekcja 6.9).`,
    watch: 'Przy wyłączonym przełączniku policz szare zakresy i odczytaj odsetek pod sceną. Włącz „Wzór po sesjach”: zakresy się wydłużają, a odsetek wraca w okolice 95%.',
    demo: coverDemo,
    fix: { lessonId: '5.8', text: 'efekt schematu i próbkowanie grupowe' },
  },
  {
    id: 'szkic-na-probce', title: 'Szkic na podpróbce',
    claim: `„\`APPROX_COUNT_DISTINCT(uzytkownik)\` z podpróbki razy ${fmtInt(WEIGHT)} — szkic jest dokładny, waga też”.`,
    body: `Szkic dokładnie liczy unikalnych graczy, ale tylko w podpróbce. Gracz z wieloma błędami trafia do niej, gdy wpadnie choć jeden jego błąd: przy ${fmtInt(B_EXAMPLE)} błędach z szansą 1 − ${fmtNum(1 - P, 2)} do potęgi ${fmtInt(B_EXAMPLE)} = ${fmtPct(playerChance(B_EXAMPLE))}. A potem liczy się go ${fmtInt(WEIGHT)} razy, więc średnio udaje ok. ${fmtInt(Math.round(WEIGHT * playerChance(B_EXAMPLE)))} graczy. Wynik jest za duży, tym bardziej, im więcej błędów ma typowy gracz. Liczby unikalnych nie da się przeskalować (lekcja 5.21): [[szkic przybliżony]] liczymy na pełnej tabeli.`,
    watch: 'Zmieniaj liczbę błędów na gracza. Przy 1 błędzie wynik jest bliski prawdzie, przy kilkudziesięciu wielokrotnie za duży.',
    demo: sketchDemo,
    fix: { lessonId: '5.21', text: 'co się skaluje z podpróbki, a co nie' },
  },
];

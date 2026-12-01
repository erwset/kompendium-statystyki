/** Lekcja 5.14 — pułapki: stały mnożnik korekty, porównanie drogi przed i po zmianie zapisu. */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, Demo, SceneSpec, Trap } from '../../engine/types';
import { mean } from '../../stats/describe';
import { ANCHOR, ANCHOR_SESSIONS, DENSE, DIGITS_RATIO, MANY, SPARSE, STREAM_TRAP, sessionStats } from './model';
import { CAM_FLAT, histScene } from './scene';

// ───────────────────────────── 1. stały mnożnik ─────────────────────────────

const FIX = 1 / ANCHOR.ratio[SPARSE];
const ratiosCache = new Map<number, number[]>();
/** Iloraz „zmierzona / prawdziwa" przy zapisie co 4 s dla 100 sesji (ziarna z ziarna pokazu). */
export function trapRatios(seed: number): number[] {
  let r = ratiosCache.get(seed);
  if (!r) {
    r = Array.from({ length: MANY }, (_, k) => sessionStats(seed * MANY + k + 1, SPARSE, undefined, false, STREAM_TRAP).ratio);
    if (ratiosCache.size > 8) ratiosCache.clear();
    ratiosCache.set(seed, r);
  }
  return r;
}

const fixDemo: Demo<{ ratios: readonly number[] }> = {
  params: [{ id: 'korekta', label: 'Pomnóż przez stały mnożnik', kind: 'toggle', default: false }],
  init: (env) => ({ ratios: trapRatios(env.seed) }),
  view: (st, env) => {
    const on = env.params.korekta === true;
    const xs = on ? st.ratios.map((r) => r * FIX) : [...st.ratios];
    return histScene(xs, on ? `po korekcie × ${fmtNum(FIX, 2)} (zapis co ${fmtNum(SPARSE)} s)` : `${fmtInt(MANY)} sesji, zapis co ${fmtNum(SPARSE)} s`,
      on ? [{ key: 'jeden', value: 1, text: 'prawda = 1', color: 'blue' }] : [{ key: 'mnoznik', value: ANCHOR.ratio[SPARSE], text: `mnożnik z ${fmtInt(ANCHOR_SESSIONS)} sesji: ${fmtFixed(ANCHOR.ratio[SPARSE], DIGITS_RATIO)}`, color: 'ink' }],
      on ? 'Po korekcie średnia trafia w 1, ale pojedyncze sesje wciąż się rozjeżdżają.' : 'Każdy słupek: ile sesji zachowało taki ułamek prawdziwej drogi.');
  },
  readouts: (st, env) => {
    const on = env.params.korekta === true, xs = on ? st.ratios.map((r) => r * FIX) : st.ratios;
    const lo = Math.min(...xs), hi = Math.max(...xs);
    return [
      { label: on ? 'skorygowana / prawdziwa: najmniej' : 'zmierzona / prawdziwa: najmniej', text: fmtFixed(lo, DIGITS_RATIO), value: lo },
      { label: 'najwięcej', text: fmtFixed(hi, DIGITS_RATIO), value: hi },
      { label: `średnio w tych ${fmtInt(MANY)} sesjach`, text: fmtFixed(mean(xs), DIGITS_RATIO), value: mean(xs), strong: true },
    ];
  },
};

// ───────────────────────────── 2. przed i po zmianie zapisu ─────────────────────────────

export const DAYS = 28, SWITCH_DAY = 15, PER_DAY = 5;
export interface Day { day: number; measured: number; truth: number; interval: number }
const daysCache = new Map<number, Day[]>();
/** Dzienna średnia drogi z PER_DAY sesji; od dnia SWITCH_DAY zapis co 4 s zamiast co 1 s, ruch graczy bez zmian. */
export function trapDays(seed: number): Day[] {
  let d = daysCache.get(seed);
  if (!d) {
    d = Array.from({ length: DAYS }, (_, i) => {
      const interval = i + 1 >= SWITCH_DAY ? SPARSE : DENSE;
      const ss = Array.from({ length: PER_DAY }, (_, k) => sessionStats(seed * 1000 + i * PER_DAY + k + 1, interval, undefined, false, STREAM_TRAP + 1));
      return { day: i + 1, interval, measured: mean(ss.map((x) => x.len)), truth: mean(ss.map((x) => x.trueLen)) };
    });
    if (daysCache.size > 8) daysCache.clear();
    daysCache.set(seed, d);
  }
  return d;
}

const X0 = -7.4, X1 = 9.2, Y0 = -4, H = 7.2, Y_MAX = 800;
function daysScene(days: readonly Day[], showTruth: boolean): SceneSpec {
  const xOf = (d: number): number => X0 + ((d - 0.5) / DAYS) * (X1 - X0), yOf = (v: number): number => Y0 + (v / Y_MAX) * H;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-x', from: [X0, Y0, 0], to: [X1, Y0, 0], ticks: [1, 7, 14, 21, 28].map((d) => ({ t: (d - 0.5) / DAYS, label: fmtInt(d) })), title: 'dzień' },
    { kind: 'axis', id: 'os-y', from: [X0, Y0, 0], to: [X0, Y0 + H, 0], ticks: axisTicks([0, Y_MAX], 4, fmtInt), tickDir: [-1, 0, 0], title: 'średnia droga w sesji [m]' },
    { kind: 'lines', id: 'zmiana', series: [{ key: 'z', points: [[xOf(SWITCH_DAY - 0.5), Y0, 0], [xOf(SWITCH_DAY - 0.5), Y0 + H, 0]], color: 'muted', width: 1, dashed: true }] },
    { kind: 'lines', id: 'dni', series: [
      { key: 'zmierzona', points: days.map((d) => [xOf(d.day), yOf(d.measured), 0.1]), color: 'orange', width: 2, tags: ['zapis'] },
      { key: 'prawda', points: days.map((d) => [xOf(d.day), yOf(d.truth), 0.1]), color: 'blue', width: 2, opacity: showTruth ? 1 : 0, tags: ['prawda'] },
    ] },
    { kind: 'blocks', id: 'punkty', shape: 'sphere', items: days.map((d) => ({ key: d.day, pos: [xOf(d.day), yOf(d.measured), 0.1], size: 0.22, color: 'orange', tags: ['zapis'], info: `dzień ${d.day}: ${fmtNum(d.measured, 0)} m (zapis co ${fmtNum(d.interval)} s)` })) },
    { kind: 'labels', id: 'podpisy', items: [
      { key: 'z', pos: [xOf(SWITCH_DAY - 0.5) + 0.15, Y0 + H + 0.1, 0], text: `od dnia ${fmtInt(SWITCH_DAY)}: zapis co ${fmtNum(SPARSE)} s`, anchor: 'left', style: 'muted' },
      { key: 'p', pos: [X1, yOf(days[DAYS - 1].truth) + 0.45, 0.1], text: 'prawdziwa droga', anchor: 'right', color: 'blue', opacity: showTruth ? 1 : 0 },
      { key: 'm', pos: [X1, yOf(days[DAYS - 1].measured) - 0.5, 0.1], text: 'zmierzona droga', anchor: 'right', color: 'orange' },
    ] },
  ];
  return { camera: CAM_FLAT, actors, caption: `Każdy punkt: średnia z ${fmtInt(PER_DAY)} sesji danego dnia.` };
}

const daysDemo: Demo<{ days: readonly Day[] }> = {
  params: [{ id: 'prawda', label: 'Pokaż prawdziwą drogę', kind: 'toggle', default: false }],
  init: (env) => ({ days: trapDays(env.seed) }),
  view: (st, env) => daysScene(st.days, env.params.prawda === true),
  readouts: (st) => {
    const before = mean(st.days.filter((d) => d.day < SWITCH_DAY).map((d) => d.measured)), after = mean(st.days.filter((d) => d.day >= SWITCH_DAY).map((d) => d.measured));
    const tb = mean(st.days.filter((d) => d.day < SWITCH_DAY).map((d) => d.truth)), ta = mean(st.days.filter((d) => d.day >= SWITCH_DAY).map((d) => d.truth));
    return [
      { label: 'zmierzona: przed / po zmianie', text: `${fmtNum(before, 0)} / ${fmtNum(after, 0)} m`, tag: 'zapis' },
      { label: 'spadek zmierzonej drogi', text: fmtPct(1 - after / before), value: 1 - after / before, strong: true },
      { label: 'prawdziwa: przed / po zmianie', text: `${fmtNum(tb, 0)} / ${fmtNum(ta, 0)} m`, tag: 'prawda' },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'staly-mnoznik',
    title: 'Korekta stałym mnożnikiem',
    claim: `„Wiem, że przy zapisie co ${fmtNum(SPARSE)} s tracimy średnio ${fmtPct(1 - ANCHOR.ratio[SPARSE])} drogi, więc pomnożę każdą drogę przez 1 / ${fmtNum(ANCHOR.ratio[SPARSE], 3)} = ${fmtNum(FIX, 2)}.”`,
    body: `Mnożnik poprawia średnią, ale nie pojedyncze sesje. Iloraz „zmierzona / prawdziwa” zależy od stylu ruchu: sesja pełna zakrętów i ciasnych manewrów traci więcej niż długie proste przejścia, a długie postoje stratę zmniejszają (sprawdź suwakiem „Szansa postoju” w piaskownicy). Po korekcie część sesji wychodzi za krótka, część za długa, a gdy gracze zmienią styl ruchu (np. nowa mapa z ciasnymi przejściami), średni mnożnik też się zmieni i porównania „przed / po” będą skrzywione.`,
    watch: 'Spójrz na rozpiętość histogramu i włącz przełącznik „Pomnóż przez stały mnożnik”: średnia trafia w 1, rozrzut zostaje.',
    demo: fixDemo,
    fix: { lessonId: '12.5', text: 'Miary trajektorii' },
  },
  {
    id: 'przed-po',
    title: 'Porównanie drogi przed i po zmianie zapisu',
    claim: `„Od zmiany zapisu na co ${fmtNum(SPARSE)} s gracze chodzą o ${fmtPct(1 - ANCHOR.sparseOverDense)} mniej. Stacja się nudzi.”`,
    body: `Dzienna średnia drogi spada skokiem dokładnie w dniu zmiany zapisu, choć gracze ruszają się tak samo. Zmiana pomiaru udaje zmianę w świecie. Szereg trzeba przeliczyć jednym sposobem (np. przerzedzić stare dane do nowego odstępu) albo oznaczyć dzień zmiany jako przerwę w danych.`,
    watch: `Patrz na skok przy dniu ${fmtInt(SWITCH_DAY)}, potem włącz „Pokaż prawdziwą drogę”: niebieska linia nie skacze.`,
    demo: daysDemo,
    fix: { lessonId: '5.11', text: 'Zmiana pomiaru udaje zmianę w świecie' },
  },
];

/**
 * Lekcja 5.3 — pułapki („kiedy to kłamie”), każda z pokazem (sceny płaskie):
 *   1. „ważny jest procent populacji” — 5% z małej i z dużej strefy daje bardzo różną dokładność,
 *   2. losowanie ze zwracaniem „bo tak działa funkcja” — przy n = N widać tylko część sesji, błąd nie spada do zera,
 *   3. „pierwsze 100 wierszy jest losowe” — tabela posortowana po porze zakończenia: same sesje nocne i poranne.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, Demo, LabelItem, LineSeries, Readout, Trap } from '../../engine/types';
import { mean } from '../../stats/describe';
import {
  MIDDLE_SHARE,
  POP_N,
  REPS,
  SAMPLE_N,
  STREAM_POP,
  STREAM_SRS,
  STREAM_TRAP,
  TRAP1,
  TRAP3_ROWS,
  TRUE_MEAN,
  TRUE_SD,
  distinctCount,
  distinctDistribution,
  drawByShuffle,
  drawWithReplacement,
  drawWorkshop,
  expectedDistinct,
  fpc,
  hitCounts,
  middleOf,
  sampleMeans,
  seMean,
  shown,
  spread,
} from './model';
import { CAM_TRAP, GRID, flatAxis, flatHist, gridBlocks, label, minF, sesji, vline } from './scene';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);

/** Błąd standardowy bez zwracania (wzór, 3 miejsca). */
const seWithout = (n: number, N: number): number => shown(seMean(TRUE_SD, n) * fpc(n, N), 3);
/** Pułapka 1: ile razy błąd w Tunelu większy niż w Holu — z dokładnych błędów standardowych. */
export const ratioTunnelHall = (nT: number, nH: number): number =>
  (seMean(TRUE_SD, nT) * fpc(nT, TRAP1.tunnel)) / (seMean(TRUE_SD, nH) * fpc(nH, TRAP1.hall));

// ───────────────────────────── 1. procent populacji ─────────────────────────────

interface PctState {
  pct: number;
  nT: number;
  nH: number;
  tunnel: Float64Array;
  hall: Float64Array;
}

const PCT_VALUES = [1, 2, 5, 10, 25];

const pctDemo: Demo<PctState> = {
  params: [{ id: 'pct', label: 'Procent sesji z każdej strefy', kind: 'slider', default: TRAP1.pct, values: PCT_VALUES, min: PCT_VALUES[0], max: PCT_VALUES[PCT_VALUES.length - 1], format: (v) => `${fmtInt(v)}%` }],
  intro: `Dwie strefy, ten sam odsetek sesji w próbie. Czas pobytu w strefie ma w obu to samo odchylenie standardowe: ${minF(TRUE_SD, 1)}. Wykresy: średnie z ${fmtInt(REPS)} prób w każdej strefie.`,
  init(env) {
    const pct = num(env.params.pct, TRAP1.pct);
    const r = env.rng(STREAM_TRAP);
    const t = drawWorkshop(TRAP1.tunnel, r.fork(), false).time;
    const h = drawWorkshop(TRAP1.hall, r.fork(), false).time;
    const nT = Math.max(2, Math.round((TRAP1.tunnel * pct) / 100));
    const nH = Math.round((TRAP1.hall * pct) / 100);
    return { pct, nT, nH, tunnel: sampleMeans(t, nT, REPS, false, r.fork()), hall: sampleMeans(h, nH, REPS, false, r.fork()) };
  },
  view(s) {
    const domain: [number, number] = [TRUE_MEAN - 4.5, TRUE_MEAN + 4.5];
    const X0 = -9.6;
    const X1 = 9.6;
    const x = linearScale(domain, [X0, X1]);
    const rows = [
      { id: 't', name: 'Tunel', N: TRAP1.tunnel, n: s.nT, values: s.tunnel, base: 1.6 },
      { id: 'h', name: 'Hol', N: TRAP1.hall, n: s.nH, values: s.hall, base: -4.0 },
    ];
    const actors: ActorSpec[] = [];
    const labels: LabelItem[] = [];
    const lines: LineSeries[] = [vline('prawda', x(TRUE_MEAN), -4.2, 5.4, 'ink', true, ['prawda'])];
    for (const r of rows) {
      actors.push({ kind: 'blocks', id: `hist-${r.id}`, shape: 'box', items: flatHist({ id: r.id, values: r.values, domain, bins: 60, x0: X0, x1: X1, y0: r.base, height: 3.4, tag: r.id }) });
      labels.push(label(`tytul-${r.id}`, [X0, r.base + 4.0, 0], `${r.name}: próba ${fmtInt(r.n)} z ${fmtInt(r.N)}`, { style: 'title', anchor: 'left', tags: [r.id], keepLit: true }));
      labels.push(label(`se-${r.id}`, [X1, r.base + 4.0, 0], `błąd standardowy ${minF(seWithout(r.n, r.N), 3)}`, { style: 'normal', anchor: 'right', color: 'orange', tags: [r.id] }));
    }
    actors.push(flatAxis('os', domain, X0, X1, -4.2, 'średnia z próby (min)'), { kind: 'lines', id: 'kreski', series: lines }, { kind: 'labels', id: 'podpisy', items: labels });
    return { camera: CAM_TRAP, actors, caption: `W obu strefach ${fmtInt(s.pct)}% sesji, a wykres Tunelu jest dużo szerszy niż wykres Holu.` };
  },
  readouts(s) {
    const a = seWithout(s.nT, TRAP1.tunnel);
    const b = seWithout(s.nH, TRAP1.hall);
    return [
      { label: 'Tunel: liczebność próby', text: sesji(s.nT), value: s.nT },
      { label: 'Hol: liczebność próby', text: sesji(s.nH), value: s.nH },
      { label: 'Tunel: błąd standardowy ze wzoru', text: minF(a, 3), value: a, tag: 't' },
      { label: 'Hol: błąd standardowy ze wzoru', text: minF(b, 3), value: b, tag: 'h' },
      // stosunek z dokładnych błędów (bez zaokrągleń z odczytów): przy tym samym procencie poprawka się skraca
      { label: 'błąd w Tunelu większy', text: krotnie(ratioTunnelHall(s.nT, s.nH)), value: ratioTunnelHall(s.nT, s.nH), strong: true },
      { label: 'rozrzut z symulacji (Tunel / Hol)', text: `${fmtFixed(spread(s.tunnel).sd, 3)} / ${fmtFixed(spread(s.hall).sd, 3)} min` },
    ];
  },
};

// ───────────────────────────── 2. ze zwracaniem przy n = N ─────────────────────────────

interface FullState {
  time: Float64Array;
  idx: Uint16Array;
  up: Float64Array;
  down: Float64Array;
}

const FULL_DOMAIN: [number, number] = [14, 16];

const fullDemo: Demo<FullState> = {
  params: [],
  intro: `Bierzemy „całą populację”: ${fmtInt(POP_N)} losowań z ${sesji(POP_N)}, ale ze zwracaniem. Z lewej: które sesje wypadły (lampka — więcej niż raz). Z prawej: średnie z ${fmtInt(REPS)} takich prób.`,
  init(env) {
    const { time } = drawWorkshop(POP_N, env.rng(STREAM_POP));
    const r = env.rng(STREAM_TRAP + 1);
    return {
      time,
      idx: drawWithReplacement(POP_N, POP_N, r.fork()),
      up: sampleMeans(time, POP_N, REPS, true, r.fork()),
      down: sampleMeans(time, POP_N, REPS, false, r.fork()),
    };
  },
  view(s) {
    let maxT = 0;
    for (let i = 0; i < s.time.length; i++) maxT = Math.max(maxT, s.time[i]);
    const X0 = 1.4;
    const X1 = 11.0;
    const x = linearScale(FULL_DOMAIN, [X0, X1]);
    const hist = (id: string, values: Float64Array, base: number, tag: string): BlockItem[] => flatHist({ id, values, domain: FULL_DOMAIN, bins: 40, x0: X0, x1: X1, y0: base, height: 2.6, tag });
    const d = distinctCount(s.idx);
    const labels: LabelItem[] = [
      label('tytul-siatki', [GRID.x0, GRID.top + 0.6, 0], `różne sesje: ${fmtInt(d)} z ${fmtInt(POP_N)}`, { style: 'title', anchor: 'left', tags: ['w-probie'], keepLit: true }),
      label('legenda', [GRID.x0, GRID.top - GRID.pitch * 20 - 0.55, 0], 'niebieski = ani razu, pomarańczowy = w próbie', { style: 'muted', anchor: 'left' }),
      label('tytul-ze', [X0 - 0.6, 7.4, 0], 'ze zwracaniem', { style: 'title', anchor: 'left', tags: ['ze'], keepLit: true }),
      label('se-ze', [11.6, 7.4, 0], `rozrzut ${minF(spread(s.up).sd, 3)}`, { style: 'normal', anchor: 'right', tags: ['ze'] }),
      label('tytul-bez', [X0 - 0.6, 2.4, 0], 'bez zwracania', { style: 'title', anchor: 'left', tags: ['bez'], keepLit: true }),
      label('se-bez', [11.6, 2.4, 0], `rozrzut ${minF(spread(s.down).sd, 3)}`, { style: 'normal', anchor: 'right', tags: ['bez'] }),
    ];
    const actors: ActorSpec[] = [
      { kind: 'blocks', id: 'populacja', shape: 'box', items: gridBlocks(s.time, maxT, hitCounts(s.idx, POP_N), true), glowMinSize: 0.32 },
      { kind: 'blocks', id: 'hist-ze', shape: 'box', items: hist('u', s.up, 4.0, 'ze') },
      { kind: 'blocks', id: 'hist-bez', shape: 'box', items: hist('d', s.down, -1.0, 'bez') },
      flatAxis('os', FULL_DOMAIN, X0, X1, -1.2, 'średnia z próby (min)', 1, 4),
      { kind: 'lines', id: 'kreski', series: [vline('prawda', x(TRUE_MEAN), -1.2, 6.9, 'ink', true, ['prawda'])] },
      { kind: 'labels', id: 'podpisy', items: labels },
    ];
    return { camera: { ...CAM_TRAP, position: [0, 2.4, 30], target: [0, 2.4, 0], viewWidth: 24, viewHeight: 16 }, actors, caption: 'Ze zwracaniem część sesji nie wypada ani razu, inne kilka razy — średnia nadal skacze. Bez zwracania każda próba to cała populacja: jedna kreska.' };
  },
  readouts(s) {
    const d = distinctCount(s.idx);
    const exp = expectedDistinct(POP_N, POP_N);
    const [lo, hi] = middleOf(distinctDistribution(POP_N, POP_N));
    return [
      { label: 'różne sesje w tym losowaniu', text: fmtInt(d), value: d, tag: 'w-probie', strong: true },
      { label: `rachunek: ${fmtInt(POP_N)} × (1 − (${fmtInt(POP_N - 1)}/${fmtInt(POP_N)}) do potęgi ${fmtInt(POP_N)})`, text: fmtFixed(exp, 1), value: shown(exp, 1) },
      { label: `w ${fmtPct(MIDDLE_SHARE)} losowań`, text: `od ${fmtInt(lo)} do ${fmtInt(hi)}` },
      { label: 'błąd standardowy ze zwracaniem (wzór)', text: minF(shown(seMean(TRUE_SD, POP_N), 3), 3), value: shown(seMean(TRUE_SD, POP_N), 3), tag: 'ze' },
      { label: 'błąd standardowy bez zwracania (wzór)', text: minF(seWithout(POP_N, POP_N), 3), value: seWithout(POP_N, POP_N), tag: 'bez' },
    ];
  },
};

// ───────────────────────────── 3. pierwsze wiersze tabeli ─────────────────────────────

interface FirstState {
  mode: 'pierwsze' | 'losowe';
  time: Float64Array;
  finish: Uint16Array;
  /** Numery wybranych sesji. */
  chosen: Uint16Array;
}

/** Numery `k` sesji, które najwcześniej ukończyły zadanie (sortowanie po porze, remis — po numerze). */
export function firstRows(finish: ArrayLike<number>, k: number): Uint16Array {
  const order = Array.from({ length: finish.length }, (_, i) => i).sort((a, b) => finish[a] - finish[b] || a - b);
  return Uint16Array.from(order.slice(0, k));
}

/** Próg „wyraźnie”: różnica od prawdy w błędach standardowych prostej próby losowej. */
export const TRAP3_CLEAR_SE = 2;

/** Zdanie o tym losowaniu pierwszych wierszy — z liczb (różnica od prawdy w błędach standardowych). */
export function firstRowsVerdict(sampleMean: number): string {
  const d = shown(sampleMean, 2) - TRUE_MEAN;
  const se = seWithout(SAMPLE_N, POP_N);
  if (Math.abs(d) < TRAP3_CLEAR_SE * se) return 'Tym razem pierwsze wiersze wypadły blisko prawdy — to przypadek. Przy innych ziarnach zaniżają średnią zwykle o ok. minutę.';
  if (d > 0) return 'Tym razem pierwsze wiersze zawyżyły średnią — to przypadek. Przy większości ziaren ją zaniżają.';
  return `W tym losowaniu pierwsze wiersze zaniżają średnią o ${minF(shown(-d, 2), 2)}, czyli ${fmtNum(-d / se, 1)} błędu standardowego.`;
}

const hhmm = (min: number): string => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

const firstDemo: Demo<FirstState> = {
  params: [
    {
      id: 'mode',
      label: 'Które sesje bierzemy',
      kind: 'choice',
      default: 'pierwsze',
      options: [
        { value: 'pierwsze', label: `pierwsze ${fmtInt(TRAP3_ROWS)} wierszy tabeli` },
        { value: 'losowe', label: `prosta próba losowa ${fmtInt(TRAP3_ROWS)} sesji` },
      ],
    },
  ],
  intro: `Ta sama populacja co w krokach: ${sesji(POP_N)} Warsztatu. Tabela jest posortowana po porze ukończenia zadania (tak zapisuje ją potok danych). Pomarańczowe punkty — sesje wzięte do próby.`,
  init(env) {
    const mode = env.params.mode === 'losowe' ? 'losowe' : 'pierwsze';
    const w = drawWorkshop(POP_N, env.rng(STREAM_POP));
    const chosen = mode === 'pierwsze' ? firstRows(w.finishMin, TRAP3_ROWS) : drawByShuffle(POP_N, TRAP3_ROWS, env.rng(STREAM_SRS));
    return { mode, time: w.time, finish: w.finishMin, chosen };
  },
  view(s) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < s.time.length; i++) {
      lo = Math.min(lo, s.time[i]);
      hi = Math.max(hi, s.time[i]);
    }
    const yDom: [number, number] = [Math.floor(lo / 5) * 5, Math.ceil(hi / 5) * 5];
    const X0 = -9.2;
    const X1 = 10;
    const Y0 = -4.4;
    const Y1 = 5.2;
    const x = linearScale([0, 24 * 60], [X0, X1]);
    const y = linearScale(yDom, [Y0, Y1]);
    const inSample = new Set(Array.from(s.chosen));
    const dots: BlockItem[] = Array.from(s.time, (t, i) => ({
      key: i,
      pos: [x(s.finish[i]), y(t), inSample.has(i) ? 0.2 : 0],
      size: 0.2,
      color: inSample.has(i) ? 'orange' : 'blue',
      tags: inSample.has(i) ? ['proba'] : ['populacja'],
      info: `sesja ${fmtInt(i + 1)}: koniec ${hhmm(s.finish[i])}, zadanie ${fmtNum(t, 1)} min`,
    }));
    const m = mean(Array.from(s.chosen, (i) => s.time[i]));
    const lines: LineSeries[] = [
      { key: 'prawda', points: [[X0, y(TRUE_MEAN), 0.3], [X1, y(TRUE_MEAN), 0.3]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] },
      { key: 'srednia', points: [[X0, y(m), 0.4], [X1, y(m), 0.4]], color: 'orange', width: 3, tags: ['proba'] },
    ];
    const yTicks = axisTicks(yDom, 5, (v) => fmtNum(v, 0));
    return {
      camera: CAM_TRAP,
      actors: [
        { kind: 'blocks', id: 'sesje', shape: 'sphere', items: dots },
        { kind: 'axis', id: 'os-x', from: [X0, Y0 - 0.3, 0], to: [X1, Y0 - 0.3, 0], ticks: [0, 6, 12, 18, 24].map((h) => ({ t: h / 24, label: `${h}:00` })), title: 'pora ukończenia zadania' },
        { kind: 'axis', id: 'os-y', from: [X0 - 0.3, Y0, 0], to: [X0 - 0.3, Y1, 0], ticks: yTicks, tickDir: [-1, 0, 0] },
        { kind: 'lines', id: 'kreski', series: lines },
        {
          kind: 'labels',
          id: 'podpisy',
          items: [
            label('tytul', [X0 - 0.3, Y1 + 0.8, 0], 'czas zadania (min)', { style: 'title', anchor: 'left' }),
            label('srednia', [X1, Y1 + 0.8, 0], `średnia próby: ${minF(shown(m, 2), 2)}`, { anchor: 'right', color: 'orange', tags: ['proba'] }),
          ],
        },
      ],
      caption: `Pomarańczowa kreska: średnia z próby. Przerywana: prawdziwa średnia ${minF(TRUE_MEAN, 1)}.${s.mode === 'pierwsze' ? ` ${firstRowsVerdict(m)}` : ''}`,
    };
  },
  readouts(s) {
    const m = shown(mean(Array.from(s.chosen, (i) => s.time[i])), 2);
    const d = shown(m - TRUE_MEAN, 2);
    const se = seWithout(SAMPLE_N, POP_N);
    let last = 0;
    for (const i of s.chosen) last = Math.max(last, s.finish[i]);
    const out: Readout[] = [
      { label: 'średnia z próby', text: minF(m, 2), value: m, tag: 'proba', strong: true },
      { label: 'różnica od prawdy', text: `${d > 0 ? '+' : d < 0 ? '−' : ''}${minF(Math.abs(d), 2)}`, strong: true },
      { label: 'błąd standardowy prostej próby losowej', text: minF(se, 3), value: se },
      { label: 'różnica w błędach standardowych', text: fmtNum(Math.abs(d) / se, 1) },
    ];
    if (s.mode === 'pierwsze') out.push({ label: 'najpóźniejsza sesja w próbie skończyła o', text: hhmm(last) });
    return out;
  },
};

export const traps: Trap[] = [
  {
    id: 'procent',
    title: 'Ważny jest procent populacji',
    claim: `„Wezmę ${fmtInt(TRAP1.pct)}% sesji z każdej strefy. Będzie sprawiedliwie: każda strefa dostanie tę samą dokładność.”`,
    body: `Dokładność średniej zależy głównie od **liczby** sesji w próbie, nie od procentu. ${fmtInt(TRAP1.pct)}% z ${fmtInt(TRAP1.tunnel)} sesji Tunelu to ${sesji(Math.round((TRAP1.tunnel * TRAP1.pct) / 100))}, a ${fmtInt(TRAP1.pct)}% z ${fmtInt(TRAP1.hall)} sesji Holu to ${fmtInt(Math.round((TRAP1.hall * TRAP1.pct) / 100))}. Błąd standardowy = odchylenie / pierwiastek z liczebności × poprawka; poprawka przy ${fmtInt(TRAP1.pct)}% jest w obu strefach ta sama (${fmtFixed(fpc(TRAP1.pct, 100), 3)}), więc zostaje pierwiastek z liczebności. W Tunelu błąd jest ${krotnie(Math.sqrt(TRAP1.hall / TRAP1.tunnel))} większy.\n\nJeśli chcesz w każdej strefie tej samej dokładności, ustal tę samą **liczbę** sesji, a nie ten sam procent.`,
    watch: 'Porównaj szerokość obu wykresów. Przesuń suwak procentu: oba wykresy się zwężają, ale Tunel zawsze zostaje kilka razy szerszy.',
    demo: pctDemo,
    fix: { lessonId: '5.20', text: 'ile próbek potrzeba, żeby osiągnąć zadaną dokładność' },
  },
  {
    id: 'ze-zwracaniem',
    title: 'Ze zwracaniem, bo tak działa funkcja',
    claim: '„Losuję `rng.choice(ids, n)` — domyślne ustawienia biblioteki na pewno są dobre.”',
    body: `\`numpy\` w \`rng.choice\` domyślnie losuje **ze zwracaniem** (\`replace=True\`). Przy małej części populacji to bez znaczenia, ale przy dużej marnuje próbę. Skrajny przypadek: ${fmtInt(POP_N)} losowań z ${sesji(POP_N)}. Myślisz, że masz całą populację, a różnych sesji jest średnio ${fmtFixed(expectedDistinct(POP_N, POP_N), 1)} (${fmtInt(POP_N)} × (1 − (${fmtInt(POP_N - 1)}/${fmtInt(POP_N)}) do potęgi ${fmtInt(POP_N)})). Reszta to powtórki. Błąd standardowy zostaje ${minF(shown(seMean(TRUE_SD, POP_N), 3), 3)}, choć spis wszystkich sesji dałby zero.`,
    watch: 'Policz niebieskie klocki w siatce — tyle sesji ani razu nie trafiło do „pełnej” próby. Porównaj oba wykresy: górny ma szerokość, dolny to jedna kreska.',
    demo: fullDemo,
    fix: { lessonId: '4.15', text: 'losowanie bez zwracania i ze strumienia danych' },
  },
  {
    id: 'pierwsze-wiersze',
    title: '„Losowy” zamiast „prosty losowy”',
    claim: `„Wziąłem pierwsze ${fmtInt(TRAP3_ROWS)} wierszy tabeli — kolejność wierszy jest przecież przypadkowa.”`,
    body: `Kolejność wierszy prawie nigdy nie jest przypadkowa. Tabela sesji zwykle leży posortowana po czasie zapisu, więc pierwsze ${fmtInt(TRAP3_ROWS)} wierszy to sesje zakończone najwcześniej w dobie — w nocy, rano i do wczesnego popołudnia. Wtedy w Warsztacie jest mniej tłoku i zadanie idzie szybciej, więc średnia z tych wierszy zwykle wychodzi za niska — przy większości ziaren o ok. minutę, czyli kilka błędów standardowych prostej próby losowej. Ile w tym losowaniu, pokazuje odczyt pod sceną.\n\nProsta próba losowa to nie „jakieś” wiersze, tylko losowanie, w którym każdy zestaw sesji ma tę samą szansę. W SQL: przetasuj wiersze (\`ORDER BY RAND()\`) albo wybieraj przez skrót identyfikatora — nie \`LIMIT\` na tabeli w jej naturalnej kolejności.`,
    watch: 'Zobacz, gdzie na osi pory dnia leżą pomarańczowe punkty. Przełącz na prostą próbę losową: punkty rozkładają się na całą dobę, a kreska średniej wraca w pobliże prawdy.',
    demo: firstDemo,
    fix: { lessonId: '5.21', text: 'podpróbka z dużej bazy: `LIMIT` kontra losowanie w BigQuery' },
  },
];

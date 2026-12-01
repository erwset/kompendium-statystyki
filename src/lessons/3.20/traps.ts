/**
 * Lekcja 3.20 — pułapki. 1: „log(x + 1) jest neutralny” (czas przestoju z zerami, jednostka rozstrzyga o wyniku).
 * 2: „na rangach zawsze bezpieczniej” (rangi nie widzą, o ile dłużej trwają zawieszenia).
 * Liczby w opisach liczone bez losowania (całkowanie i wzory); w pokazach — z losowania (ziarno pod sceną).
 */
import { fmtFixed, fmtInt, fmtPct, fmtSigned, plural } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import {
  HANG, HANG_LEN_SLIDER, HANG_SLIDER, MED_BEFORE, N, SIG_BEFORE, STALL, STREAM_STALL,
  chanceFromRanks, change, drawStalls, drawZs, loadsOf, modelChance, modelMean, prepare, statsOf, stallTruth, type Prep, type Unit,
} from './model';
import { loadsScene, type TableSpec } from './scene';
import { lg, pc, sec } from './tables';

// ───────────────────────────── pułapka 1: log(x + 1) ─────────────────────────────

const TRUTH = {
  sB: stallTruth(STALL.before, 's'), sA: stallTruth(STALL.after, 's'),
  mB: stallTruth(STALL.before, 'ms'), mA: stallTruth(STALL.after, 'ms'),
};
const meanLog1p = (xs: Float64Array, f: number): number => {
  let t = 0;
  for (const v of xs) t += Math.log1p(v * f);
  return t / xs.length;
};

interface T1 {
  prep: Prep;
  unit: Unit;
  log: { s: [number, number]; ms: [number, number] };
  share: [number, number];
  stall: [number, number];
}

const t1Demo: Demo<T1> = {
  params: [{ id: 'unit', label: 'Jednostka czasu przestoju', kind: 'choice', default: 's', options: [{ value: 's', label: 'sekundy' }, { value: 'ms', label: 'milisekundy' }] }],
  init: (env) => {
    const before = drawStalls(env, STALL.before, STREAM_STALL);
    const after = drawStalls(env, STALL.after, STREAM_STALL + 1);
    const unit = String(env.params.unit) as Unit;
    const frac = (xs: Float64Array): number => xs.reduce((a, v) => a + (v > 0 ? 1 : 0), 0) / xs.length;
    return {
      prep: prepare('log1p', before, after, unit), unit,
      log: { s: [meanLog1p(before, 1), meanLog1p(after, 1)], ms: [meanLog1p(before, 1000), meanLog1p(after, 1000)] },
      share: [frac(before), frac(after)], stall: [statsOf(before).mean, statsOf(after).mean],
    };
  },
  view: (s) => {
    const zeroShare = (i: 0 | 1): string => fmtPct(1 - s.share[i]);
    const verdict = (pair: [number, number]): string => (pair[1] < pair[0] ? 'wygląda na poprawę' : 'wygląda na pogorszenie');
    const dp = Math.round((s.share[1] - s.share[0]) * 100);
    const table: TableSpec = {
      id: 'tabela', title: 'Te same sesje, dwa zapisy jednostki', columns: ['przed', 'po', 'zmiana', 'wniosek'],
      rows: [
        { header: 'średnia log(1 + sekundy)', cells: [{ text: lg(s.log.s[0]) }, { text: lg(s.log.s[1]) }, { text: fmtSigned(s.log.s[1] - s.log.s[0], 3) }, { text: verdict(s.log.s) }] },
        { header: 'średnia log(1 + milisekundy)', cells: [{ text: lg(s.log.ms[0]) }, { text: lg(s.log.ms[1]) }, { text: fmtSigned(s.log.ms[1] - s.log.ms[0], 3) }, { text: verdict(s.log.ms) }] },
        { header: 'sesje z przestojem', cells: [{ text: fmtPct(s.share[0]) }, { text: fmtPct(s.share[1]) }, { text: `${fmtSigned(dp, 0)} ${plural(Math.abs(dp), 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')}` }, { text: dp > 0 ? 'częściej' : 'rzadziej' }] },
        { header: 'średni przestój', cells: [{ text: sec(s.stall[0]) }, { text: sec(s.stall[1]) }, { text: pc(change(s.stall[0], s.stall[1])) }, { text: s.stall[1] < s.stall[0] ? 'krócej' : 'dłużej' }] },
      ],
    };
    return loadsScene({
      area: 'pulapki', prep: s.prep, markers: ['srednia'], subject: 'przestoju', table, clipFirst: [zeroShare(0), zeroShare(1)],
      caption: `Histogram log(1 + czas) w ${s.unit === 's' ? 'sekundach' : 'milisekundach'}: kreska to średnia tej wielkości.`,
    });
  },
  intro: 'Przełączaj jednostkę czasu przestoju i patrz na tabelę.',
};

// ───────────────────────────── pułapka 2: rangi ─────────────────────────────

interface T2 {
  prep: Prep;
  chance: number;
}

const t2Demo: Demo<T2> = {
  params: [
    { id: 'hang', label: 'Odsetek zawieszeń po buildzie', kind: 'slider', default: HANG.share, min: HANG_SLIDER.min, max: HANG_SLIDER.max, step: HANG_SLIDER.step, format: (v) => fmtPct(v) },
    { id: 'hangLen', label: 'Długość zawieszenia [s]', kind: 'slider', default: HANG.len, min: HANG_LEN_SLIDER.min, max: HANG_LEN_SLIDER.max, step: HANG_LEN_SLIDER.step, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const zs = drawZs(env, N);
    const before = loadsOf(zs.zB, MED_BEFORE, SIG_BEFORE);
    const after = loadsOf(zs.zA, HANG.med, HANG.sigma, { u: zs.uA, share: Number(env.params.hang), len: Number(env.params.hangLen) });
    return { prep: prepare('sek', before, after), chance: chanceFromRanks(before, after).chance };
  },
  view: (s) => {
    const { stB: b, stA: a } = s.prep;
    const row = (header: string, x: number, y: number): TableSpec['rows'][number] => ({ header, cells: [{ text: sec(x) }, { text: sec(y) }, { text: pc(change(x, y)), strong: true }] });
    const table: TableSpec = {
      id: 'tabela', title: 'Ta sama zmiana w trzech miarach (w tym losowaniu)', columns: ['przed', 'po', 'zmiana'],
      rows: [
        row('średnia (łączny czas czekania)', b.mean, a.mean),
        row('mediana', b.median, a.median),
        row('p95', b.p95, a.p95),
        { header: 'szansa, że losowe po jest krótsze od losowego przed', cells: [{ text: '—' }, { text: '—' }, { text: fmtPct(s.chance, 1), strong: true }] },
      ],
    };
    return loadsScene({ area: 'pulapki', prep: s.prep, markers: ['srednia', 'p95'], table, caption: 'Ładowania po buildzie: większość krótsza, część zawieszona. Zawieszone stoją daleko w ogonie.' });
  },
  intro: 'Przesuwaj odsetek i długość zawieszeń.',
};

// ───────────────────────────── opisy ─────────────────────────────

const SHARE = HANG.share;
const CHANCE_T2 = (1 - SHARE) * modelChance(MED_BEFORE, SIG_BEFORE, HANG.med, HANG.sigma);
const MEAN_T2: [number, number] = [modelMean(MED_BEFORE, SIG_BEFORE), modelMean(HANG.med, HANG.sigma) + SHARE * HANG.len];
const f2 = (x: number): string => fmtFixed(x, 2);

export const traps: Trap[] = [
  {
    id: '3.20-t1', title: 'log(x + 1) jest neutralny',
    claim: '„Czas przestoju ma dużo zer, więc biorę średnią z log(1 + przestój). Wychodzi poprawa.”',
    body: `„+ 1” zależy od jednostki. Te same sesje i ta sama zmiana: w sekundach średnia log(1 + czas) spada z ok. ${f2(TRUTH.sB.meanLog1p)} do ok. ${f2(TRUTH.sA.meanLog1p)}, czyli wygląda na poprawę, a w milisekundach rośnie z ok. ${f2(TRUTH.mB.meanLog1p)} do ok. ${f2(TRUTH.mA.meanLog1p)}, czyli wygląda na pogorszenie. Jedynka ściska małe wartości raz mocniej, raz słabiej, zależnie od tego, w czym mierzymy, więc wynik zależy od wyboru jednostki, a nie od danych.\n\n` +
      `Naprawdę zmieniły się dwie rzeczy: przestoje zdarzają się częściej (z ${fmtPct(TRUTH.sB.share)} do ${fmtPct(TRUTH.sA.share)} sesji), ale są dużo krótsze (średni przestój z ok. ${f2(TRUTH.sB.meanStall)} s do ok. ${f2(TRUTH.sA.meanStall)} s). Takie dane rozbij na dwa pytania: czy przestój wystąpił i jak długi był, gdy wystąpił.`,
    watch: 'Przełączaj jednostkę czasu przestoju (sekundy / milisekundy). Kierunek zmiany średniej log(1 + czas) się odwraca, a odsetek sesji z przestojem i średni przestój stoją w miejscu.',
    demo: t1Demo,
    fix: { lessonId: '13.1', text: 'Od pytania do metryki' },
  },
  {
    id: '3.20-t2', title: 'Na rangach zawsze bezpieczniej',
    claim: `„Ładowania mają długi ogon, więc porównam rangami. Po buildzie ${fmtPct(CHANCE_T2)} par wypada na korzyść nowej wersji, czyli jest lepiej.”`,
    body: `Rangi nie widzą, **o ile** dłużej. W tym modelu ${fmtPct(1 - SHARE)} ładowań po buildzie skróciło się o ${fmtPct(1 - HANG.med / MED_BEFORE)} (mediana z ${fmtInt(MED_BEFORE)} s na ${fmtInt(HANG.med)} s), ale ${fmtPct(SHARE)} zawiesza się na dodatkowe ${fmtInt(HANG.len)} s. Szansa, że losowe ładowanie po jest krótsze od losowego przed, wynosi ok. ${fmtFixed(CHANCE_T2, 3)}, więc rangi mówią „lepiej”. Tymczasem średni czas czekania rośnie z ${f2(MEAN_T2[0])} do ${f2(MEAN_T2[1])} s, o ${fmtPct(change(MEAN_T2[0], MEAN_T2[1]))}.\n\n` +
      'Rangi odpowiadają na pytanie „jak często”, nie „o ile”. Gdy liczy się łączny czas czekania albo najgorsze ładowania, trzeba podać też średnią i p95.',
    watch: 'Przesuwaj odsetek i długość zawieszeń. Szansa „po krótsze” spada najwyżej o odsetek zawieszonych ładowań (tu o ok. dwie trzecie tego odsetka, bo część zawieszonych ładowań i tak byłaby dłuższa). Gdy zawieszenie jest długie, szansa nie zależy już od jego długości, bo zawieszone ładowania i tak stoją na końcu szeregu. Średnia rośnie z każdą sekundą zawieszenia, a p95 skacze, gdy zawieszonych jest ponad 5%.',
    demo: t2Demo,
    fix: { lessonId: '7.5', text: 'Wielkość efektu' },
  },
];

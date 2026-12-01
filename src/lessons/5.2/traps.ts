/**
 * Lekcja 5.2 — trzy pułapki: „duża próba usprawiedliwia wszystko”, „błąd standardowy mówi, jak daleko
 * jestem od prawdy”, „wynik się nie zmienia z dnia na dzień, więc jest dobry”. Pokazy płaskie (pas z osią
 * czasu klatki), losowanie ze strumienia pułapek.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Readout, Trap } from '../../engine/types';
import { BETA, RANGE_K, SHARES_ALL, SHARES_BETA, STREAM_TRAP, TRAP_N, TRUTH, cloudStats, drawCloud, meanDistance, seMean, type Cloud, type Source } from './model';
import { SOURCE_FROM, dni, ms, sesjach, sesji, sesjiDop, stripScene } from './scene';

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const sourceOf = (v: unknown): Source => (v === 'stacja' ? 'stacja' : 'beta');
const sharesOf = (src: Source) => (src === 'beta' ? SHARES_BETA : SHARES_ALL);
const sdOf = (src: Source): number => (src === 'beta' ? BETA.sd : TRUTH.sd);
const bledow = (x: number): string => fmtCount(x, 'błąd standardowy', 'błędy standardowe', 'błędów standardowych');
/** „2 błędy standardowe”. */
const RANGE_TXT = bledow(RANGE_K);

// ───────────────────────────── pułapka 1: duża próba ─────────────────────────────

const T1_N = [100, 1000, 5000, 20000, TRAP_N.big];
const SE_BIG = seMean(BETA.sd, TRAP_N.big);

interface T1 {
  n: number;
  est: number;
}

const t1Demo: Demo<T1> = {
  params: [{ id: 'n', label: 'Liczebność próby z kanału beta', kind: 'slider', default: T1_N[0], values: T1_N, scale: 'log', format: fmtInt }],
  intro: `Jedna próba z kanału beta i zasięg błędu (19 z 20): oszacowanie ± ${RANGE_TXT}. Przesuwaj liczebność i patrz na przerywaną linię prawdy.`,
  init(env) {
    const n = num(env.params.n, T1_N[0]);
    return { n, est: drawCloud(env.rng(STREAM_TRAP), SHARES_BETA, n, 1).ms[0] };
  },
  view(s) {
    const se = seMean(BETA.sd, s.n);
    return stripScene({
      values: [s.est],
      domain: [16, 22],
      rowName: () => `próba ${sesjiDop(s.n)} z beta`,
      title: `${sesji(s.n)} z beta: oszacowanie ± ${RANGE_TXT}`,
      caption: `Pomarańczowa kulka: oszacowanie z jednej próby, pasek: zasięg błędu (19 z 20), czyli ± ${RANGE_TXT}. Przerywana linia: prawda.`,
      halfWidth: RANGE_K * se,
    });
  },
  readouts(s): Readout[] {
    const se = seMean(BETA.sd, s.n);
    const lo = s.est - RANGE_K * se;
    const hi = s.est + RANGE_K * se;
    const inside = lo <= TRUTH.ms && TRUTH.ms <= hi;
    const away = Math.abs(TRUTH.ms - s.est) / se;
    return [
      { label: 'oszacowanie z próby', text: ms(s.est), value: s.est },
      { label: 'błąd standardowy', text: ms(se, 3), value: se },
      { label: `zasięg błędu (19 z 20): ± ${RANGE_TXT}`, text: `od ${ms(lo)} do ${ms(hi)}` },
      { label: `czy zasięg błędu obejmuje prawdę (${ms(TRUTH.ms)})`, text: inside ? 'tak' : 'nie', strong: true },
      { label: 'prawda leży od oszacowania o', text: bledow(Math.round(away)), strong: true },
    ];
  },
};

// ───────────────────────────── pułapka 2: błąd standardowy ≠ odległość od prawdy ─────────────────────────────

const T2_N = [25, 100, 400, 1600];

interface T2 {
  source: Source;
  cloud: Cloud;
}

const t2Demo: Demo<T2> = {
  params: [
    { id: 'zrodlo', label: 'Źródło próby', kind: 'choice', default: 'beta', options: [{ value: 'beta', label: 'kanał beta' }, { value: 'stacja', label: 'cała Stacja' }] },
    { id: 'n', label: 'Liczebność próby', kind: 'slider', default: 100, values: T2_N, scale: 'log', format: fmtInt },
  ],
  intro: `${fmtCount(TRAP_N.strip, 'próba', 'próby', 'prób')} z wybranego źródła, jedna nad drugą. Porównaj błąd standardowy ze średnią odległością od prawdy.`,
  init(env) {
    const source = sourceOf(env.params.zrodlo);
    const n = num(env.params.n, 100);
    return { source, cloud: drawCloud(env.rng(STREAM_TRAP + 10), sharesOf(source), n, TRAP_N.strip) };
  },
  view(s) {
    return stripScene({
      values: s.cloud.ms,
      domain: [15, 23],
      rowName: (i) => `próba ${fmtInt(i + 1)}`,
      title: `${fmtCount(TRAP_N.strip, 'próba', 'próby', 'prób')} po ${sesjiDop(s.cloud.n)} ${SOURCE_FROM[s.source]}`,
      caption: 'Każdy wiersz to jedna próba. Pomarańczowa linia: środek oszacowań, przerywana: prawda.',
    });
  },
  readouts(s): Readout[] {
    const se = seMean(sdOf(s.source), s.cloud.n);
    const st = cloudStats(s.cloud);
    const d = meanDistance(s.cloud.ms, TRUTH.ms).mean;
    return [
      { label: 'błąd standardowy (odchylenie sesji / pierwiastek z liczebności)', text: ms(se), value: se },
      { label: `rozrzut ${fmtCount(TRAP_N.strip, 'oszacowania', 'oszacowań', 'oszacowań')}`, text: ms(st.sx), value: st.sx },
      { label: 'średnia odległość oszacowania od prawdy (znana tylko w generatorze)', text: ms(d), value: d, strong: true },
    ];
  },
};

// ───────────────────────────── pułapka 3: stabilny, ale przesunięty ─────────────────────────────

const T3_N = [TRAP_N.perDay, TRAP_N.perDay * 10];

interface T3 {
  cloud: Cloud;
}

const t3Demo: Demo<T3> = {
  params: [{ id: 'n', label: 'Sesji z beta dziennie', kind: 'slider', default: T3_N[0], values: T3_N, format: fmtInt }],
  intro: `${dni(TRAP_N.days)} raportu z kanału beta, jeden dzień nad drugim (pierwszy na dole).`,
  init(env) {
    const n = num(env.params.n, T3_N[0]);
    return { cloud: drawCloud(env.rng(STREAM_TRAP + 20), SHARES_BETA, n, TRAP_N.days) };
  },
  view(s) {
    return stripScene({
      values: s.cloud.ms,
      domain: [16, 22],
      rowName: (i) => `dzień ${fmtInt(i + 1)}`,
      title: `${dni(TRAP_N.days)} z beta, po ${sesjiDop(s.cloud.n)} dziennie`,
      caption: 'Każdy wiersz to jeden dzień. Pomarańczowa linia: średnia dni, przerywana: prawda.',
    });
  },
  readouts(s): Readout[] {
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of s.cloud.ms) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    const st = cloudStats(s.cloud);
    return [
      { label: 'najniższy dzień', text: ms(lo), value: lo },
      { label: 'najwyższy dzień', text: ms(hi), value: hi },
      { label: `średnia z ${dni(TRAP_N.days)}`, text: ms(st.cx), value: st.cx },
      { label: 'prawda', text: ms(TRUTH.ms), value: TRUTH.ms, strong: true },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

const SE_100 = seMean(BETA.sd, TRAP_N.perDay);

export const traps: Trap[] = [
  {
    id: 'duza-proba',
    title: 'Duża próba usprawiedliwia wszystko',
    claim: `„Mamy ${sesji(TRAP_N.big)} z beta, błąd standardowy ${ms(SE_BIG)}, więc wynik jest pewny”.`,
    body: `Błąd standardowy mierzy tylko typową wielkość błędu losowego: rozrzut wyników wokół ich własnego środka. Przy ${sesjach(TRAP_N.big)} rzeczywiście jest malutki. Ale środek wyników z beta leży przy ${ms(BETA.ms)}, a prawda przy ${ms(TRUTH.ms)}. Zasięg błędu (19 z 20), czyli ± ${RANGE_TXT}, kurczy się wokół złego punktu i przy ${sesjach(TRAP_N.big)} mija prawdę o ok. ${bledow(Math.round(Math.abs(BETA.ms - TRUTH.ms) / SE_BIG))}. Duża próba daje pewność co do kanału beta, nie co do całej Stacji. Obciążenia nie naprawi liczebność, tylko inny sposób wybierania sesji.`,
    watch: 'Przesuń suwak liczebności do końca. Patrz, jak pasek zasięgu błędu kurczy się wokół kulki, a przerywana linia prawdy zostaje daleko obok.',
    demo: t1Demo,
    fix: { lessonId: '5.12', text: 'Skąd biorą się obciążenia doboru i jak je rozpoznać' },
  },
  {
    id: 'blad-standardowy',
    title: 'Błąd standardowy jako odległość od prawdy',
    claim: `„Błąd standardowy to ${ms(SE_100)}, więc jestem najwyżej ok. ${fmtNum(Math.ceil(RANGE_K * SE_100), 0)} ms od prawdy”.`,
    body: `Błąd standardowy liczy się z rozrzutu sesji i liczebności próby. Mówi, jak daleko typowo leży wynik od środka, wokół którego rozrzucają się wyniki z kolejnych prób. O tym, czy ten środek pokrywa się z prawdą, nie wie nic. Bez obciążenia błąd standardowy rzeczywiście opisuje odległość od prawdy. Z obciążeniem wynik = prawda + przesunięcie + błąd losowy, a przesunięcia z samej próby nie widać: w kanale beta wynosi ${ms(Math.abs(BETA.ms - TRUTH.ms))}, czyli ${fmtFixed(Math.abs(BETA.ms - TRUTH.ms) / SE_100, 1)} błędu standardowego przy ${sesjach(TRAP_N.perDay)}.`,
    watch: 'Porównaj odczyt „błąd standardowy” z „średnią odległością od prawdy” w kanale beta, a potem przełącz źródło na całą Stację.',
    demo: t2Demo,
    fix: { lessonId: '6.4', text: 'Błąd łączny: przesunięcie i rozrzut razem' },
  },
  {
    id: 'stabilnosc',
    title: 'Stabilny wynik to dobry wynik',
    claim: `„Od ${dni(TRAP_N.days)} wynik stoi w miejscu: ${fmtNum(BETA.ms, 1)} ± ${fmtNum(SE_100, 1)} ms. Skoro jest taki stabilny, musi być dobry”.`,
    body: `Stabilność z dnia na dzień to mały błąd losowy: każdy dzień to nowa próba z tego samego źródła, więc wyniki skupiają się wokół tego samego środka. Ale ten środek to środek kanału beta (${ms(BETA.ms)}), a nie całej Stacji (${ms(TRUTH.ms)}). Obciążone źródło jest tak samo stabilne jak dobre — powtarza ten sam błąd codziennie. Obciążenie wykrywa się inaczej: porównując skład próby (np. sprzęt) ze składem całości.`,
    watch: 'Patrz na odstęp między pomarańczową linią średniej a przerywaną linią prawdy. Zmień liczbę sesji dziennie: dni skupią się ciaśniej, odstęp zostanie.',
    demo: t3Demo,
    fix: { lessonId: '5.23', text: 'Porównanie składu próby z całością' },
  },
];

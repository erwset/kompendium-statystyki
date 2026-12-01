/**
 * Pułapki 9.8: „iloraz szans 2 to dwa razy częściej” (suwak: od ilu minut porównujemy) oraz „wydłużmy sesję,
 * a kurs się podwoi” (ukryte zaangażowanie i wymuszenie +10 minut).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { B0_R, B1_R, N_BIG, SHIFT, chance, drawEngagementWorld, drawModelWorld, fitCloud, oddsOf, rd, type Cloud } from './model';
import { WIDE, binMarksOf, sceneOf } from './scene';

// ───────────── 1. iloraz szans a ryzyko względne ─────────────

const relRisk = (from: number): number => chance(B0_R, B1_R, from + SHIFT) / chance(B0_R, B1_R, from);
const orOf = (from: number): number => oddsOf(B0_R, B1_R, from + SHIFT) / oddsOf(B0_R, B1_R, from);

const ratioDemo: Demo<{ from: number }> = {
  params: [{ id: 'od', label: 'od ilu minut porównujemy', kind: 'slider', default: 20, min: 0, max: 50, step: 1, format: (v) => `${fmtInt(v)} min` }],
  init: (env) => ({ from: Math.round(Number(env.params.od)) }),
  view: (s) => sceneOf({
    lay: WIDE, curves: [{ key: 'm', b0: B0_R, b1: B1_R, color: 'orange' }], probes: { b0: B0_R, b1: B1_R, ms: [s.from, s.from + SHIFT], pair: true },
    caption: 'Dwa punkty różnią się o 10 minut. Kurs w prawym jest 2 razy większy, szansa nie.',
  }),
  readouts: (s) => {
    const p1 = chance(B0_R, B1_R, s.from), p2 = chance(B0_R, B1_R, s.from + SHIFT), rr = relRisk(s.from), or = orOf(s.from);
    return [
      { label: `szansa powrotu przy ${fmtInt(s.from)} min`, text: fmtPct(p1, 1), value: p1 },
      { label: `szansa powrotu przy ${fmtInt(s.from + SHIFT)} min`, text: fmtPct(p2, 1), value: p2 },
      { label: 'ryzyko względne (szansa po / szansa przed)', text: fmtFixed(rr, 2), value: rr, strong: true },
      { label: 'iloraz szans (kurs po / kurs przed)', text: fmtFixed(or, 2), value: or },
    ];
  },
  intro: 'Przesuwaj suwak od 0 do 50 minut. Iloraz szans stoi w miejscu, a ryzyko względne się zmienia.',
};

// ───────────── 2. zaangażowanie ukryte za minutami ─────────────

interface EngState { c0: Cloud; c1: Cloud; shown: Cloud; shifted: boolean; engaged: boolean }
const shareOf = (c: Cloud): number => c.returned.reduce((a, b) => a + b, 0) / c.returned.length;

const engagementDemo: Demo<EngState> = {
  params: [
    { id: 'zaangazowanie', label: 'ukryte zaangażowanie', kind: 'toggle', default: true },
    { id: 'wymus', label: 'wymuś +10 minut każdemu graczowi', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const engaged = Boolean(env.params.zaangazowanie), shifted = Boolean(env.params.wymus);
    const draw = (shift: number): Cloud => (engaged ? drawEngagementWorld(env, N_BIG, shift) : drawModelWorld(env, N_BIG, undefined, shift));
    const c0 = draw(0), c1 = draw(SHIFT);
    return { c0, c1, shown: shifted ? c1 : c0, shifted, engaged };
  },
  view: (s) => {
    const f = fitCloud(s.shown), lay = { ...WIDE, xMax: 70 };
    return sceneOf({
      lay, cloud: s.shown, marks: binMarksOf(s.shown, 70).marks, markLabels: false, curves: [{ key: 'm', b0: f.b0, b1: f.b1, color: 'orange' }],
      caption: s.shifted ? 'Wszystkie kulki przesunięte o 10 minut w prawo; kto wrócił, ten nadal wrócił.' : 'Kulki to gracze; pomarańczowa krzywa jest dopasowana do nich.',
    });
  },
  readouts: (s) => {
    const f = fitCloud(s.shown), or = Math.exp(rd(f.b1, 4) * SHIFT); // ze współczynnika zaokrąglonego jak w kroku 6 i piaskownicy
    return [
      { label: 'iloraz szans na 10 minut z pokazanych graczy', text: fmtFixed(or, 2), value: or, strong: true },
      { label: 'odsetek powrotów bez wymuszania', text: fmtPct(shareOf(s.c0), 1), value: shareOf(s.c0) },
      { label: 'odsetek powrotów po dołożeniu 10 minut', text: fmtPct(shareOf(s.c1), 1), value: shareOf(s.c1), strong: s.shifted },
    ];
  },
  intro: `Zostaw zaangażowanie włączone i włącz „wymuś +10 minut”. Potem wyłącz zaangażowanie i powtórz. Odsetki powrotów porównuj w odczytach: ${fmtInt(N_BIG)} graczy, to samo losowanie.`,
};

export const traps: Trap[] = [
  {
    id: '9.8-t1', title: 'Iloraz szans 2 to nie „dwa razy częściej”',
    claim: '„Iloraz szans wynosi 2, więc gracze z pierwszą sesją dłuższą o 10 minut wracają dwa razy częściej.”',
    body: `Kusi, bo „iloraz” brzmi jak „ile razy więcej”. Ale [[iloraz szans]] dzieli **kursy**, nie szanse: podwaja się kurs (wrócili / nie wrócili), a szansa rośnie o inny mnożnik (to [[ryzyko względne]]), zależnie od miejsca na krzywej. Z ${fmtPct(chance(B0_R, B1_R, 0), 0)} do ${fmtPct(chance(B0_R, B1_R, SHIFT), 1)} to razy ${fmtNum(rd(relRisk(0), 2), 2)}, z ${fmtPct(chance(B0_R, B1_R, 20), 0)} do ${fmtPct(chance(B0_R, B1_R, 20 + SHIFT), 1)} to razy ${fmtNum(rd(relRisk(20), 2), 2)}, z ${fmtPct(chance(B0_R, B1_R, 30), 1)} do ${fmtPct(chance(B0_R, B1_R, 30 + SHIFT), 0)} to razy ${fmtNum(rd(relRisk(30), 2), 2)}, a iloraz szans cały czas wynosi ${fmtFixed(orOf(0), 2)}. Blisko „dwa razy częściej” jest tylko tam, gdzie powroty są rzadkie.`,
    watch: 'Przesuń suwak „od ilu minut porównujemy” od 0 do 50 i patrz, jak zmienia się ryzyko względne, gdy iloraz szans stoi w miejscu.',
    demo: ratioDemo,
    fix: { lessonId: '7.5', text: 'Kurs, iloraz szans i ryzyko względne' },
  },
  {
    id: '9.8-t2', title: 'Dłuższa sesja nie podwoi kursu na zamówienie',
    claim: '„Wydłużmy pierwszą sesję o 10 minut, a kurs powrotu się podwoi.”',
    body: 'Kusi, bo model mówi: „+10 minut, kurs razy 2”. Ale współczynnik porównuje **różnych graczy**: ci zaangażowani i grają dłużej, i częściej wracają. Jeśli zaangażowania nie widać w danych, minuty tylko je zdradzają i same niczego nie zmieniają. W pokazie model dopasowany do takich graczy daje iloraz szans wyraźnie większy od 1, a mimo to „wymuś +10 minut” przesuwa wszystkich w prawo, a odsetek powrotów nie drga. Czy minuty w ogóle działają, rozstrzygnie dopiero losowy przydział, nie sama regresja.',
    watch: 'Zostaw „ukryte zaangażowanie” włączone i włącz „wymuś +10 minut”: kulki przesuną się w prawo, a odsetek powrotów zostanie. Potem wyłącz zaangażowanie i powtórz: tam, gdzie minuty naprawdę działają, odsetek się zmienia.',
    demo: engagementDemo,
    fix: { lessonId: '11.3', text: 'Losowy przydział jako sprawdzian przyczyny' },
  },
];

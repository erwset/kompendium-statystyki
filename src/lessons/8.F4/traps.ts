/**
 * Lekcja 8.F4 — pułapka: „korelacja z awarią to tylko 0,21 — słaby związek” (korelacja z kolumną 0/1 zależy od udziału awarii).
 * Pokaz liczony wzorem, bez losowania: stała różnica średnich (jedno odchylenie), suwak udziału awarii.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import { flatCamera } from '../../engine/testCard';
import type { Demo, LabelItem, Readout, Trap } from '../../engine/types';
import { TRAP_D, TRAP_MEAN, TRAP_SD, TRAP_SHARES, TRAP_SHARE_DEFAULT, rFromD } from './model';

const CAM = flatCamera(22, 12, [0, 0.5, 0]);
const DOMAIN: [number, number] = [8, 36];
const X0 = -9.5;
const X1 = 9.5;
const BASE = -3.2;
const H0 = 7.5;
const x = linearScale(DOMAIN, [X0, X1]);
const curve = (mean: number, share: number): Array<[number, number, number]> =>
  Array.from({ length: 121 }, (_, i) => {
    const v = DOMAIN[0] + ((DOMAIN[1] - DOMAIN[0]) * i) / 120;
    return [x(v), BASE + H0 * share * Math.exp(-0.5 * ((v - mean) / TRAP_SD) ** 2), 0];
  });

interface ShareState {
  share: number;
}

const rAt = (sharePct: number): number => rFromD(TRAP_D, sharePct / 100);

const shareDemo: Demo<ShareState> = {
  intro: `Dwie grupy sesji o tym samym rozrzucie (odchylenie ${fmtNum(TRAP_SD, 1)} ms); różnica średnich zawsze wynosi ${fmtNum(TRAP_D, 0)} odchylenie, czyli ${fmtNum(TRAP_D * TRAP_SD, 1)} ms. Pole pod krzywą to udział grupy. Zmieniaj udział awarii i patrz na odczyt korelacji.`,
  params: [{ id: 'share', label: 'udział sesji z awarią (%)', kind: 'slider', default: TRAP_SHARE_DEFAULT, min: 1, max: 50, step: 1, format: (v) => fmtInt(v) }],
  init: (env) => ({ share: Number(env.params.share) }),
  view: (s) => {
    const p = s.share / 100;
    const mOk = TRAP_MEAN;
    const mFail = TRAP_MEAN + TRAP_D * TRAP_SD;
    const labels: LabelItem[] = [
      { key: 'ok', pos: [x(mOk) - 0.4, BASE + H0 * (1 - p) + 0.6, 0], text: `bez awarii: ${fmtPct(1 - p)}`, style: 'value', color: 'blue', anchor: 'right' },
      { key: 'fail', pos: [x(mFail) + 0.4, BASE + H0 * p + 0.6, 0], text: `awaria: ${fmtPct(p)}`, style: 'value', color: 'orange', anchor: 'left' },
      { key: 'diff', pos: [0, 6.4, 0], text: `różnica średnich: ${fmtNum(TRAP_D, 0)} odchylenie`, style: 'title', anchor: 'center', keepLit: true },
    ];
    return {
      camera: CAM,
      actors: [
        { kind: 'lines', id: 't1-curves', series: [{ key: 'ok', points: curve(mOk, 1 - p), color: 'blue', width: 3 }, { key: 'fail', points: curve(mFail, p), color: 'orange', width: 3 }] },
        { kind: 'axis', id: 't1-axis', from: [X0, BASE, 0], to: [X1, BASE, 0], ticks: axisTicks(DOMAIN, 5, (v) => fmtNum(v)), title: 'czas klatki sesji (ms)' },
        { kind: 'labels', id: 't1-labels', items: labels },
      ],
      caption: 'Rozkłady czasu klatki: pole pod krzywą to udział grupy, odległość między szczytami się nie zmienia.',
    };
  },
  readouts: (s) => {
    const r = rAt(s.share);
    const out: Readout[] = [
      { label: 'udział sesji z awarią', text: fmtPct(s.share / 100), value: s.share / 100 },
      { label: 'różnica średnich', text: `${fmtFixed(TRAP_D * TRAP_SD, 1)} ms`, value: TRAP_D * TRAP_SD },
      { label: 'd Cohena', text: fmtFixed(TRAP_D, 2), value: TRAP_D },
      { label: 'korelacja punktowo-dwuseryjna', text: fmtFixed(r, 2), value: r, strong: true },
    ];
    return out;
  },
};

const [rHalf, rRare] = TRAP_SHARES.map(rAt);

export const traps: Trap[] = [
  {
    id: '8.F4-t1',
    title: 'Korelacja z awarią jest mała, więc związek jest słaby',
    claim: `Korelacja z awarią to tylko ${fmtFixed(rRare, 2)} — słaby związek.`,
    body: `Korelację czyta się inaczej niż różnicę średnich. Przy kolumnie tak/nie zależy ona od udziału „tak”. Ta sama różnica średnich (${fmtNum(TRAP_D, 0)} odchylenie) daje korelację ${fmtFixed(rHalf, 2)}, gdy awarii jest ${fmtPct(TRAP_SHARES[0] / 100)}, i tylko ${fmtFixed(rRare, 2)}, gdy jest ich ${fmtPct(TRAP_SHARES[1] / 100)}. Jedno odchylenie to duża zmiana: d Cohena zostaje takie samo. Siłę podawaj różnicą w ms albo d; korelację z kolumną tak/nie zawsze razem z udziałem „tak”.`,
    watch: `Przesuń udział awarii z ${fmtPct(TRAP_SHARES[1] / 100)} do ${fmtPct(TRAP_SHARES[0] / 100)}: korelacja rośnie z ${fmtFixed(rRare, 2)} do ${fmtFixed(rHalf, 2)}, a różnica średnich i d Cohena stoją w miejscu.`,
    demo: shareDemo,
    fix: { lessonId: '7.5', text: 'Wielkość efektu' },
  },
];

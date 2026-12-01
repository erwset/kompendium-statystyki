/**
 * Lekcja 3.19 — pułapki: „przy dużym n wszystko jest dzwonem” i „dobre w środku — dobre w ogonie”.
 */
import { fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { binomialDist, normalDist, poissonDist } from '../../stats/dist';
import { ALARM_AT, ALARM_MEAN, RARE_P, TRAP_N, alarmTail, cdfGap, num, pairGap, shownGap, trapFacts } from './model';
import { PANEL_CAM, SMALL_BOX, fmtGap, pairPanel, panelActors } from './scene';
import { fmtTail, tailReadout } from './sandbox';

const ROUND2 = (x: number): number => { const e = Math.floor(Math.log10(x)) - 1; return Math.round(x / 10 ** e) * 10 ** e; };

// ─────────────────────────── pułapka 1 ───────────────────────────

const P_VALUES = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.15];
const F1 = trapFacts(RARE_P);
const F_END = trapFacts(P_VALUES[P_VALUES.length - 1]);
interface T1 { p: number; target: 'normal' | 'poisson' }
const pair1 = (s: T1) => {
  const B = binomialDist(TRAP_N, s.p), m = TRAP_N * s.p;
  return s.target === 'normal' ? { from: B, to: normalDist(m, Math.sqrt(m * (1 - s.p))), offset: 0, scale: 1 } : { from: B, to: poissonDist(m), offset: 0, scale: 1 };
};
const demo1: Demo<T1> = {
  params: [
    { id: 'p', label: 'Szansa błędu w jednej sesji p', kind: 'slider', default: RARE_P, values: P_VALUES, min: P_VALUES[0], max: P_VALUES[P_VALUES.length - 1], format: (v) => fmtNum(v, 3) },
    { id: 'cel', label: 'Strzałka na panelu', kind: 'choice', default: 'normal', options: [{ value: 'normal', label: 'dwumianowy → normalny (z poprawką)' }, { value: 'poisson', label: 'dwumianowy → Poissona' }] },
  ],
  init: (env) => ({ p: num(env.params.p, RARE_P), target: env.params.cel === 'poisson' ? 'poisson' : 'normal' }),
  view: (s) => {
    const p = pair1(s), gp = cdfGap(p, s.target === 'normal');
    return { camera: PANEL_CAM, actors: panelActors(pairPanel(p, gp, fmtGap(shownGap(gp))), SMALL_BOX),
      caption: `${fmtInt(TRAP_N)} sesji, szansa ${fmtNum(s.p, 3)}: słupki — dokładny rozkład dwumianowy, linia — ${s.target === 'normal' ? 'dzwon' : 'rozkład Poissona'}.` };
  },
  readouts: (s) => {
    const f = trapFacts(s.p);
    return [
      { label: 'n × p × (1 − p)', text: fmtNum(f.npq, 3), value: f.npq },
      { label: 'największa różnica: dzwon z poprawką', text: fmtGap(shownGap(f.toNormal)), value: shownGap(f.toNormal), strong: s.target === 'normal' },
      { label: 'największa różnica: Poisson', text: fmtGap(shownGap(f.toPoisson)), value: shownGap(f.toPoisson), strong: s.target === 'poisson' },
      tailReadout('szansa „zero błędów”: dokładnie', f.zeroExact),
      tailReadout('szansa „zero błędów”: Poisson', f.zeroPoisson),
      tailReadout('szansa „zero błędów”: dzwon (pole do 0,5)', f.zeroBell),
    ];
  },
  intro: 'Przesuwaj szansę błędu p w prawo i patrz na obie różnice. Przełącz strzałkę na panelu, żeby zobaczyć, które przybliżenie gdzie pasuje.',
};

// ─────────────────────────── pułapka 2 ───────────────────────────

const T = alarmTail();
const MID = pairGap('poisson>normal', ALARM_MEAN, true);
interface T2 { at: number; logY: boolean }
const PAIR2 = { from: poissonDist(ALARM_MEAN), to: normalDist(ALARM_MEAN, Math.sqrt(ALARM_MEAN)), offset: 0, scale: 1 };
const demo2: Demo<T2> = {
  params: [
    { id: 'prog', label: 'Próg alarmu (błędy na godzinę)', kind: 'slider', default: ALARM_AT, min: 25, max: 45, step: 1, format: (v) => fmtInt(v) },
    { id: 'logY', label: 'Oś pionowa logarytmiczna', kind: 'toggle', default: true },
  ],
  init: (env) => ({ at: Math.round(num(env.params.prog, ALARM_AT)), logY: env.params.logY !== false }),
  view: (s) => ({ camera: PANEL_CAM, actors: panelActors(pairPanel(PAIR2, MID, fmtGap(shownGap(MID)), { threshold: s.at - 0.5, logY: s.logY }), SMALL_BOX),
    caption: `Średnio ${fmtInt(ALARM_MEAN)} błędów na godzinę: słupki — rozkład Poissona, linia — dzwon; przerywana linia — próg (od ${fmtNum(s.at - 0.5)}).` }),
  readouts: (s) => {
    const t = alarmTail(ALARM_MEAN, s.at);
    return [
      { label: 'największa różnica dystrybuant (cały rozkład)', text: fmtGap(shownGap(MID)), value: shownGap(MID) },
      { label: `szansa ≥ ${fmtInt(s.at)}: dokładnie`, text: fmtTail(t.exact), value: t.exact },
      { label: `szansa ≥ ${fmtInt(s.at)}: dzwon z poprawką`, text: fmtTail(t.bell), value: t.bell },
      { label: 'iloraz: dokładnie / dzwon', text: fmtFixed(t.ratio, 2), value: t.ratio, strong: true },
      { label: 'fałszywy alarm raz na (godzin): dokładnie / dzwon', text: `${fmtInt(ROUND2(1 / t.exact))} / ${fmtInt(ROUND2(1 / t.bell))}` },
    ];
  },
  intro: 'Przesuwaj próg od 25 do 45. Największa różnica dystrybuant stoi w miejscu, a iloraz szans ogona rośnie.',
};

export const traps: Trap[] = [
  {
    id: 'duze-n',
    title: 'Przy dużym n wszystko jest dzwonem',
    claim: `„${fmtInt(TRAP_N)} sesji to dużo, liczbę sesji z błędem (1 na ${fmtInt(1 / RARE_P)}) policzę z dzwonu.”`,
    body: `O kształcie decyduje n × p × (1 − p), a nie samo n: ${fmtInt(TRAP_N)} × ${fmtNum(RARE_P, 3)} × ${fmtNum(1 - RARE_P, 3)} = ${fmtNum(F1.npq, 3)}. Przy średniej ok. 1 błędu słupki są skośne i przyklejone do zera, więc dzwon nie ma z czego się ułożyć.\n\nDzwon z poprawką na ciągłość różni się od dokładnego rozkładu o ${fmtGap(shownGap(F1.toNormal))} (najwięcej przy zerze: dzwon kładzie ${fmtFixed(F1.toNormal.toCdf, 3)} pola poniżej −0,5, czyli na ujemne liczby błędów) i daje szansę „zero błędów” ${fmtFixed(F1.zeroBell, 3)} zamiast ${fmtFixed(F1.zeroExact, 3)}. Rozkład Poissona (lekcja 3.5) różni się o ${fmtGap(shownGap(F1.toPoisson))}, a szansę zera daje ${fmtFixed(F1.zeroPoisson, 3)}.`,
    watch: `Przesuwaj p w prawo. Dzwon poprawia się, gdy n × p × (1 − p) rośnie, a Poisson się psuje: przy p = ${fmtNum(P_VALUES[P_VALUES.length - 1])} dzwon różni się o ${fmtGap(shownGap(F_END.toNormal))}, a Poisson o ${fmtGap(shownGap(F_END.toPoisson))}.`,
    demo: demo1,
    fix: { lessonId: '8.A', text: 'Dokładny test dwumianowy' },
  },
  {
    id: 'srodek-ogon',
    title: 'Dobre w środku — dobre w ogonie',
    claim: `„Przy średniej ${fmtInt(ALARM_MEAN)} dzwon pasuje do Poissona z różnicą ${fmtGap(shownGap(MID))}, więc szansę ≥ ${fmtInt(ALARM_AT)} też policzę dzwonem.”`,
    body: `Największa różnica dystrybuant mierzy błąd w liczbach bezwzględnych i zwykle pada blisko środka. W ogonie szanse są rzędu tysięcznych, więc liczy się iloraz: dokładnie ${fmtTail(T.exact)}, z dzwonu ${fmtTail(T.bell)} — dzwon zaniża ${krotnie(T.ratio)}.\n\nW praktyce: fałszywy alarm zdarzy się raz na ok. ${fmtInt(ROUND2(1 / T.exact))} godzin, a nie raz na ${fmtInt(ROUND2(1 / T.bell))}, jak obiecuje dzwon. Progi alarmów licz dokładnym rozkładem.`,
    watch: 'Przy osi logarytmicznej widać, że ogon dzwonu opada szybciej niż słupki. Przesuń próg w prawo i patrz na iloraz.',
    demo: demo2,
    fix: { lessonId: '10.6', text: 'Progi alarmów' },
  },
];

/**
 * Lekcja 8.I1 — pułapki: urwania powiązane z odejściem (utrata logów) i ogon krzywej na garstce narażonych.
 * Kohorta z tego samego strumienia co kroki; średnie z 200 kohort — wspólne z zadaniem 3 (lossRatesFor).
 */
import { fmtInt, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, LabelItem, Trap } from '../../engine/types';
import { BATCH, CHECK_DAYS, COHORT_N, DAY, LOSS_DAYS, LOSS_TRAP, LOSS_VALUES, STREAM_BATCH, STREAM_COHORT, WINDOW, atRiskAt, cohortData, drawCohortRaw, lossRatesFor, observe, pointAt, trueSurvival, type Survival } from './model';
import { SOLO_CURVE, SOLO_LIFE, curve, frameOf, lifelines } from './scene';

const CAM = flatCamera(20, 14);
const F30 = frameOf(SOLO_LIFE, SOLO_CURVE, WINDOW);
const TRUTH7 = trueSurvival(DAY);

// ───────────────────────────── 1: urwania z utratą logów ─────────────────────────────

interface LossState {
  on: boolean;
  obs: Survival;
  avg0: number;
  avg1: number;
}
const lossDemo: Demo<LossState> = {
  params: [{ id: 'utrata', label: `${fmtPct(LOSS_TRAP)} odejść z utratą logów`, kind: 'toggle', default: false }],
  init: (env) => {
    const on = Boolean(env.params.utrata);
    const raw = cohortData(env.seed, env.rng(STREAM_COHORT)).raw;
    const avg = lossRatesFor(env.seed, () => env.rng(STREAM_BATCH));
    return { on, obs: observe(raw, WINDOW, on ? LOSS_TRAP : 0), avg0: avg[0], avg1: avg[LOSS_VALUES.indexOf(LOSS_TRAP)] };
  },
  view: (s) => ({
    camera: CAM,
    actors: [...lifelines(F30, s.obs), ...curve(F30, s.obs, { band: true, mark: DAY, truth: (t) => trueSurvival(t) })],
    caption: s.on ? 'Część odchodzących zniknęła z logów przed odejściem — w danych wyglądają na urwanych.' : 'Urwania tylko z eksportu: gracze, którzy jeszcze grają.',
  }),
  readouts: (s) => {
    const p = pointAt(s.obs, DAY);
    return [
      { label: `odsetek w dniu ${fmtInt(DAY)} (to losowanie)`, text: fmtPct(p.survival, 1), value: p.survival, strong: true },
      { label: `średnio z ${fmtInt(BATCH)} kohort`, text: fmtPct(s.on ? s.avg1 : s.avg0, 1), value: s.on ? s.avg1 : s.avg0 },
      { label: 'prawda z generatora', text: fmtPct(TRUTH7, 1), value: TRUTH7 },
    ];
  },
  intro: 'Włącz utratę logów: część odejść zamienia się w „urwania” na dzień–dwa przed odejściem.',
};

// ───────────────────────────── 2: ogon na garstce narażonych ─────────────────────────────

interface TailState {
  show: boolean;
  obs: Survival;
}
const tailDemo: Demo<TailState> = {
  params: [
    { id: 'narazeni', label: 'pokaż narażonych', kind: 'toggle', default: false },
    { id: 'n', label: 'Liczba graczy', kind: 'slider', default: COHORT_N, values: [100, COHORT_N, 2000], format: (v) => fmtInt(v) },
  ],
  init: (env) => ({ show: Boolean(env.params.narazeni), obs: observe(drawCohortRaw(env.rng(STREAM_COHORT), Number(env.params.n))) }),
  view: (s) => {
    const items: LabelItem[] = [{ key: 'tytul', pos: [SOLO_CURVE.x0, SOLO_CURVE.y0 - 0.4, 0], text: 'narażeni:', style: 'muted', anchor: 'left', opacity: s.show ? 1 : 0 }];
    for (const d of CHECK_DAYS) items.push({ key: `n${d}`, pos: [F30.x(d), SOLO_CURVE.y0 - 0.4, 0], text: fmtInt(atRiskAt(s.obs, d)), style: 'value', color: 'accent', anchor: 'center', opacity: s.show ? 1 : 0 });
    return {
      camera: CAM,
      actors: [...lifelines(F30, s.obs), ...curve(F30, s.obs, { band: true, mark: CHECK_DAYS[CHECK_DAYS.length - 1] }), { kind: 'labels', id: 'narazeni', items }],
      caption: 'Pas 95% wokół krzywej: patrz, jak rośnie w ogonie.',
    };
  },
  readouts: (s) => {
    const last = CHECK_DAYS[CHECK_DAYS.length - 1];
    const p = pointAt(s.obs, last);
    return [
      { label: `odsetek w dniu ${fmtInt(last)}`, text: fmtPct(p.survival, 1), value: p.survival, strong: true },
      { label: 'przedział 95%', text: `${fmtPct(p.lower, 1)} – ${fmtPct(p.upper, 1)}` },
      { label: `narażeni w dniu ${fmtInt(last)}`, text: fmtInt(p.atRisk), value: p.atRisk },
    ];
  },
  intro: 'Włącz liczby narażonych i zmieniaj liczbę graczy: ogon zwęża się dopiero przy dużej kohorcie.',
};

export const traps: Trap[] = [
  {
    id: 'utrata-logow',
    title: 'Każde urwanie jest niewinne?',
    claim: '„Urwani to po prostu gracze, którzy jeszcze grają — wszystko jedno, dlaczego dane się urwały.”',
    body: `Kaplan–Meier zakłada, że urwany gracz ma takie same widoki na przetrwanie jak ci, którzy zostali w danych. Gdy część odchodzących ma awarię i znika z logów do ${fmtInt(LOSS_DAYS)} dni przed odejściem, wygląda na urwanych: ich odejście nie robi schodka, a krzywa idzie w górę. Taki zbiór trzeba naprawić (oznaczyć odejścia po utracie logów) albo przynajmniej sprawdzić, czy urwania nie skupiają się po awariach (zob. 12.11).`,
    watch: `Włącz przełącznik i porównaj odsetek w dniu ${fmtInt(DAY)} z prawdą (linia przerywana): średnia z ${fmtInt(BATCH)} kohort pod sceną pokazuje, że to nie przypadek jednego losowania.`,
    demo: lossDemo,
    fix: { lessonId: '5.12', text: 'Utrata logów przy awarii' },
  },
  {
    id: 'ogon',
    title: 'Ogon krzywej jest równie pewny?',
    claim: `„Po ${fmtInt(CHECK_DAYS[CHECK_DAYS.length - 1])} dniach zostaje tyle, ile pokazuje krzywa — tak wygląda długi ogon.”`,
    body: `W dniu ${fmtInt(CHECK_DAYS[CHECK_DAYS.length - 1])} narażeni są tylko gracze, którzy dołączyli w pierwszych ${fmtInt(WINDOW - CHECK_DAYS[CHECK_DAYS.length - 1])} dniach okna i jeszcze grają. Każde odejście to wtedy duży schodek, a przedział jest szeroki; ostatni schodek może nawet spaść do zera, gdy odejdzie ostatni narażony. Odsetek raportuj tam, gdzie narażonych jest co najmniej kilkudziesięciu, a w ogonie podawaj liczbę narażonych.`,
    watch: 'Włącz „pokaż narażonych” i przesuń liczbę graczy: przy małej kohorcie pas w ogonie jest bardzo szeroki.',
    demo: tailDemo,
    fix: { lessonId: '6.5', text: 'Przedział ufności' },
  },
];

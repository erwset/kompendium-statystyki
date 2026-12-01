/**
 * Lekcja 7.11 — piaskownica: wybór naruszenia, jego suwaki, wybór testu i dwie akcje po 100 eksperymentów.
 * Ustawienia domyślne = krok 2 (20 sesji × 10 próbek, test na próbkach) i ten sam strumień, więc te same liczby.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  BUILD_EFFECT_MS, EXPERIMENTS, ICC_SHOWN, KSZTALT, PROBKI, ROZRZUTY, STREAM, SZEREG, batchGen, countAlarms, deff, firstWorld, groupSizes, logsPossible, streamOf,
  type Alarms, type Scenario, type TestKind, type Violation, type World,
} from './model';
import { sceneOf, type Bar } from './scene';

export interface SandboxState {
  scn: Scenario;
  test: TestKind;
  world: World;
  falseAlarms: Alarms | null;
  power: Alarms | null;
}

const VIOLATIONS: { value: Violation; label: string }[] = [
  { value: 'wzorzec', label: 'nic nie złamane (wzorzec)' },
  { value: 'probki', label: 'próbki w sesjach' },
  { value: 'szereg', label: 'minuty w szeregu' },
  { value: 'rozrzuty', label: 'różne rozrzuty' },
  { value: 'ksztalt', label: 'długi ogon (długość sesji)' },
];
const TESTS: { value: TestKind; label: string }[] = [
  { value: 'wspolny', label: 'wspólne odchylenie (jak tasowanie z lekcji 7.1)' },
  { value: 'osobny', label: 'osobne błędy standardowe grup' },
  { value: 'srednie', label: 'na średnich sesji' },
  { value: 'logi', label: 'na logarytmach' },
];
const SIZE_RATIOS = [0.25, 0.5, 1, 2, 4];
const sizeLabel = (r: number): string => (r >= 1 ? `${fmtInt(r)} : 1` : `1 : ${fmtInt(1 / r)}`);

export function scenarioOf(env: Env): Scenario {
  const p = env.params;
  return {
    v: (p.naruszenie as Violation) ?? 'probki',
    sessions: Number(p.sesje ?? PROBKI.sessions),
    samples: Number(p.probki ?? PROBKI.samples),
    icc: Number(p.korelacja ?? ICC_SHOWN),
    phi: Number(p.pamiec ?? SZEREG.phi),
    sdRatio: Number(p.rozrzut ?? ROZRZUTY.ratio),
    sizeRatio: Number(p.liczebnosc ?? ROZRZUTY.big / ROZRZUTY.small),
    sigma: Number(p.sigma ?? KSZTALT.sigma),
    effect: false,
  };
}

const effectStream = (s: Scenario): number => (s.v === 'ksztalt' ? STREAM.moc : streamOf(s) + 50);

function* runAction(d: SandboxState, env: Env, effect: boolean): Generator<SandboxState, SandboxState, void> {
  const scn = { ...d.scn, effect };
  const gen = batchGen(scn, [d.test], env.rng(effect ? effectStream(scn) : streamOf(scn)));
  const put = (a: Alarms): SandboxState => (effect ? { ...d, power: a } : { ...d, falseAlarms: a });
  let r = gen.next();
  while (!r.done) {
    yield put(r.value[0]);
    r = gen.next();
  }
  return put(r.value[0]);
}

const pctOf = (a: Alarms | null): string => (a ? `${fmtCount(countAlarms(a), 'alarm', 'alarmy', 'alarmów')} na ${fmtInt(a.length)}` : 'jeszcze nie policzone');
const effectName = (s: Scenario): string => (s.v === 'ksztalt' ? `sesje „po” krótsze o ${fmtPct(KSZTALT.shrink)}` : `build skraca klatkę o ${fmtNum(-BUILD_EFFECT_MS, 1)} ms`);

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'naruszenie', label: 'Naruszenie', kind: 'choice', default: 'probki', options: VIOLATIONS },
    { id: 'test', label: 'Test', kind: 'choice', default: 'wspolny', options: TESTS },
    { id: 'sesje', label: 'Sesji na grupę', help: 'Wzorzec, próbki, kształt; w rozrzutach średnio na grupę.', kind: 'slider', default: PROBKI.sessions, values: [10, 20, 40, 50, 100, 200], format: (v) => fmtInt(v) },
    { id: 'probki', label: 'Próbek na sesję', kind: 'slider', default: PROBKI.samples, values: [1, 2, 5, 10, 20, 50, 100], format: (v) => fmtInt(v) },
    { id: 'korelacja', label: 'Korelacja w sesji', help: '0 = każda próbka z innej sesji.', kind: 'slider', default: ICC_SHOWN, values: [0, 0.1, 0.2, 0.3, ICC_SHOWN, 0.6, 0.7, 0.8, 0.9], format: (v) => fmtFixed(v, 2) },
    { id: 'pamiec', label: 'Pamięć szeregu', help: 'Ile odchylenia minuty przechodzi na następną.', kind: 'slider', default: SZEREG.phi, values: [0, 0.2, 0.4, 0.6, 0.8, 0.9, 0.95], format: (v) => fmtFixed(v, 2) },
    { id: 'rozrzut', label: 'Stosunek odchyleń po : przed', kind: 'slider', default: ROZRZUTY.ratio, min: 1, max: 5, step: 0.5, format: (v) => fmtFixed(v, 1) },
    { id: 'liczebnosc', label: 'Liczebności przed : po', kind: 'choice', default: String(ROZRZUTY.big / ROZRZUTY.small), options: SIZE_RATIOS.map((r) => ({ value: String(r), label: sizeLabel(r) })) },
    { id: 'sigma', label: 'Długość ogona (σ w skali logarytmicznej)', kind: 'slider', default: KSZTALT.sigma, min: 0.2, max: 2, step: 0.1, format: (v) => fmtFixed(v, 1) },
  ],
  init: (env) => {
    const scn = scenarioOf(env);
    return { scn, test: (env.params.test as TestKind) ?? 'wspolny', world: firstWorld(scn, env), falseAlarms: null, power: null };
  },
  view: (d) => {
    const bars: Bar[] = [
      { key: 'fa', label: 'bez efektu', rate: d.falseAlarms ? countAlarms(d.falseAlarms) / EXPERIMENTS : null, color: 'accent' },
      { key: 'moc', label: 'z efektem', rate: d.power ? countAlarms(d.power) / EXPERIMENTS : null, color: 'orange' },
    ];
    const grid = d.power ?? d.falseAlarms;
    return sceneOf({
      strip: { s: d.scn, w: d.world },
      grid: { alarms: grid ?? [], shown: grid ? grid.length : 0, title: d.power ? `${fmtInt(EXPERIMENTS)} światów z efektem` : `${fmtInt(EXPERIMENTS)} światów bez efektu` },
      bars,
      barsTitle: `alarmy na ${fmtInt(EXPERIMENTS)}: bez efektu i z efektem`,
      ranking: false,
      caption: d.power ? `Siatka: świat z efektem (${effectName(d.scn)}); fioletowe = trafny alarm.` : 'Siatka: świat bez efektu; fioletowe = fałszywy alarm. Uruchom akcje pod sceną.',
    });
  },
  readouts: (d) => {
    const out: Readout[] = [
      { label: 'fałszywe alarmy', text: pctOf(d.falseAlarms), strong: true, tag: 'alarm' },
      { label: 'moc', text: pctOf(d.power) },
    ];
    const s = d.scn;
    if (s.v === 'probki') {
      out.push({ label: 'efekt schematu', text: fmtFixed(deff(s.samples, s.icc), 2), value: deff(s.samples, s.icc) });
      out.push({ label: 'efektywna liczebność grupy', text: fmtFixed((s.sessions * s.samples) / deff(s.samples, s.icc), 1), value: (s.sessions * s.samples) / deff(s.samples, s.icc) });
    }
    if (s.v === 'rozrzuty') {
      const [nb, na] = groupSizes(s);
      out.push({ label: 'sesje przed i po', text: `${fmtInt(nb)} i ${fmtInt(na)}` });
    }
    if (d.test === 'srednie' && s.v !== 'probki') out.push({ label: 'uwaga', text: 'tu jedna wartość na jednostkę, więc to zwykły test' });
    if (d.test === 'logi' && !logsPossible(d.world)) out.push({ label: 'uwaga', text: 'wartości ≤ 0 — logarytm niemożliwy, liczony zwykły test' });
    return out;
  },
  actions: [
    { id: 'bez-efektu', label: `${fmtInt(EXPERIMENTS)} eksperymentów bez efektu`, run: (d, env) => runAction(d, env, false), progress: (d) => (d.falseAlarms?.length ?? 0) / EXPERIMENTS },
    { id: 'z-efektem', label: `${fmtInt(EXPERIMENTS)} z efektem`, run: (d, env) => runAction(d, env, true), progress: (d) => (d.power?.length ?? 0) / EXPERIMENTS },
  ],
  intro: `Wybierz naruszenie i test, potem uruchom „${fmtInt(EXPERIMENTS)} eksperymentów bez efektu” (fałszywe alarmy) i „z efektem” (moc). Każde naruszenie słucha swoich suwaków: próbki — sesje, próbki na sesję i korelacja; minuty — pamięć szeregu (zawsze ${fmtInt(SZEREG.minutes)} + ${fmtInt(SZEREG.minutes)} minut); rozrzuty — sesje, stosunek odchyleń i liczebności; długi ogon — sesje i σ. Ustawienia początkowe to krok 2.`,
};

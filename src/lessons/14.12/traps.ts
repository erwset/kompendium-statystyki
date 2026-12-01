/**
 * 14.12 — pułapki: AUC jako trafność wskazań, wyższe AUC jako lepszy model do kampanii, AUC na danych uczących.
 */
import { fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, CameraSpec, Demo, SceneSpec, Trap, Vec3 } from '../../engine/types';
import {
  AUC_POP, CROSS_FPR, D_POP, MODEL_A, MODEL_B, PREV_HIGH, PREV_LOW, RECALL_POP, TRAP_RECALL, bellsAuc, bellsAveragePrecision, bellsCurve, callsAt,
  fprAtRecall, precisionAt, tprAtFpr, type Bells,
} from './model';
import { ROC_SMALL, bellsLeft, callsTable, fr, plotScene, prCurve, uOf } from './scene';

// ── pułapka 1: ta sama krzywa ROC, inna częstość ──
const POP: Bells = { mu: D_POP, sd: 1 };
const trap1Demo: Demo<{ prev: number }> = {
  params: [{ id: 'rzadko', label: `odchodzi ${fmtPct(PREV_LOW)} (zamiast ${fmtPct(PREV_HIGH)})`, kind: 'toggle', default: false }],
  init: (env) => ({ prev: env.params.rzadko === true ? PREV_LOW : PREV_HIGH }),
  view: (s) => {
    const left = bellsLeft(POP), calls = callsAt(s.prev), roc = bellsCurve(POP);
    return plotScene({
      left, threshold: { u: uOf(left, POP.mu), label: 'próg' },
      roc: { box: ROC_SMALL, curve: roc, dot: [fprAtRecall(POP, RECALL_POP), RECALL_POP] },
      pr: { curve: prCurve(roc, (t, f) => precisionAt(s.prev, t, f)), dot: [RECALL_POP, calls.precision], base: s.prev },
      table: callsTable(calls, fmtPct(s.prev), AUC_POP, bellsAveragePrecision(POP, s.prev)),
      caption: 'Krzywa ROC po lewej stoi w miejscu; zmienia się krzywa precyzja–czułość i tabela.',
    });
  },
  readouts: (s) => {
    const c = callsAt(s.prev);
    return [{ label: 'AUC', text: fr(AUC_POP), value: AUC_POP, tag: 'roc' }, { label: `precyzja przy czułości ${fmtNum(RECALL_POP)}`, text: fr(c.precision), value: c.precision, tag: 'prog', strong: true }];
  },
};

// ── pułapka 2: dwie przecinające się krzywe ──
const CAM2: CameraSpec = { mode: 'ortho', position: [2, 0, 20], target: [2, 0, 0], viewHeight: 13, viewWidth: 22 };
const S = 10, X0 = -5, Y0 = -5;
const P = (f: number, t: number, range: number, z = 0.1): Vec3 => [X0 + (f / range) * S, Y0 + t * S, z];
const AUC_A = bellsAuc(MODEL_A), AUC_B = bellsAuc(MODEL_B);
const precAt = (b: Bells): number => precisionAt(PREV_LOW, TRAP_RECALL, fprAtRecall(b, TRAP_RECALL));
const LOW_FPR = 0.05, ZOOM = 0.25;

function trap2Scene(zoom: boolean): SceneSpec {
  const range = zoom ? ZOOM : 1;
  const curve = (b: Bells): Vec3[] => [P(0, 0, range), ...Array.from({ length: 60 }, (_, k) => {
    const f = (range * (k + 1)) / 60;
    return P(f, tprAtFpr(b, f), range);
  })];
  const ticks = [0, 0.5, 1].map((t) => ({ t, label: fmtNum(t * range, 3) }));
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'x', from: P(0, 0, range, 0), to: P(range, 0, range, 0), ticks, tickDir: [0, -1, 0], title: 'odsetek fałszywych alarmów', grid: { dir: [0, 1, 0], length: S } },
    { kind: 'axis', id: 'y', from: P(0, 0, range, 0), to: P(0, 1, range, 0), ticks: [{ t: 0 }, { t: 0.5, label: fmtNum(0.5) }, { t: 1, label: '1' }], tickDir: [-1, 0, 0], title: 'czułość', grid: { dir: [1, 0, 0], length: S } },
    { kind: 'lines', id: 'krzywe', series: [
      { key: 'a', points: curve(MODEL_A), color: 'blue', width: 3, tags: ['a'] },
      { key: 'b', points: curve(MODEL_B), color: 'orange', width: 3, tags: ['b'] },
      { key: 'przeciecie', points: [P(CROSS_FPR, 0, range, 0.05), P(CROSS_FPR, 1, range, 0.05)], color: 'muted', width: 1, dashed: true, tags: ['przeciecie'] },
    ] },
    { kind: 'labels', id: 'legenda', items: [
      { key: 'a', pos: [X0 + S + 0.6, 1.5, 0], text: `A: AUC ${fr(AUC_A)}`, color: 'blue', anchor: 'left' },
      { key: 'b', pos: [X0 + S + 0.6, 0.6, 0], text: `B: AUC ${fr(AUC_B)}`, color: 'orange', anchor: 'left' },
      { key: 'c', pos: [X0 + S + 0.6, -0.3, 0], text: `przecięcie: ${fr(CROSS_FPR)}`, style: 'muted', anchor: 'left' },
    ] },
  ];
  return {
    camera: CAM2, actors, caption: zoom ? 'Przybliżona lewa część: tu pracuje kampania przy rzadkim zdarzeniu.' : 'Dwa modele: A ma wyższe AUC, ale krzywe się przecinają.',
    overlays: [{
      kind: 'table', id: 'tabela', placement: 'corner', title: `Przy ${fmtPct(PREV_LOW)} odchodzących`, columns: ['A', 'B'],
      rows: [
        { header: 'AUC', cells: [{ text: fr(AUC_A) }, { text: fr(AUC_B) }] },
        { header: `czułość przy fałszywych ${fmtNum(LOW_FPR)}`, cells: [{ text: fr(tprAtFpr(MODEL_A, LOW_FPR)) }, { text: fr(tprAtFpr(MODEL_B, LOW_FPR)), strong: true }] },
        { header: `precyzja przy czułości ${fmtNum(TRAP_RECALL)}`, cells: [{ text: fr(precAt(MODEL_A)) }, { text: fr(precAt(MODEL_B)), strong: true }] },
      ],
    }],
  };
}
const trap2Demo: Demo<{ zoom: boolean }> = {
  params: [{ id: 'zoom', label: `przybliż odsetek fałszywych alarmów 0–${fmtNum(ZOOM)}`, kind: 'toggle', default: false }],
  init: (env) => ({ zoom: env.params.zoom === true }),
  view: (s) => trap2Scene(s.zoom),
};

export const traps: Trap[] = [
  {
    id: 'auc-to-trafnosc', title: 'AUC to nie odsetek trafnych wskazań',
    claim: `„AUC ${fmtNum(AUC_POP)}, więc ${fmtPct(AUC_POP)} wskazanych graczy naprawdę odejdzie.”`,
    body: `AUC mówi o kolejności par: jak często losowy odchodzący ma wyższy wynik niż losowy zostający. Jaka część wskazanych odejdzie, mówi precyzja, a ta zależy od [[częstość bazowa|częstości bazowej]]. Przy tym samym modelu i czułości ${fmtNum(RECALL_POP)} precyzja wynosi ${fr(callsAt(PREV_HIGH).precision)} przy ${fmtPct(PREV_HIGH)} odchodzących i ${fr(callsAt(PREV_LOW).precision)} przy ${fmtPct(PREV_LOW)}.`,
    watch: `Przełącz „odchodzi ${fmtPct(PREV_LOW)}”: krzywa ROC i AUC stoją, a precyzja w tabeli spada z ${fr(callsAt(PREV_HIGH).precision)} do ${fr(callsAt(PREV_LOW).precision)}.`,
    demo: trap1Demo,
    fix: { lessonId: '2.7', text: 'częstość bazowa i alarm, który zwykle się myli' },
  },
  {
    id: 'wyzsze-auc', title: 'Wyższe AUC nie znaczy: lepszy do naszej kampanii',
    claim: '„Model A ma wyższe AUC, więc to jego użyjemy do telefonów.”',
    body: `AUC uśrednia po wszystkich progach, także po tych, których nigdy nie użyjemy. Przy rzadkim zdarzeniu kampania pracuje po lewej stronie krzywej, przy małym odsetku fałszywych alarmów. Tu model B (AUC ${fr(AUC_B)}) leży wyżej niż A (AUC ${fr(AUC_A)}) aż do odsetka fałszywych alarmów ${fr(CROSS_FPR)}; przy czułości ${fmtNum(TRAP_RECALL)} i ${fmtPct(PREV_LOW)} odchodzących precyzja B to ${fr(precAt(MODEL_B))}, a A tylko ${fr(precAt(MODEL_A))}. Porównuj modele w obszarze progów, których naprawdę użyjesz.`,
    watch: 'Włącz przybliżenie lewej części: niebieska krzywa A leży niżej od pomarańczowej B aż do przerywanej linii przecięcia.',
    demo: trap2Demo,
    fix: { lessonId: '14.11', text: 'koszt pomyłek i wybór progu' },
  },
  {
    id: 'auc-na-uczacych', title: 'AUC z danych, na których dobierano model',
    claim: '„AUC policzyliśmy na tych samych danych, na których uczyliśmy model. To i tak miara jakości.”',
    body: `Model dopasowany do danych zna ich przypadkowe szczegóły, więc na nich ustawia pary w dobrej kolejności częściej niż na nowych graczach. AUC z danych uczących jest zawyżone. Licz je na [[dane testowe|danych testowych]], odłożonych przed dobieraniem modelu (wraca w lekcji 14.16).`,
    fix: { lessonId: '14.16', text: 'przeciek danych i uczciwa ocena modelu' },
  },
];
export const TRAP_NUMBERS = { AUC_A, AUC_B, precA: precAt(MODEL_A), precB: precAt(MODEL_B), LOW_FPR };

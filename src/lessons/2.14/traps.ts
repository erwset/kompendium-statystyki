/**
 * Lekcja 2.14 — pułapki: „duża próba wystarczy” i „utnę rekordy i będzie dobrze”.
 * Obie pokazują te same 20 światów przestojów co kroki (ten sam strumień i pamięć podręczna symulacji).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, LabelItem, LineSeries, Readout, SceneSpec, Trap } from '../../engine/types';
import { median } from '../../stats/describe';
import {
  ALPHA,
  ALPHA_LIGHT,
  BAND,
  N_MAX,
  N_TASK,
  N_VALUES,
  REF,
  STALL_MEAN,
  TRIM,
  WORLDS,
  countInBand,
  lessonStalls,
  trimmedStalls,
  roundTo,
  runAt,
  spreadAt,
  trimmedTruth,
  type WorldSet,
} from './model';
import { CAM_TRAP, TRAP, bandLabel, label, linePoints, ofWorlds, plotScene, pomiarow, przestojow, sec, series, swiatow, truthLine, yRatio } from './scene';

const yStall = (v: number): number => yRatio(TRAP, v / STALL_MEAN);

function trapScene(lines: LineSeries[], labels: LabelItem[], caption: string): SceneSpec {
  const t = truthLine(TRAP, 'wartość oczekiwana');
  return plotScene({
    camera: CAM_TRAP,
    f: TRAP,
    ratio: 1,
    sec: 0,
    ratioTitle: 'średnia / wartość oczekiwana',
    band: 1,
    lines: [t.line, ...lines],
    labels: [t.label, label('pas', TRAP.x1, yRatio(TRAP, 1 - BAND) - 0.4, `pas ±${fmtPct(BAND)}`, { style: 'muted', anchor: 'right', tags: ['pas'], keepLit: true }), ...labels],
    caption,
  });
}

// ───────────────────────────── 1. duża próba wystarczy ─────────────────────────────

interface BigState {
  n: number;
  set: WorldSet;
}

const N_START = 1000;

const bigDemo: Demo<BigState> = {
  params: [{ id: 'n', label: 'Liczba przestojów', kind: 'slider', default: N_START, min: N_VALUES[0], max: N_VALUES[N_VALUES.length - 1], values: [...N_VALUES], scale: 'log', format: fmtInt }],
  init(env) {
    const v = env.params.n;
    const n = typeof v === 'number' && N_VALUES.includes(v) ? v : N_START;
    return { n, set: lessonStalls(env).mean };
  },
  view(s) {
    const k = countInBand(s.set, s.n, STALL_MEAN);
    return trapScene(
      s.set.lines.map((L, i) => series(`p${i}`, linePoints(TRAP, L, yStall, s.n), 'orange')),
      [bandLabel(TRAP, 'legenda', 'left', 1, `${swiatow(WORLDS)} przestojów, wykładnik ${fmtNum(ALPHA)}`, { color: 'orange' }), bandLabel(TRAP, 'wynik', 'right', 2, `po ${fmtInt(s.n)}: w pasie ${ofWorlds(k, WORLDS)}`, { color: 'orange', tags: ['pas'] })],
      `Średnie bieżące przestojów do ${pomiarow(s.n)}. Pas to ±${fmtPct(BAND)} wokół wartości oczekiwanej ${sec(STALL_MEAN)}.`,
    );
  },
  readouts(s): Readout[] {
    const [lo, hi] = spreadAt(s.set, s.n);
    return [
      { label: `światy w pasie ±${fmtPct(BAND)}`, text: ofWorlds(countInBand(s.set, s.n, STALL_MEAN), WORLDS), tag: 'pas', strong: true },
      { label: `najmniejsza średnia po ${fmtInt(s.n)}`, text: sec(lo), value: roundTo(lo, 2) },
      { label: `największa średnia po ${fmtInt(s.n)}`, text: sec(hi), value: roundTo(hi, 2) },
    ];
  },
};

const bigSample: Trap = {
  id: '2.14-pulapka-duza-proba',
  title: 'Duża próba wystarczy',
  claim: `„Mam ${przestojow(N_MAX)} — średnia na pewno jest stabilna.”`,
  body: `Przy wykładniku ogona ${fmtNum(ALPHA)} nawet ${przestojow(N_MAX)} daje średnie rozrzucone szeroko: z rachunku na ${fmtInt(REF.worlds)} światach środkowe ${fmtPct(1 - 2 * REF.qLevel)} średnich leży między ${sec(REF.q05)} a ${sec(REF.q95)}, a w pasie ±${fmtPct(BAND)} kończy tylko ok. ${fmtPct(REF.inBand)} światów. Lejek zwęża się tak wolno, że liczebność dobrana „na oko”, jak przy czasie klatki, zawodzi. Tempo zależy od ogona, nie tylko od liczby pomiarów: przy wykładniku ${fmtNum(ALPHA_LIGHT)} już po ${pomiarow(N_TASK)} w pasie kończy ok. ${fmtPct(REF.inBandLight10k)} światów.\n\nZanim uznasz średnią za stabilną, sprawdź, jaką część sumy daje największy pomiar. Jeśli jeden pomiar to kilka procent sumy, kolejny olbrzym może przesunąć średnią tak samo.`,
  watch: `Przesuń suwak liczby przestojów do ${fmtInt(N_MAX)} i patrz na licznik światów w pasie: rośnie bardzo powoli, a linie dalej skaczą.`,
  demo: bigDemo,
  fix: { lessonId: '6.3', text: 'Centralne twierdzenie graniczne — kiedy trwa długo, a kiedy nie zachodzi' },
};

// ───────────────────────────── 2. utnę rekordy ─────────────────────────────

interface TrimState {
  trim: boolean;
  plain: WorldSet;
  trimmed: WorldSet;
}

const TRIM_LIMIT = trimmedTruth(ALPHA);
/** Liczby z tekstu pułapki, zaokrąglone tak, jak je widać — iloraz liczymy z nich. */
const LIM2 = roundTo(TRIM_LIMIT, 2);
const E2 = roundTo(STALL_MEAN, 2);
const KEEP = roundTo(LIM2 / E2, 2);

const trimDemo: Demo<TrimState> = {
  params: [{ id: 'utnij', label: `Utnij górne ${fmtPct(TRIM, 1)} przestojów`, kind: 'toggle', default: false }],
  init(env) {
    const st = trimmedStalls(env);
    return { trim: env.params.utnij === true, plain: st.mean, trimmed: st.trimmed };
  },
  view(s) {
    const lines = s.trim
      ? [...s.plain.lines.map((L, i) => series(`p${i}`, linePoints(TRAP, L, yStall), 'orange', { opacity: 0.2 })), ...s.trimmed.lines.map((L, i) => series(`u${i}`, linePoints(TRAP, L, yStall), 'orange', { width: 1.8, opacity: 0.9, tags: ['ucieta'] }))]
      : s.plain.lines.map((L, i) => series(`p${i}`, linePoints(TRAP, L, yStall), 'orange'));
    const set = s.trim ? s.trimmed : s.plain;
    const mid = median(set.lines.map((L) => runAt(L, N_MAX)));
    return trapScene(
      lines,
      [
        bandLabel(TRAP, 'legenda', 'left', 1, s.trim ? `pełne: średnia bez górnego ${fmtPct(TRIM, 1)} · blade: zwykła` : 'zwykła średnia bieżąca przestojów', { color: 'orange' }),
        bandLabel(TRAP, 'wynik', 'right', 2, `środkowa z ${fmtInt(WORLDS)} średnich: ${sec(mid)}`, { color: 'orange' }),
      ],
      s.trim ? 'Średnie po ucięciu najdłuższych przestojów: spokojne, ale pod linią wartości oczekiwanej.' : 'Zwykłe średnie bieżące przestojów — te same światy co w krokach.',
    );
  },
  readouts(s): Readout[] {
    const set = s.trim ? s.trimmed : s.plain;
    const mid = median(set.lines.map((L) => runAt(L, N_MAX)));
    return [
      { label: 'wartość oczekiwana przestoju', text: sec(STALL_MEAN), value: E2 },
      { label: `średnia bez górnego ${fmtPct(TRIM, 1)} zbiega do (rachunek)`, text: sec(TRIM_LIMIT), value: LIM2, strong: s.trim },
      { label: `światy w pasie ±${fmtPct(BAND)} po ${fmtInt(N_MAX)}`, text: ofWorlds(countInBand(set, N_MAX, STALL_MEAN), WORLDS), tag: 'pas' },
      { label: `środkowa z ${fmtInt(WORLDS)} średnich po ${fmtInt(N_MAX)}`, text: sec(mid), value: roundTo(mid, 2) },
    ];
  },
};

const trimRecords: Trap = {
  id: '2.14-pulapka-uciecie',
  title: 'Utnę rekordy i będzie dobrze',
  claim: `„Wyrzucę ${fmtPct(TRIM, 1)} najdłuższych przestojów jako odstające i średnia się ustabilizuje.”`,
  body: `Średnia rzeczywiście się stabilizuje — tylko opisuje inną wielkość. Z rachunku: średnia z ${fmtPct(1 - TRIM, 1)} najkrótszych przestojów to ${sec(LIM2)}, a prawdziwy średni czas przestoju to ${sec(E2)}. Stosunek ${fmtFixed(LIM2, 2)} / ${fmtFixed(E2, 2)} = ${fmtFixed(KEEP, 2)}, czyli po ucięciu średnia jest o ok. ${fmtPct(1 - KEEP)} niższa. Ta brakująca część to właśnie długie przestoje — a to one kosztują graczy najwięcej.\n\nUcinanie ma sens, gdy świadomie pytasz o typową wartość (średnia ucinana, lekcja 1.3). Gdy pytasz o łączny albo średni czas przestoju, rekordy muszą zostać; wtedy raportuj średnią razem z udziałem największych wartości.`,
  watch: `Włącz ucięcie: linie się uspokajają, ale kończą wyraźnie pod linią wartości oczekiwanej, poza pasem ±${fmtPct(BAND)}.`,
  demo: trimDemo,
  fix: { lessonId: '1.6', text: 'Wartości odstające — usunąć czy zostawić' },
};

export const traps: Trap[] = [bigSample, trimRecords];

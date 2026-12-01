/**
 * Lekcja 2.7 — piaskownica: częstość problemu, czułość, odsetek fałszywych alarmów, liczba klocków
 * oraz trzy widoki tych samych liczb: klocki / drzewo / tabela.
 *
 * Świat z generatora Stacji w trybie dokładnych udziałów, ze strumienia kroków lekcji — przy ustawieniach
 * domyślnych to te same klocki, co w krokach. Liczby całych klocków są zaokrąglone; obok wyniku na klockach
 * stoi rachunek bez zaokrągleń (wzór Bayesa), żeby było widać, kiedy zaokrąglanie zaczyna mieć znaczenie.
 */
import { fmtInt, fmtNum, fmtPct, NO_VALUE } from '../../engine/format';
import type { ActorSpec, Demo, LabelItem, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { FPR, RATE, SANDBOX_TRY, SENS, SESSIONS, drawWorld, posterior, tally, theory, type Counts } from './model';
import { CAM_MAIN, ROW, SLOTS, floorActor, gridLayout, sessionActors, sessionInfo, sessionItems, sessionTags, sesji, tableOverlay, treeOverlay } from './scene';

export interface SandboxState {
  n: number;
  rate: number;
  sens: number;
  fpr: number;
  view: 'klocki' | 'drzewo' | 'tabela';
  problem: Uint8Array;
  alarm: Uint8Array;
}

const RATE_VALUES = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.3, 0.5, 0.7, 0.9];
const N_VALUES = [100, 200, 500, 1000, 2000, 5000];

const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);
/** Odsetek fałszywych alarmów bez zbędnego zera: „5%", „0,5%" (suwak idzie co 0,5 punktu procentowego). */
const fprPct = (v: number): string => `${fmtNum(v * 100, 1)}%`;
/** Częstość problemu tak, jak pokazuje ją suwak: „0,1%", „1%". */
const ratePct = (v: number): string => fmtPct(v, v < 0.01 ? 1 : 0);

/** Uwaga do wzoru, gdy iloczyn nie jest liczbą całkowitą: „2 000 × 0,005 = 10 … klocków nie da się dzielić". */
function roundingNote(product: number, result: number): string | undefined {
  if (Math.abs(product - Math.round(product)) < 1e-9) return undefined;
  return `Dokładnie wychodzi ${fmtNum(product, 3)}; klocków nie da się dzielić, więc ${fmtInt(result)}.`;
}

function formulas(s: SandboxState, c: Counts): LiveFormula[] {
  const out: LiveFormula[] = [];
  const sickNote = roundingNote(s.n * s.rate, c.sick);
  out.push({
    result: { label: 'klocki z problemem', value: c.sick, text: fmtInt(c.sick), tag: 'problem' },
    expr: [{ label: 'wszystkie klocki', value: s.n, text: fmtInt(s.n), tag: 'sesje' }, '×', { label: 'częstość problemu', value: s.rate, text: fmtNum(s.rate, 3) }],
    ...(sickNote ? { note: sickNote } : {}),
  });
  const tpNote = roundingNote(c.sick * s.sens, c.tp);
  out.push({
    result: { label: 'prawdziwe alarmy', value: c.tp, text: fmtInt(c.tp), tag: 'alarm-prawdziwy' },
    expr: [{ label: 'klocki z problemem', value: c.sick, text: fmtInt(c.sick), tag: 'problem' }, '×', { label: 'czułość', value: s.sens, text: fmtNum(s.sens, 3) }],
    ...(tpNote ? { note: tpNote } : {}),
  });
  const fpNote = roundingNote(c.healthy * s.fpr, c.fp);
  out.push({
    result: { label: 'fałszywe alarmy', value: c.fp, text: fmtInt(c.fp), tag: 'alarm-falszywy' },
    expr: [{ label: 'klocki bez problemu', value: c.healthy, text: fmtInt(c.healthy), tag: 'zdrowe' }, '×', { label: 'odsetek fałszywych alarmów', value: s.fpr, text: fmtNum(s.fpr, 3) }],
    ...(fpNote ? { note: fpNote } : {}),
  });
  if (c.alarms > 0) {
    const p = posterior(c);
    const t = theory(s.rate, s.sens, s.fpr).posterior;
    out.push({
      result: { label: 'szansa problemu pod warunkiem alarmu', value: p, text: fmtPct(p, 1), tag: 'alarm-prawdziwy' },
      expr: [
        { label: 'prawdziwe alarmy', value: c.tp, text: fmtInt(c.tp), tag: 'alarm-prawdziwy' },
        '/',
        '(',
        { label: 'prawdziwe alarmy', value: c.tp, text: fmtInt(c.tp), tag: 'alarm-prawdziwy' },
        '+',
        { label: 'fałszywe alarmy', value: c.fp, text: fmtInt(c.fp), tag: 'alarm-falszywy' },
        ')',
      ],
      note: `Rachunek bez zaokrągleń do całych klocków (wzór Bayesa): ${fmtPct(t, 1)}.${fmtPct(t, 1) === fmtPct(p, 1) ? ' Na klockach wychodzi to samo.' : ' Różnica bierze się z zaokrąglania do całych klocków — przy większej liczbie klocków znika.'}`,
    });
  }
  return out;
}

function gridScene(s: SandboxState, c: Counts): SceneSpec {
  const place = gridLayout(s.n);
  const all = Array.from({ length: s.n }, (_, i) => i);
  const items = sessionItems(all, place, s.problem, {
    reveal: true,
    lit: (i) => s.alarm[i] === 1,
    tags: (i) => sessionTags(s.problem[i] === 1, s.alarm[i] === 1),
    info: (i) => sessionInfo(i, s.problem[i] === 1, s.alarm[i] === 1),
    // klocki z alarmem stoją trochę wyżej, żeby było je widać w gęstej siatce
    lift: (i) => (s.alarm[i] === 1 ? place(i).pitch * 0.6 : 0),
  });
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [0, 0.05, ROW.title], text: `${sesji(s.n)}: problem ${ratePct(s.rate)}, czułość ${fmtPct(s.sens)}, fałszywe alarmy ${fprPct(s.fpr)}`, style: 'title' },
    { key: 'lewy', pos: [SLOTS[0], 0.05, ROW.bottom], text: `prawdziwe alarmy: ${fmtInt(c.tp)}`, style: 'value', color: 'orange', tags: ['alarm-prawdziwy'] },
    { key: 'srodek', pos: [SLOTS[1], 0.05, ROW.bottom], text: `fałszywe alarmy: ${fmtInt(c.fp)}`, style: 'value', color: 'blue', tags: ['alarm-falszywy'] },
    { key: 'prawy', pos: [SLOTS[2], 0.05, ROW.bottom], text: `przeoczone: ${fmtInt(c.fn)}`, style: 'value', tags: ['przeoczony'] },
  ];
  const actors: ActorSpec[] = [floorActor(), ...sessionActors(items), { kind: 'labels', id: 'podpisy', items: labels }];
  return {
    camera: CAM_MAIN,
    actors,
    caption: 'Pomarańczowy rdzeń: sesja z problemem. Lampka: alarm. Klocki z alarmem stoją wyżej. Najedź na składnik wzoru albo na klocek.',
  };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'rate', label: 'Częstość problemu', kind: 'slider', default: RATE, values: RATE_VALUES, scale: 'log', format: ratePct },
    { id: 'sens', label: 'Czułość detektora', kind: 'slider', default: SENS, min: 0.5, max: 1, step: 0.01, format: (v) => fmtPct(v) },
    { id: 'fpr', label: 'Odsetek fałszywych alarmów', kind: 'slider', default: FPR, min: 0, max: 0.3, step: 0.005, format: fprPct },
    { id: 'n', label: 'Liczba klocków (sesji)', kind: 'slider', default: SESSIONS, values: N_VALUES, scale: 'log', format: fmtInt },
    {
      id: 'widok',
      label: 'Widok',
      kind: 'choice',
      default: 'klocki',
      options: [
        { value: 'klocki', label: 'klocki' },
        { value: 'drzewo', label: 'drzewo' },
        { value: 'tabela', label: 'tabela 2×2' },
      ],
    },
  ],
  intro: `Ty ustawiasz detektor i świat — scena liczy alarmy. Sprawdź trzy rzeczy: przy jakiej częstości problemu prawdziwa jest połowa alarmów; co bardziej pomaga przy częstości ${ratePct(RATE)} — czułość ${fmtPct(SANDBOX_TRY.sens)} czy fałszywe alarmy ${fprPct(SANDBOX_TRY.fpr)}; co się dzieje z wynikiem na klockach przy ${fmtInt(N_VALUES[0])} sesjach. Widoki „drzewo” i „tabela” pokazują te same liczby inaczej.`,
  init(env) {
    const n = num(env.params.n, SESSIONS);
    const rate = num(env.params.rate, RATE);
    const sens = num(env.params.sens, SENS);
    const fpr = num(env.params.fpr, FPR);
    const v = env.params.widok;
    const view = v === 'drzewo' || v === 'tabela' ? v : 'klocki';
    const w = drawWorld(env, { n, rate, sens, fpr });
    return { n, rate, sens, fpr, view, problem: w.problem, alarm: w.alarms[0] };
  },
  view(s) {
    const c = tally(s.problem, s.alarm);
    const spec = gridScene(s, c);
    if (s.view === 'drzewo') return { ...spec, overlays: [treeOverlay(c, s, 'full')], caption: 'Drzewo: wszystkie sesje dzielą się na chore i zdrowe, każda grupa — na alarm i ciszę. Podpis gałęzi: przez co mnożymy.' };
    if (s.view === 'tabela') return { ...spec, overlays: [tableOverlay(c, 'full')], caption: 'Tabela 2×2: wiersze — problem jest albo nie, kolumny — alarm albo cisza. Szansa problemu pod warunkiem alarmu to pierwsza kolumna.' };
    return spec;
  },
  readouts(s): Readout[] {
    const c = tally(s.problem, s.alarm);
    const t = theory(s.rate, s.sens, s.fpr);
    const out: Readout[] = [
      { label: 'sesje z problemem', text: `${fmtInt(c.sick)} z ${fmtInt(c.all)}`, tag: 'problem' },
      { label: 'wszystkie alarmy', text: `${fmtInt(c.alarms)} (prawdziwe ${fmtInt(c.tp)}, fałszywe ${fmtInt(c.fp)})`, tag: 'alarm' },
    ];
    if (c.alarms > 0) {
      const p = posterior(c);
      out.push({ label: 'szansa problemu pod warunkiem alarmu (klocki)', text: fmtPct(p, 1), value: p, tag: 'alarm-prawdziwy', strong: true });
      out.push(
        c.tp > 0
          ? { label: 'alarmów na jeden prawdziwy', text: fmtNum(c.alarms / c.tp, 1), value: c.alarms / c.tp }
          : { label: 'alarmów na jeden prawdziwy', text: `${NO_VALUE} (żaden alarm nie jest prawdziwy)` },
      );
    } else {
      out.push({ label: 'szansa problemu pod warunkiem alarmu (klocki)', text: `${NO_VALUE} (żaden alarm nie zadzwonił)`, strong: true });
    }
    out.push({
      label: 'to samo z rachunku, bez zaokrągleń',
      text: Number.isFinite(t.posterior) ? fmtPct(t.posterior, 1) : `${NO_VALUE} (alarm jest niemożliwy)`,
      ...(Number.isFinite(t.posterior) ? { value: t.posterior } : {}),
    });
    out.push({ label: 'szansa alarmu pod warunkiem problemu (czułość)', text: fmtPct(s.sens), value: s.sens });
    return out;
  },
  formulas(s) {
    return formulas(s, tally(s.problem, s.alarm));
  },
};

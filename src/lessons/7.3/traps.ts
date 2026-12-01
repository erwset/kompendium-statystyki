/**
 * Pułapki 7.3: „nieistotne = zero”, „próg 0,001 dla pewności”, „moc z wyniku, który wyszedł”.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { alphaText, powerFormula, thrFormula } from './formulas';
import {
  ALPHA, EFFECT, EXPERIMENTS, EXP_RESAMPLES, N, RESULT_7_1, SD, STREAM_TRAP1, STREAM_TRAP3, TRAP_ALPHAS, bellExperiments,
  bellHeights, experimentsDone, fieldsOf, observedPower, observedPowerFromP, shown, testOf,
} from './model';
import { bellScene, dotsScene, msText, pctText, observedScene } from './scene';

const F = fieldsOf(RESULT_7_1, N, SD, ALPHA);
const S = shown(N, SD, ALPHA);

// ───────────────────────────── 1. nieistotne = zero ─────────────────────────────

interface Dots { diffs: number[]; pValues: number[] }
const missedDemo: Demo<Dots> = {
  params: [{ id: 'przeoczenia', label: 'Pokaż przeoczenia', kind: 'toggle', default: false }],
  init: (env) => {
    const s = experimentsDone(env.rng(STREAM_TRAP1), RESULT_7_1, N, SD, ALPHA);
    return { diffs: Array.from(s.observed), pValues: Array.from(s.pValues) };
  },
  view: (d, env) => dotsScene(d.diffs, d.pValues, ALPHA, env.params.przeoczenia === true, F.thr, msText(S.thr), F.se, RESULT_7_1),
  readouts: (d) => {
    const missed = d.pValues.filter((p) => p >= ALPHA).length;
    return [
      { label: 'przeoczone (w tym losowaniu)', text: `${fmtInt(missed)} ze ${fmtInt(d.pValues.length)}`, tag: 'przeoczenie', strong: true },
      { label: 'szansa przeoczenia z rachunku', text: pctText(F.miss), value: F.miss / 100, tag: 'przeoczenie' },
    ];
  },
  intro: `Włącz „Pokaż przeoczenia”. Zmień ziarno (pole „Ziarno” pod sceną), żeby zobaczyć inne ${fmtInt(EXPERIMENTS)} eksperymentów.`,
};

// ───────────────────────────── 2. próg 0,001 ─────────────────────────────

const ALPHA_STRICT = TRAP_ALPHAS[TRAP_ALPHAS.length - 1];
const FS = fieldsOf(RESULT_7_1, N, SD, ALPHA_STRICT), SS = shown(N, SD, ALPHA_STRICT);
const strictDemo: Demo<Record<string, never>> = {
  params: [{ id: 'alfa', label: 'Poziom istotności', kind: 'choice', default: String(ALPHA), options: TRAP_ALPHAS.map((a) => ({ value: String(a), label: alphaText(a) })) }],
  init: () => ({}),
  view: (_d, env) => {
    const a = Number(env.params.alfa), f = fieldsOf(RESULT_7_1, N, SD, a);
    return bellScene({ se: f.se, thr: f.thr, thrText: msText(shown(N, SD, a).thr), blue: bellHeights(0, f.se), blueSplit: true,
      orange: { center: RESULT_7_1, opacity: 1, split: true }, bounds: true, fields: { f, blue: true, orange: true }, table: false, guess: null,
      caption: `Poziom istotności ${alphaText(a)}: im niższy, tym dalej od zera granica.` });
  },
  formulas: (_d, env) => [thrFormula(N, Number(env.params.alfa)), powerFormula(fieldsOf(RESULT_7_1, N, SD, Number(env.params.alfa)))],
  readouts: (_d, env) => {
    const f = fieldsOf(RESULT_7_1, N, SD, Number(env.params.alfa));
    return [
      { label: 'fałszywe alarmy', text: pctText(f.fa), value: f.fa / 100, tag: 'fa' },
      { label: 'moc', text: pctText(f.power), value: f.power / 100, tag: 'moc', strong: true },
      { label: 'przeoczenia', text: pctText(f.miss), value: f.miss / 100, tag: 'przeoczenie' },
    ];
  },
  intro: 'Przełączaj próg i patrz na cztery pola.',
};

// ───────────────────────────── 3. moc obserwowana ─────────────────────────────

const B16 = testOf(-0.9, N, SD);
const OBS16 = observedPower(B16.z);
const HALF = observedPowerFromP(ALPHA);
interface Obs { points: Array<{ p: number; power: number }> }
const observedDemo: Demo<Obs> = {
  params: [{ id: 'krzywa', label: 'Pokaż krzywą', kind: 'toggle', default: true }],
  init: (env) => ({ points: bellExperiments(env.rng(STREAM_TRAP3)).map((e) => ({ p: e.p, power: observedPower(e.z) })) }),
  view: (d, env) => observedScene(d.points, env.params.krzywa === true, ALPHA),
  readouts: (d) => [
    { label: `prawdziwa moc (efekt ${fmtNum(EFFECT, 1)} ms, ${fmtInt(N)} sesji)`, text: pctText(F.power), value: F.power / 100, tag: 'moc', strong: true },
    { label: `eksperymenty z p > ${fmtNum(ALPHA)} (w tym losowaniu)`, text: fmtInt(d.points.filter((q) => q.p > ALPHA).length) },
    { label: 'eksperymenty z mocą obserwowaną poniżej 50%', text: fmtInt(d.points.filter((q) => q.power < 0.5).length) },
  ],
  intro: 'Każdy punkt to jeden eksperyment. Wyłącz krzywą i sprawdź, że punkty i tak układają się na jednej linii.',
};

export const traps: Trap[] = [
  {
    id: 'nieistotne-zero', title: 'Nieistotne to nie zero',
    claim: '„Test nie wykrył zmiany, więc build nic nie daje.”',
    body: `Kusi, bo „nieistotne” brzmi jak „zero”. Ale przy mocy ${pctText(F.power)} prawdziwy efekt ${fmtNum(RESULT_7_1, 1)} ms ginie w ${pctText(F.miss)} badań: wynik po prostu nie przekroczył granicy. Brak alarmu znaczy „przy tej liczbie sesji nie umiemy odróżnić tego od zera”, a nie „efektu nie ma”. Żeby wykazać, że zmiana jest praktycznie bez znaczenia, potrzebny jest osobny test z marginesem.`,
    watch: `Każdy kwadrat to jeden eksperyment w świecie, w którym build naprawdę skraca klatkę o ${fmtNum(EFFECT, 1)} ms (${fmtInt(N)} + ${fmtInt(N)} sesji, test permutacyjny, ${fmtInt(EXP_RESAMPLES)} tasowań). Włącz „Pokaż przeoczenia”: podświetlone kwadraty to badania bez alarmu (p ≥ ${fmtNum(ALPHA)}). Odczyt podaje, ile ich jest wśród ${fmtInt(EXPERIMENTS)} w tym losowaniu.`,
    demo: missedDemo,
    fix: { lessonId: '7.12', text: 'Jak wykazać, że zmiana jest nieistotna praktycznie' },
  },
  {
    id: 'prog-0001', title: 'Próg „dla pewności”',
    claim: `„Dla pewności dam próg ${alphaText(ALPHA_STRICT)}.”`,
    body: `Kusi: mniej fałszywych alarmów. Ale granica odsuwa się od zera: przy ${alphaText(ALPHA_STRICT)} granica = ${fmtNum(SS.crit, 3)} × ${msText(SS.se, 3)} = ${msText(SS.thr)} ms, a środek pomarańczowego dzwonu leży ${fmtNum(EFFECT, 1)} ms od zera, czyli przed granicą. Moc spada do ${pctText(FS.power)}: przy ${fmtInt(N)} sesjach test prawie nigdy nie zauważy efektu ${fmtNum(EFFECT, 1)} ms. Zamiast zaostrzać próg, lepiej zebrać więcej danych.`,
    watch: `Przełączaj próg ${TRAP_ALPHAS.map(alphaText).join(' → ')}. Fałszywe alarmy maleją, ale pomarańczowe pole za granicą kurczy się dużo szybciej.`,
    demo: strictDemo,
    fix: { lessonId: '7.7', text: 'Ile sesji zebrać zamiast zaostrzać próg' },
  },
  {
    id: 'moc-obserwowana', title: 'Moc z wyniku, który wyszedł',
    claim: `„Build 1.6 dał p = ${fmtFixed(B16.p, 2)}. Moc obserwowana wyszła ${fmtPct(OBS16)}, więc test był za słaby, żeby cokolwiek wykryć.”`,
    body: `Kusi, bo „moc” brzmi jak nowa informacja. Ale moc policzona z wyniku, który wyszedł, jest tylko innym zapisem wartości p: p = ${fmtNum(ALPHA)} daje zawsze ok. ${fmtPct(HALF)}, p = ${fmtFixed(B16.p, 2)} — zawsze ok. ${fmtPct(OBS16)}. Wysokie p zawsze da niską „moc obserwowaną”, więc ta liczba nic nie dodaje. Moc planuje się przed badaniem, dla efektu, który ma znaczenie: dla ${fmtNum(EFFECT, 1)} ms przy ${fmtInt(N)} sesjach to ${pctText(F.power)}.`,
    watch: `Każdy punkt to jeden z ${fmtInt(EXPERIMENTS)} eksperymentów w świecie z efektem ${fmtNum(EFFECT, 1)} ms (test z dzwonu, błąd standardowy różnicy z danych). Wszystkie leżą na jednej krzywej: kto zna p, zna też „moc obserwowaną”. Prawdziwa moc to jedna liczba dla wszystkich eksperymentów.`,
    demo: observedDemo,
    fix: { lessonId: '7.7', text: 'Moc planuje się przed badaniem' },
  },
];

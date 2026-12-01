/** Lekcja 13.4 — pułapki. */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { mean } from '../../stats/describe';
import { sessionFramesTruth } from '../../world';
import { FAMILIES, MIX_MS, MS_PER_S, NAIVE_MS, TRAP_N, TREND_MS, leftForBuild, trapFrames } from './model';
import { TRAP_CAM, fallActors, fallRows, histScene, ms2 } from './scene';

const TRUTH = sessionFramesTruth({ zone: 'arena' }).mean;
/** Średnia, gdy połowa sesji jest zapisana w sekundach (rachunek bez losowania). */
const BROKEN_TRUTH = (TRUTH + TRUTH / MS_PER_S) / 2;

interface ExportState { xs: number[]; m: number; broken: boolean }
const exportDemo: Demo<ExportState> = {
  params: [{ id: 'sekundy', label: 'połowa wierszy w sekundach', kind: 'toggle', default: false }],
  init: (env) => { const broken = Boolean(env.params.sekundy), xs = trapFrames(env, broken); return { xs, m: mean(xs), broken }; },
  view: (s) => histScene(s.xs, s.m, s.broken),
  readouts: (s) => [
    { label: 'średni czas klatki (w tym losowaniu)', text: `${fmtFixed(s.m, 1)} ms`, value: s.m, tag: 'srednia', strong: true },
    { label: 'sesje ze średnim czasem klatki poniżej 1 ms', text: fmtInt(s.xs.filter((v) => v < 1).length) },
  ],
};

interface FallState { mix: boolean; trend: boolean }
const fallDemo: Demo<FallState> = {
  params: [
    { id: 'sklad', label: 'wyrównaj skład sprzętu', kind: 'toggle', default: false },
    { id: 'trend', label: 'odejmij trend (grupa porównawcza)', kind: 'toggle', default: false },
  ],
  init: (env) => ({ mix: Boolean(env.params.sklad), trend: Boolean(env.params.trend) }),
  view: (s) => ({ camera: TRAP_CAM, actors: fallActors(fallRows(s.mix, s.trend)), caption: 'Szare składniki zostały usunięte poprawką.' }),
  readouts: (s) => [{ label: 'przypisane buildowi', text: ms2(leftForBuild(s.mix, s.trend)), value: leftForBuild(s.mix, s.trend), tag: 'zostaje', strong: true }],
};

export const traps: Trap[] = [
  {
    id: 'lista-kompletna', title: 'Lista nie łapie nowych błędów',
    claim: '„Przeszedłem całą listę, więc analiza jest poprawna.”',
    body: `Kusi, bo ${fmtInt(FAMILIES.length)} pytań wygląda kompletnie. Ale katalog łapie tylko znane wzory. Przykład: usterka eksportu zapisała połowę z ${fmtInt(TRAP_N)} sesji Areny w sekundach (0,020 zamiast 20). Prawdziwa średnia to ${fmtFixed(TRUTH, 2)} ms, po usterce ok. ${fmtFixed(BROKEN_TRUTH, 1)} ms, czyli „build przyspieszył Arenę dwa razy”. Jednostka, dobór, porównanie i reszta pytań nie mają się czego uchwycić. Zdradza to dopiero histogram: wielki słupek przy zerze. Dlatego oprócz pytań zawsze obejrzyj histogram każdej kolumny i sprawdź rząd wielkości.`,
    watch: 'Włącz „połowa wierszy w sekundach”. Patrz na słupek przy zerze i na średnią.',
    demo: exportDemo,
    fix: { lessonId: '0.4', text: 'Histogram i kształt rozkładu' },
  },
  {
    id: 'jeden-blad', title: 'Jeden znaleziony błąd nie zamyka sprawy',
    claim: '„Znalazłem błąd, więc to on wyjaśnia cały wynik.”',
    body: `Kusi, bo jedno wyjaśnienie zamyka sprawę. Ale pułapki się sumują i mogą się częściowo znosić. W wodospadzie ze studium 13.S1 (wartości bez szumu) naiwne przed/po daje ${ms2(NAIVE_MS)}. Sama poprawka składu zostawia ${ms2(leftForBuild(true, false))}, sam trend ${ms2(leftForBuild(false, true))}, obie razem ${ms2(leftForBuild(true, true))}. Każda pojedyncza „prawda” jest inna; składnik składu to ${fmtPct(MIX_MS / NAIVE_MS)} naiwnego wyniku, a trendu ${fmtPct(TREND_MS / NAIVE_MS)}.`,
    watch: 'Włączaj poprawki po jednej i razem. Patrz na wiersz „przypisane buildowi”.',
    demo: fallDemo,
    fix: { lessonId: '11.4', text: 'Przed/po z trendem i zmianą składu' },
  },
];

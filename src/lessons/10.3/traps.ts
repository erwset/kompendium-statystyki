// Lekcja 10.3 — pułapki: fale z wygładzonego szumu; spokój przy szumie z pamięcią.
import { fmtCount, fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import {
  JUMP, LEVEL, N_MIN, SIM_RUNS, TARGET_SD, W, W_MAX, calm, calmWithMemory, drawRaw, levelCrossings, lineSd, meanLag, noiseSim, rangeOf, shown,
  smoothLine, windowForCalm,
} from './model';
import { CAM_FLAT, FLAT_MAIN, fmtCalm, fmtLag, legend, mainActors } from './scene';

// ───────────── pułapka 1: fale z samego szumu ─────────────
export const W_WAVE = 30;
interface WaveState { raw: number[]; line: number[]; w: number; jump: boolean }
const neighbourCorr = (w: number): number => (w - 1) / w;
const waveDemo: Demo<WaveState> = {
  params: [
    { id: 'bez_skoku', label: 'bez skoku (czysty szum)', kind: 'toggle', default: true },
    { id: 'okno', label: 'okno (minuty)', kind: 'slider', default: W_WAVE, min: 2, max: W_MAX, step: 1, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const w = Math.round(Number(env.params.okno ?? W_WAVE)), jump = env.params.bez_skoku === false;
    const raw = drawRaw(env, { jump: jump ? JUMP : 0 });
    return { raw, line: smoothLine(raw, 'ma', w), w, jump };
  },
  view: (s) => ({
    camera: CAM_FLAT,
    actors: [
      ...mainActors({ raw: shown(s.raw), lines: [{ key: 'gladka', ys: s.line, color: 'accent' }], jumpAt: s.jump ? undefined : null, levels: s.jump ? [LEVEL, LEVEL + JUMP] : [LEVEL, LEVEL], box: FLAT_MAIN }),
      legend([{ text: 'surowe minuty', color: 'ink' }, { text: `średnia krocząca ${fmtInt(s.w)}`, color: 'accent' }], -8.6, 5.5),
    ],
    caption: s.jump ? 'Szum ze skokiem po wdrożeniu. Przerywane szare: prawdziwy poziom.' : 'Sam szum: prawdziwy poziom (przerywana szara) ani drgnie przez cały wykres.',
  }),
  readouts: (s) => {
    const sim = noiseSim(s.w);
    return [
      { label: 'rozstęp linii w tym przebiegu', text: `${fmtFixed(rangeOf(s.line), 2)} ms`, value: rangeOf(s.line), tag: 'gladka', strong: true },
      { label: `przecięcia poziomu ${fmtInt(LEVEL)} ms w tym przebiegu`, text: fmtCount(levelCrossings(s.line), 'raz', 'razy', 'razy'), value: levelCrossings(s.line) },
      { label: 'autokorelacja sąsiednich punktów linii: (okno − 1) / okno', text: fmtFixed(neighbourCorr(s.w), 2), value: neighbourCorr(s.w) },
      { label: `czysty szum, ${fmtInt(SIM_RUNS)} przebiegów: środkowe 90% rozstępów`, text: `od ${fmtFixed(sim.lo, 2)} do ${fmtFixed(sim.hi, 2)} ms (mediana ${fmtFixed(sim.med, 2)})` },
      { label: `czysty szum, ${fmtInt(SIM_RUNS)} przebiegów: średnia liczba przecięć poziomu`, text: fmtFixed(sim.crossings, 1), value: sim.crossings },
      { label: 'rozstęp, który czysty szum przekracza tylko w 5% przebiegów', text: `${fmtFixed(sim.hi, 2)} ms`, value: sim.hi },
    ];
  },
  intro: 'Domyślnie: sam szum, bez żadnej zmiany. Zmieniaj ziarno (pole „Ziarno” pod sceną) i patrz, jak za każdym razem pojawiają się inne „epizody”.',
};
const SIM30 = noiseSim(W_WAVE);

// ───────────── pułapka 2: szum z pamięcią ─────────────
export const PHI_HIGH = 0.9, PHI_MID = 0.5;
interface MemState { raw: number[]; line: number[]; w: number; phi: number }
export const WINDOW_NEEDED = windowForCalm(PHI_HIGH)!;
const memDemo: Demo<MemState> = {
  params: [
    { id: 'pamiec', label: 'pamięć szumu', kind: 'slider', default: 0, min: 0, max: 0.95, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'okno', label: 'okno (minuty)', kind: 'slider', default: W, min: 1, max: W_MAX, step: 1, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const w = Math.round(Number(env.params.okno ?? W)), phi = Math.round(Number(env.params.pamiec ?? 0) * 100) / 100;
    const raw = drawRaw(env, { phi, jump: 0 });
    return { raw, line: smoothLine(raw, 'ma', w), w, phi };
  },
  view: (s) => ({
    camera: CAM_FLAT,
    actors: [
      ...mainActors({ raw: shown(s.raw), lines: [{ key: 'gladka', ys: s.line, color: 'accent' }], jumpAt: null, levels: [LEVEL, LEVEL], box: FLAT_MAIN }),
      legend([{ text: 'surowe minuty', color: 'ink' }, { text: `średnia krocząca ${fmtInt(s.w)}`, color: 'accent' }], -8.6, 5.5),
    ],
    caption: s.phi > 0 ? 'Minuty z pamięcią: surowe kropki płyną falami, a średnia z sąsiadów niewiele z nich uśrednia.' : 'Minuty niezależne: wzór odchylenie surowe / √okno działa.',
  }),
  readouts: (s) => {
    const f = calmWithMemory('ma', s.w, s.phi), need = windowForCalm(s.phi), data = lineSd(s.line, 0, N_MIN - 1);
    return [
      { label: 'odchylenie linii ze wzoru (z pamięcią)', text: `${fmtCalm(f)} ms`, value: f, tag: 'gladka', strong: true },
      { label: 'wzór bez pamięci: 1,0 / √okno', text: `${fmtCalm(calm('ma', s.w))} ms`, value: calm('ma', s.w) },
      { label: 'odchylenie linii z danych (w tym przebiegu)', text: `${fmtCalm(data)} ms`, value: data },
      { label: 'efektywna liczebność okna: 1 / odchylenie linii²', text: fmtFixed(1 / (f * f), 1), value: 1 / (f * f) },
      { label: `okno potrzebne do odchylenia ${fmtNum(TARGET_SD)} przy tej pamięci`, text: need === null ? 'ponad 5 000 minut' : `${fmtInt(need)} min (średnie opóźnienie ${fmtLag(meanLag('ma', need))} min)` },
    ];
  },
  intro: `Ustaw okno ${fmtInt(W)} i przesuwaj „pamięć szumu” od 0 do ${fmtNum(PHI_HIGH)}. Porównaj odchylenie linii ze wzoru z pamięcią i ze wzoru bez niej.`,
};

export const traps: Trap[] = [
  {
    id: 'fale-z-szumu', title: 'Fale z samego wygładzenia',
    claim: `„Na wygładzonej linii widać falę ${fmtNum(Math.round(SIM30.med * 10) / 10)} ms przez pół godziny — to był epizod.”`,
    body: `Kusi, bo linia jest spokojna, więc każda fala wygląda na coś prawdziwego. Ale średnia krocząca z czystego szumu sama tworzy fale: sąsiednie punkty linii mają ${fmtInt(W_WAVE - 1)} z ${fmtInt(W_WAVE)} minut wspólnych (autokorelacja sąsiadów (okno − 1) / okno = ${fmtFixed(neighbourCorr(W_WAVE), 2)}), więc linia płynie długimi łukami o długości rzędu okna. W symulacji ${fmtInt(SIM_RUNS)} przebiegów czystego szumu (okno ${fmtInt(W_WAVE)}, ${fmtInt(N_MIN / 60)} godziny) środkowe 90% rozstępów linii leży od ${fmtFixed(SIM30.lo, 2)} do ${fmtFixed(SIM30.hi, 2)} ms (mediana ${fmtFixed(SIM30.med, 2)}), a linia przecina prawdziwy poziom średnio ${krotnie(SIM30.crossings)} — choć nic się nie działo. To efekt Słuckiego (Slutsky effect). W ponad połowie przebiegów czystego szumu linia waha się o więcej niż 4 swoje odchylenia (${fmtFixed(4 * calm('ma', W_WAVE), 2)} ms), a w co dwudziestym o ${fmtFixed(SIM30.hi, 2)} ms lub więcej. Fala ${fmtNum(Math.round(SIM30.med * 10) / 10)} ms przez pół godziny to więc zwykłe wahanie wygładzonego szumu. Sprawdzaj ją na surowych minutach testem (lekcje 10.6 i 10.7).`,
    watch: `Przełącznik „bez skoku” włączony, okno ${fmtInt(W_WAVE)}: linia faluje, a surowe minuty obok nie mają żadnego wzoru. Zmień ziarno — fale pojawiają się za każdym razem w innym miejscu.`,
    demo: waveDemo,
    fix: { lessonId: '10.6', text: 'Wykrywanie anomalii' },
  },
  {
    id: 'pamiec-szumu', title: 'Wzór 1 / √okno przy minutach z pamięcią',
    claim: `„Okno ${fmtInt(W)} zawsze daje ${fmtInt(Math.sqrt(W))} razy spokojniejszą linię.”`,
    body: `Kusi, bo wzór 1 / √okno był prosty. Ale zakłada niezależne minuty. Gdy minuty mają pamięć (lekcja 10.2), średnia z ${fmtInt(W)} sąsiadów niewiele uśrednia, bo sąsiedzi powtarzają to samo. Przy oknie ${fmtInt(W)} odchylenie linii wynosi: pamięć 0 → ${fmtCalm(calmWithMemory('ma', W, 0))} ms, pamięć ${fmtNum(PHI_MID)} → ${fmtCalm(calmWithMemory('ma', W, PHI_MID))} ms, pamięć ${fmtNum(PHI_HIGH)} → ${fmtCalm(calmWithMemory('ma', W, PHI_HIGH))} ms. Żeby przy pamięci ${fmtNum(PHI_HIGH)} wrócić do ${fmtNum(TARGET_SD)} ms, okno musi wzrosnąć do ${fmtInt(WINDOW_NEEDED)} minut — a średnie opóźnienie razem z nim, do ${fmtLag(meanLag('ma', WINDOW_NEEDED))} minuty. Przy silnej pamięci wygładzanie słabo pomaga; uczciwy spokój liczy się z [[efektywna liczebność|efektywnej liczebności]] okna (1 / odchylenie linii²), a nie z liczby minut.`,
    watch: `Okno ${fmtInt(W)}, suwak „pamięć szumu” od 0 do ${fmtNum(PHI_HIGH)}: odczyt „odchylenie linii ze wzoru” rośnie, a efektywna liczebność okna spada z ${fmtInt(W)} do ${fmtFixed(1 / calmWithMemory('ma', W, PHI_HIGH) ** 2, 1)}.`,
    demo: memDemo,
    fix: { lessonId: '10.2', text: 'Autokorelacja' },
  },
];

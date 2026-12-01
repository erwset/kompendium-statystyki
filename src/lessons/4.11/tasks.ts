/**
 * Lekcja 4.11 — zadania: który etap usuwa wadę niskich bitów, obrót ze stanu, serie najniższej lampki,
 * manipulacja etapami na modelu RANDU, znajdź błąd w notatce o generatorze.
 */
import { fmtInt, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, ManipulationTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { DROP, N_RUNS, P_MAX, R_W, R_XSH, SEED, T2_BYTE, T2_LOW5, T2_ROT, T2_STATE, T2_TOP4, T3_STREAM, T_POS, T_W, XSH, lowBits, miniStats, mixCount, type MixCfg, type PlaneStats } from './model';
import { CAM_TASK, HIST_TASK, hex, histScene, mixState, pct2, stripScene } from './scene';

const z1: ChoiceTask = {
  kind: 'wybor', id: '4.11-z1', title: 'Który etap usuwa wadę niskich bitów',
  prompt: 'Który etap PCG32 sprawia, że słabe niskie lampki stanu (o krótkich okresach, np. najniższa: 0, 1, 0, 1) w ogóle nie trafiają do wyniku?',
  options: [
    { id: 'gora', text: `Wzięcie 32 lampek od ${fmtInt(DROP)}. w górę (odcięcie ${fmtInt(DROP)} najniższych lampek)`, correct: true, why: 'Słabe lampki w ogóle nie trafiają do wyniku: najniższa wzięta lampka leży wysoko w stanie i ma bardzo długi okres.' },
    { id: 'silnik', text: 'Krok silnika: stan × mnożnik + przyrost', correct: false, why: 'Kusi, bo to tam powstaje liczba. Ale to właśnie krok silnika wytwarza przemienną parzystość — nie może jej usunąć.' },
    { id: 'przyrost', text: 'Nieparzysty przyrost', correct: false, why: 'Kusi, bo bez niego okres byłby krótszy. Ale nieparzysty przyrost zapewnia pełny okres, a parzystość stanu i tak skacze 0, 1, 0, 1.' },
    { id: 'obrot', text: 'Obrót o 5 najwyższych lampek stanu', correct: false, why: `Kusi, bo rozrzuca lampki po wyniku. Ale nawet bez obrotu najniższa lampka wyniku byłaby lampką ${fmtInt(DROP)} x, z okresem co najmniej 2^${DROP + 1}. Obrót dokłada tylko ochronę przed resztkami regularności.` },
    { id: 'xor', text: `XOR z przesunięciem o ${fmtInt(XSH)}`, correct: false, why: `Kusi, bo miesza lampki i rzeczywiście zaciera rytm 0, 1, 0, 1: najniższa lampka x to lampka 0 XOR lampka ${fmtInt(XSH)} stanu. Ale jej okres rośnie tylko z 2 do 2^${XSH + 1} (ok. ${fmtInt(Math.round(2 ** (XSH + 1) / 1000))} tys. kroków), więc symulacja na milionach liczb zobaczy jej powtórki. Krótkie okresy znikają z wyniku dopiero wtedy, gdy ${fmtInt(DROP)} najniższych lampek x w ogóle nie bierzemy.` },
  ],
  hints: ['Szukaj etapu, po którym słabe lampki stanu nie mają jak trafić do wyniku.', 'Silnik i przyrost wytwarzają stan, a nie wynik. Zostają trzy etapy mieszania.', `XOR wydłuża okres najniższej lampki tylko z 2 do 2^${XSH + 1}. Dopiero odcięcie ${fmtInt(DROP)} najniższych lampek x wyrzuca krótkie okresy z wyniku.`],
  explanation: `Wadę niskich bitów usuwa odcięcie ${fmtInt(DROP)} najniższych lampek x: do wyniku trafiają tylko lampki od ${fmtInt(DROP)}. w górę, a te mają okresy liczone w setkach milionów kroków.`,
  samples: { correct: ['gora'], wrong: ['obrot'] },
};

const z2: NumericTask = {
  kind: 'liczbowe', id: '4.11-z2', title: 'O ile obrócić wynik',
  prompt: `Stan PCG32 tuż przed wynikiem to ${hex(T2_STATE, 64)}. O ile pozycji zostanie obrócony wynik?`,
  answer: T2_ROT, tolerance: 0, answerText: `${fmtInt(T2_ROT)} pozycji`,
  mistakes: [
    { value: T2_TOP4, message: 'To liczba z 4 najwyższych lampek. Obrót czyta 5 najwyższych lampek stanu.' },
    { value: T2_BYTE, message: 'To cały pierwszy bajt (dwa znaki szesnastkowe, 8 lampek). Obrót czyta tylko 5 najwyższych lampek.' },
    { value: T2_LOW5, message: 'To 5 najniższych lampek pierwszego bajtu. Obrót czyta 5 lampek z samej góry stanu.' },
  ],
  hints: [
    'Obrót to liczba zapisana w 5 najwyższych lampkach 64-lampkowego stanu.',
    'Pierwsze dwa znaki szesnastkowe A3 to lampki 1010 0011.',
    `Pierwsze pięć lampek: 1010 0, czyli 16 + 4 = ${fmtInt(T2_ROT)}.`,
  ],
  solution: [
    'obrót = 5 najwyższych lampek stanu (stan >> 59)',
    'A = 1010, 3 = 0011, więc stan zaczyna się od lampek 1010 0011',
    `5 najwyższych lampek: 1010 0, czyli 16 + 4 = ${fmtInt(T2_ROT)}`,
  ],
  explanation: 'Każdy znak szesnastkowy to 4 lampki, więc 5 najwyższych lampek to cały pierwszy znak i najwyższa lampka drugiego.',
  samples: { correct: fmtInt(T2_ROT), wrong: fmtInt(T2_BYTE) },
};

const T3 = lowBits(SEED, T3_STREAM);
export const T3_TRUTH = T3.outRuns;
export const T3_HIT: readonly [number, number] = [4850, 5150];
export const T3_NEAR: readonly [number, number] = [4500, 5500];
const z3: PredictTask = {
  kind: 'predykcja', id: '4.11-z3', title: 'Serie najniższej lampki wyników',
  prompt: `Bierzemy ${fmtInt(N_RUNS)} wyników PCG32 (ziarno ${fmtInt(SEED)}, strumień ${fmtInt(T3_STREAM)}). Scena pokazuje najniższą lampkę pierwszych wyników. **Ile serii da najniższa lampka wszystkich ${fmtInt(N_RUNS)} wyników?** Seria to ciąg jednakowych lampek: liczba zmian 0 ↔ 1 plus jeden.`,
  input: { type: 'number', min: 1, max: N_RUNS, step: 1 },
  hints: ['Z której lampki stanu pochodzi najniższa lampka wyniku po obrocie?', `Po obrocie najniższa lampka wyniku to zwykle inna lampka stanu niż poprzednio, od lampki ${fmtInt(DROP)}. w górę. Zachowuje się jak uczciwe losowanie pół na pół.`, `Przy uczciwym losowaniu pół na pół każda kolejna lampka zmienia się z szansą 1/2, więc serii jest ok. ${fmtInt(N_RUNS)} / 2 = ${fmtInt(N_RUNS / 2)}.`],
  explanation: `Najniższa lampka wyniku pochodzi — po obrocie — z różnych lampek stanu od ${fmtInt(DROP)}. w górę, więc serii jest tyle, ile przy uczciwym losowaniu pół na pół.`,
  demo: { params: [], init: () => ({}), view: () => stripScene(T3_STREAM) } as Demo<Record<string, never>>,
  reveal: (answer) => {
    const a = Number(answer), truthText = fmtInt(T3_TRUTH);
    if (a >= N_RUNS - 1) return { truthText, verdict: 'daleko', comment: 'Tyle serii dałaby najniższa lampka stanu (0, 1, 0, 1). Wynik nie bierze najniższych lampek stanu, a obrót dokłada lampkę z miejsca zależnego od stanu.' };
    if (a >= T3_HIT[0] && a <= T3_HIT[1]) return { truthText, verdict: 'trafione', comment: `Tak: tyle, ile przy uczciwym losowaniu pół na pół. Najniższa lampka wyniku pochodzi z różnych lampek stanu od ${fmtInt(DROP)}. w górę.` };
    if (a >= T3_NEAR[0] && a <= T3_NEAR[1]) return { truthText, verdict: 'blisko', comment: `Dobry kierunek. Przy uczciwym losowaniu pół na pół serii jest ok. ${fmtInt(N_RUNS / 2)}, a odchylenia rzadko przekraczają ${fmtInt(T3_HIT[1] - N_RUNS / 2)}.` };
    return { truthText, verdict: 'daleko', comment: `Najniższa lampka wyniku zachowuje się jak uczciwe losowanie pół na pół: zmienia się w co drugim kroku, więc serii jest ok. ${fmtInt(N_RUNS / 2)}.` };
  },
  samples: { correct: T3_TRUTH, wrong: N_RUNS },
};

export const TARGET = 0.03;
const ALL_P = Array.from({ length: P_MAX + 1 }, (_, p) => p);
const XOR_SHARES = ALL_P.map((p) => miniStats({ xor: true, rot: false, p }).share);
const ROT_SHARES = ALL_P.map((p) => miniStats({ xor: false, rot: true, p }).share);
const xorOkPs = ALL_P.filter((p) => XOR_SHARES[p] < TARGET);
/** Pozycje okna, przy których sam XOR schodzi poniżej progu (pierwsza i ostatnia). */
export const XOR_OK: readonly [number, number] = [xorOkPs[0], xorOkPs[xorOkPs.length - 1]];
/** Sam XOR przy oknie na samym dole: średni odsetek dla p poniżej XOR_OK[0]. */
export const XOR_LOW_SHARE = XOR_SHARES.slice(0, XOR_OK[0]).reduce((a, b) => a + b, 0) / Math.max(1, XOR_OK[0]);
export const ROT_RANGE: readonly [number, number] = [Math.min(...ROT_SHARES), Math.max(...ROT_SHARES)];
const pRange = (a: number, b: number): string => (a === b ? fmtInt(a) : `${fmtInt(a)}–${fmtInt(b)}`);
interface ManipState { c: MixCfg; st: PlaneStats }
const demoMix: Demo<ManipState> = {
  params: [
    { id: 'xor', label: 'XOR z przesunięciem', kind: 'toggle', default: false },
    { id: 'rot', label: 'Obrót zależny od stanu', kind: 'toggle', default: false },
    { id: 'p', label: 'Pozycja wziętych lampek', help: `Lampki od p do p + ${fmtInt(T_W - 1)} stanu RANDU (${fmtInt(R_W)} lampek).`, kind: 'slider', default: T_POS, min: 0, max: P_MAX, step: 1, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const c: MixCfg = { xor: Boolean(env.params.xor ?? false), rot: Boolean(env.params.rot ?? false), p: Number(env.params.p ?? T_POS) };
    return { c, st: miniStats(c) };
  },
  view: (d) => histScene(d.st, CAM_TASK, HIST_TASK, [`model RANDU: ${fmtInt(T_W)} lampek od lampki ${fmtInt(d.c.p)}`, mixState(d.c.xor, d.c.rot)], 'Igły: trójki przy płaszczyznach. Gładki garb: płaszczyzn nie widać.'),
  readouts: (d) => [{ label: 'trójki przy płaszczyznach', text: pct2(d.st.share), value: d.st.share, strong: true }, { label: 'włączone etapy mieszania', text: fmtInt(mixCount(d.c)), value: mixCount(d.c) }],
};
const z4: ManipulationTask = {
  kind: 'manipulacja', id: '4.11-z4', title: 'Jak najmniej mieszania',
  prompt: `Model RANDU z przełącznikami etapów wyjścia. Włącz jak najmniej etapów mieszania tak, żeby przy płaszczyznach zostało mniej niż ${fmtPct(TARGET)} trójek.`,
  demo: demoMix,
  check: (state) => {
    const d = state as ManipState, k = mixCount(d.c), sh = d.st.share, line = `przy płaszczyznach: ${pct2(sh)}; włączonych etapów: ${fmtInt(k)}`;
    if (k === 0) return { ok: false, status: `Obcięcie nie usuwa płaszczyzn: ${pct2(sh)}; włączonych etapów: 0.` };
    if (sh >= TARGET) return { ok: false, status: `${line}. Ten etap przy tej pozycji okna nie wystarcza.` };
    if (k === 2) return { ok: false, status: `${line}. Działa, ale da się mniejszym kosztem.` };
    return { ok: true, status: `${line}. Wystarczył jeden etap.` };
  },
  hints: [
    'Samo przesuwanie okna wziętych lampek niczego nie zmienia — sprawdź.',
    'Wystarczy jeden etap, który nie jest rachunkiem „razy i plus”. Uważaj tylko, gdzie stoi okno.',
    `Na przykład sam obrót: ok. ${pct2(miniStats({ xor: false, rot: true, p: T_POS }).share)} przy p = ${fmtInt(T_POS)}. Sam XOR przy p = ${fmtInt(T_POS)} daje ${pct2(miniStats({ xor: true, rot: false, p: T_POS }).share)}, ale przy oknie na samej górze nie wystarcza: XOR z przesunięciem o ${fmtInt(R_XSH)} nie zmienia ${fmtInt(R_XSH)} najwyższych lampek. Nie wystarcza też przy oknie na samym dole (p = ${pRange(0, XOR_OK[0] - 1)}: ok. ${pct2(XOR_LOW_SHARE)}).`,
  ],
  explanation: `Obcięcie zachowuje zależność między stanami. Niszczy ją etap, który nie jest rachunkiem „razy i plus na zegarze”. Obrót działa przy każdym położeniu okna (od ${pct2(ROT_RANGE[0])} do ${pct2(ROT_RANGE[1])}). Sam XOR wystarcza tylko przy oknie w środku stanu (p od ${fmtInt(XOR_OK[0])} do ${fmtInt(XOR_OK[1])}): przy oknie na samej górze XOR z przesunięciem o ${fmtInt(R_XSH)} nie zmienia ${fmtInt(R_XSH)} najwyższych lampek, a przy oknie na samym dole zostaje ok. ${pct2(XOR_LOW_SHARE)}.`,
  samples: { correct: { xor: false, rot: true, p: T_POS }, wrong: { xor: false, rot: false, p: P_MAX } },
};

const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '4.11-z5', title: 'Notatka o generatorze symulatora',
  prompt: 'Zaznacz błędne fragmenty notatki.',
  context: 'Notatka zespołu o generatorze liczb w symulatorze botów.',
  segments: [
    { id: 'a', text: 'Silnik PCG to LCG z pełnym okresem 2^64, bo przyrost jest nieparzysty, a mnożnik daje resztę 1 z dzielenia przez 4.', isError: false, why: 'Poprawne: to warunki pełnego okresu z lekcji 4.4 dla zakresu będącego potęgą dwójki.' },
    { id: 'b', text: 'Dla bezpieczeństwa wyniki PCG32 dzielimy jeszcze przez 2^16, żeby pozbyć się słabych niskich bitów.', isError: true, why: 'Błąd: wyniki PCG32 nie mają słabych niskich bitów — wycięło je już mieszanie wyjścia. Dzielenie tylko marnuje 16 lampek.' },
    { id: 'c', text: 'Każdy bot dostaje strumień = numer bota, ziarno wspólne — strumienie są niezależne.', isError: true, why: 'Błąd: przy wspólnym ziarnie strumienie bywają skorelowane. Numer bota trzeba najpierw przemieszać (SplitMix, streamSeed albo SeedSequence.spawn w numpy).' },
    { id: 'd', text: 'PCG32 nie nadaje się do tokenów sesji.', isError: false, why: 'Poprawne: PCG32 nie jest generatorem kryptograficznym — nikt nie projektował go tak, żeby z wyników nie dało się odgadnąć następnych (lekcja 4.20).' },
  ],
  hints: ['Dwa fragmenty są błędne.', 'Sprawdź, czy wyniki PCG mają jeszcze wadę niskich bitów i co łączy strumienie o tym samym ziarnie.', 'Błędne są: dzielenie wyników przez 2^16 (niskie bity są już dobre) i wspólne ziarno z numerem bota jako strumieniem (strumienie skorelowane).'],
  explanation: 'Wyniki PCG32 zostawiamy jak są; strumienie botów wyprowadzamy z jednego ziarna przez mieszanie.',
  correctReasoning: 'Silnik daje pełny okres, a mieszanie wyjścia usuwa wadę niskich bitów, więc wyniki zostawiamy jak są. Strumienie botów wyprowadzamy z jednego ziarna przez mieszanie (SplitMix, streamSeed, SeedSequence.spawn). Do tokenów sesji bierzemy generator kryptograficzny.',
  samples: { correct: ['b', 'c'], wrong: ['b'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];

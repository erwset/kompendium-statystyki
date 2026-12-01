/** Lekcja 12.1 — zadania: wybór jednostki, efektywna liczebność, liczba sesji a alarmy, gęstszy zapis, notatka z błędami. */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, FindErrorTask, ManipulationTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { ALPHA, BASE, SAMPLES, WORLDS, Z95, alarmRate, effectiveOf, emptyWorlds, iccSession, seNaive, seTrue, sessionMultiplier, type Design } from './model';
import { type SimState, simReadouts, worldsAction } from './sandbox';
import { barsScene, effectiveScene, roundTo, pp } from './scene';

// ── 1. jednostka w pięciu analizach ──
const z1: MethodTask = {
  kind: 'dobierz-metode', id: '12.1-z1', title: 'Jednostka w pięciu analizach',
  prompt: 'Dla każdej analizy wskaż jednostkę, na której trzeba liczyć test albo przedział.',
  options: [{ id: 'probka', label: 'próbka' }, { id: 'sesja', label: 'sesja' }, { id: 'gracz', label: 'gracz' }, { id: 'dzien', label: 'dzień' }],
  scenarios: [
    { id: 'a', text: 'Czy gracze z mocnym sprzętem częściej wracają do Areny? 300 graczy, każdy po kilka sesji.', correct: 'gracz', why: 'Sprzęt jest cechą gracza i to na graczy chcemy uogólnić wynik.' },
    { id: 'b', text: 'Przy starcie każdej sesji klient losuje stare albo nowe oświetlenie. Czy nowe wydłuża czas klatki? 4 000 sesji od 3 800 graczy.', correct: 'sesja', why: 'Losowano sesję: to ona dostała oświetlenie, a prawie każdy gracz ma tylko jedną sesję. Nie zawsze wygrywa najwyższy poziom — liczy się to, co losowano.' },
    { id: 'c', text: 'Serwer fizyki przełączono na nową wersję w środę. Mamy 14 dni minutowych pomiarów czasu odpowiedzi.', correct: 'dzien', why: 'Zmiana dotyczy całych dni: warunki są wspólne dla wszystkich graczy danego dnia, więc minuty jednego dnia nie są niezależne (lekcje 10.2 i 11.6).' },
    { id: 'd', text: 'Mapa ciepła Areny z 300 000 próbek od 60 graczy. Czy gorący punkt przy konsoli jest stały?', correct: 'gracz', why: 'Pytamy, czy punkt powtórzy się u innych graczy, więc niepewność mapy liczymy, losując całe jednostki, które trafiają do danych niezależnie: tu graczy, a sesje tylko wtedy, gdy każdy gracz ma jedną (tak jest w lekcji 12.3).' },
    { id: 'e', text: 'Ile czasu tester spędził w Tunelu w nagraniu jednej sesji testowej?', correct: 'probka', why: 'To opis jednej sesji bez uogólniania: sumujemy czas jej próbek w Tunelu.' },
  ],
  hints: [
    'Najpierw zapytaj: do czego chcesz uogólnić wynik?',
    'Potem: na jakim poziomie zmienia się porównywana cecha albo co losowano? Najwyższy poziom nie zawsze jest właściwy.',
    'Klucz: (a) gracz — cecha gracza; (b) sesja — losowano sesję; (c) dzień — warunki wspólne dla dnia; (d) gracz — powtarzalność u innych graczy; (e) próbka — opis jednej sesji.',
  ],
  explanation: 'Jednostka to poziom, na którym różni się porównywana cecha, z którego uogólniamy i który losowano albo trafia do danych niezależnie. Dlatego raz jest to gracz, raz sesja, raz dzień, a przy opisie jednej sesji — próbka.',
  samples: { correct: { a: 'gracz', b: 'sesja', c: 'dzien', d: 'gracz', e: 'probka' }, wrong: { a: 'gracz', b: 'gracz', c: 'dzien', d: 'gracz', e: 'sesja' } },
};

// ── 2. efektywna liczebność ──
export const Z2 = { players: 120, sessions: 4, samples: 600, rS: 0.25, rU: 0.08 } as const;
const Z2_TOTAL = Z2.players * Z2.sessions * Z2.samples;
const Z2_A = (Z2.samples - 1) * Z2.rS, Z2_B = (Z2.sessions - 1) * Z2.samples * Z2.rU;
export const Z2_DEFF = 1 + Z2_A + Z2_B;
export const Z2_ANSWER = Z2_TOTAL / Z2_DEFF;
const deffLine = `efekt schematu = 1 + ${fmtInt(Z2.samples - 1)} × ${fmtNum(Z2.rS)} + ${fmtInt(Z2.sessions - 1)} × ${fmtInt(Z2.samples)} × ${fmtNum(Z2.rU)} = 1 + ${fmtNum(Z2_A)} + ${fmtNum(Z2_B)} = ${fmtNum(Z2_DEFF)}`;
const z2: NumericTask = {
  kind: 'liczbowe', id: '12.1-z2', title: 'Ilu niezależnym próbkom odpowiadają dane',
  prompt: `Dane: ${fmtInt(Z2.players)} graczy × ${fmtInt(Z2.sessions)} sesje × ${fmtInt(Z2.samples)} próbek. Korelacja próbek w sesji wynosi ${fmtNum(Z2.rS)}, a sesji w graczu ${fmtNum(Z2.rU)}. Ilu niezależnym próbkom odpowiadają te dane (efektywna liczebność)? Podaj liczbę całkowitą.`,
  answer: Z2_ANSWER, tolerance: 5, answerText: fmtInt(Math.round(Z2_ANSWER)),
  mistakes: [
    { value: Z2_TOTAL, tolerance: 1, message: 'To liczba wszystkich próbek, jakby każda była niezależna. Brakuje dzielenia przez efekt schematu.' },
    { value: Z2_TOTAL / (1 + Z2_A), tolerance: 5, message: 'Pominięto drugi składnik efektu schematu: sesje jednego gracza też są do siebie podobne.' },
    { value: Z2.players * Z2.sessions, tolerance: 0.5, message: 'To liczba sesji. Pytanie dotyczy próbek po uwzględnieniu podobieństwa na obu piętrach.' },
    { value: Z2.players, tolerance: 0.5, message: 'To liczba graczy, czyli niezależnych jednostek. Efektywna liczebność próbek liczy się wzorem z efektem schematu.' },
  ],
  hints: [
    'Wzór na efekt schematu z kroku 3 ma dwa składniki: podobieństwo w sesji i podobieństwo w graczu.',
    `Składniki: ${fmtInt(Z2.samples - 1)} × ${fmtNum(Z2.rS)} = ${fmtNum(Z2_A)} oraz ${fmtInt(Z2.sessions - 1)} × ${fmtInt(Z2.samples)} × ${fmtNum(Z2.rU)} = ${fmtNum(Z2_B)}.`,
    `${deffLine}; wszystkich próbek ${fmtInt(Z2.players)} × ${fmtInt(Z2.sessions)} × ${fmtInt(Z2.samples)} = ${fmtInt(Z2_TOTAL)}; efektywna liczebność = ${fmtInt(Z2_TOTAL)} / ${fmtNum(Z2_DEFF)} = ${fmtInt(Math.round(Z2_ANSWER))}.`,
  ],
  solution: [
    'efekt schematu = 1 + (próbek w sesji − 1) × korelacja w sesji + (sesji gracza − 1) × próbek w sesji × korelacja w graczu',
    deffLine,
    `efektywna liczebność = liczba próbek / efekt schematu = ${fmtInt(Z2_TOTAL)} / ${fmtNum(Z2_DEFF)} = ${fmtInt(Math.round(Z2_ANSWER))}`,
  ],
  explanation: `Z ${fmtInt(Z2_TOTAL)} próbek zostaje informacja warta ok. ${fmtInt(Math.round(Z2_ANSWER))} niezależnych. Drugi składnik (sesje jednego gracza) jest prawie tak duży jak pierwszy — bez niego wynik byłby dwa razy za duży.`,
  samples: { correct: fmtInt(Math.round(Z2_ANSWER)), wrong: fmtInt(Z2_TOTAL) },
};

// ── 3. od ilu sesji test po sesjach przekracza 10% ──
export const K_MAX = 10;
export const GOAL = 0.1;
const withK = (k: number): Design => ({ ...BASE, sessions: k });
const RATES = Array.from({ length: K_MAX }, (_, i) => alarmRate(withK(i + 1), 1));
/** Najmniejsza liczba sesji, przy której test po sesjach alarmuje częściej niż w 10% — liczona po wszystkich ustawieniach. */
export const K_FIRST = RATES.findIndex((r) => r > GOAL) + 1;
type KState = SimState & { k: number };
const kDemo: Demo<KState> = {
  params: [{ id: 'k', label: 'Sesji na gracza', kind: 'slider', default: 1, min: 1, max: K_MAX, step: 1, format: (v) => fmtInt(v) }],
  init: (env) => {
    const k = Math.round(Number(env.params.k));
    return { k, worlds: emptyWorlds(withK(k)), level: 1 };
  },
  view: (s) => barsScene(RATES.map((rate, i) => (i + 1 === s.k ? { k: s.k, rate } : null)), s.k, 'Fałszywe alarmy testu po sesjach (wzór) przy wybranej liczbie sesji. Sprzęt nie ma wpływu.', false, GOAL),
  readouts: (s) => simReadouts(s),
  actions: [worldsAction<KState>()],
};
const mult = (k: number): number => roundTo(sessionMultiplier(withK(k)), 2);
const z3: ManipulationTask = {
  kind: 'manipulacja', id: '12.1-z3', title: 'Od ilu sesji test po sesjach przestaje trzymać poziom',
  prompt: `Badanie jak w lekcji: ${fmtInt(BASE.group)} graczy na grupę, ${fmtInt(BASE.samples)} próbek na sesję, te same korelacje, test po sesjach, sprzęt bez wpływu. **Znajdź najmniejszą liczbę sesji na gracza, przy której test daje ponad ${fmtPct(GOAL, 0)} fałszywych alarmów.** Akcja „${fmtInt(WORLDS)} światów” sprawdza wynik symulacją.`,
  demo: kDemo,
  check: (state) => {
    const s = state as KState, r = RATES[s.k - 1];
    const now = `${fmtInt(s.k)} ${s.k === 1 ? 'sesja' : s.k < 5 ? 'sesje' : 'sesji'} na gracza: ${fmtPct(r, 1)} fałszywych alarmów (wzór)`;
    if (r <= GOAL) return { ok: false, status: `${now} — jeszcze nie ponad ${fmtPct(GOAL, 0)}.` };
    if (s.k === K_FIRST) return { ok: true, status: `${now} — ponad ${fmtPct(GOAL, 0)}, a o jedną sesję mniej jeszcze nie.` };
    return { ok: false, status: `${now} — ponad ${fmtPct(GOAL, 0)}. Czy to najmniejsza taka liczba?` };
  },
  hints: [
    'Przy jednej sesji na gracza test po sesjach jest uczciwy: sesja to wtedy gracz.',
    `Każda dodatkowa sesja dokłada ok. ${fmtFixed(mult(2) - 1, 2)} do mnożnika wariancji, której test nie widzi — alarmów przybywa od razu, nie dopiero przy wielu sesjach.`,
    `Przy 2 sesjach mnożnik ${fmtFixed(mult(2), 2)}, granica testu to ${fmtFixed(Z95, 2)} / √${fmtFixed(mult(2), 2)} typowego rozrzutu i alarmów jest ${fmtPct(RATES[1], 1)}. Przy 3 sesjach mnożnik ${fmtFixed(mult(3), 2)} i alarmów ${fmtPct(RATES[2], 1)}.`,
  ],
  explanation: `Już ${fmtInt(K_FIRST)} sesje na gracza przekraczają ${fmtPct(GOAL, 0)} (${fmtPct(RATES[K_FIRST - 2], 1)} przy ${fmtInt(K_FIRST - 1)}, ${fmtPct(RATES[K_FIRST - 1], 1)} przy ${fmtInt(K_FIRST)}). Problem nie zaczyna się przy „dużej” liczbie sesji — każda sesja ponad jedną psuje test.`,
  samples: { correct: { k: K_FIRST }, wrong: { k: 5 } },
};

// ── 4. dziesięć razy gęstszy zapis ──
const withM = (m: number): Design => ({ ...BASE, samples: m });
const N_NOW = effectiveOf(BASE), N_DENSE = effectiveOf(withM(10 * SAMPLES));
const N_AT = [effectiveOf(withM(10)), effectiveOf(withM(100))];
const R_S = roundTo(iccSession(BASE), 2);
const DEFF_DENSE = roundTo(1 + (10 * SAMPLES - 1) * R_S + (BASE.sessions - 1) * 10 * SAMPLES * BASE.iccUser, 1);
const CURVE_TO_NOW: Array<[number, number]> = Array.from({ length: 31 }, (_, i) => {
  const m = 10 ** (1 + (2 * i) / 30);
  return [m, effectiveOf(withM(m))];
});
export const LIMIT = effectiveOf(withM(1e12));
const z4: PredictTask = {
  kind: 'predykcja', id: '12.1-z4', title: 'Zapis dziesięć razy gęstszy',
  prompt: `Zapisujemy pozycję dziesięć razy gęściej: ${fmtInt(10 * SAMPLES)} próbek na sesję zamiast ${fmtInt(SAMPLES)}. Reszta jak w lekcji. Efektywna liczebność na grupę przy ${fmtInt(10)} próbkach na sesję wynosi ${fmtFixed(N_AT[0], 1)}, przy ${fmtInt(100)} — ${fmtFixed(N_AT[1], 1)}, przy ${fmtInt(SAMPLES)} — ${fmtFixed(N_NOW, 1)}. **Ile wyniesie przy ${fmtInt(10 * SAMPLES)}?**`,
  input: { type: 'number', min: 0, max: 100000, step: 0.1 },
  // scenę silnik pokazuje dopiero po odpowiedzi — dane potrzebne przed nią stoją w treści
  demo: { params: [], init: () => ({}), view: () => effectiveScene(CURVE_TO_NOW, [SAMPLES, N_NOW], LIMIT, 'Efektywna liczebność na grupę przy coraz gęstszym zapisie. Przerywana linia — granica przy nieskończenie gęstym zapisie.') },
  hints: [
    `Porównaj przyrost od ${fmtInt(10)} do ${fmtInt(100)} próbek z przyrostem od ${fmtInt(100)} do ${fmtInt(SAMPLES)}.`,
    'Kolejne próbki jednej sesji mówią prawie to samo, a sesje jednego gracza — też podobnie. Liczba graczy się nie zmienia.',
    `efekt schematu = 1 + ${fmtInt(10 * SAMPLES - 1)} × ${fmtFixed(R_S, 2)} + ${fmtInt(BASE.sessions - 1)} × ${fmtInt(10 * SAMPLES)} × ${fmtFixed(BASE.iccUser, 2)} = ${fmtFixed(DEFF_DENSE, 1)}; efektywna liczebność = ${fmtInt(BASE.group * BASE.sessions * 10 * SAMPLES)} / ${fmtFixed(DEFF_DENSE, 1)} = ${fmtFixed(N_DENSE, 1)}.`,
  ],
  explanation: `Ok. ${fmtFixed(N_DENSE, 1)} — prawie tyle samo co dziś. Granicą jest liczba graczy i ich różnorodność (${fmtFixed(LIMIT, 1)} przy nieskończenie gęstym zapisie), nie gęstość zapisu.`,
  reveal: (answer) => {
    const g = Number(answer), truthText = fmtFixed(N_DENSE, 1);
    if (g >= 3000) return { truthText, verdict: 'daleko', comment: 'Dziesięć razy więcej próbek nie daje dziesięć razy więcej informacji: kolejne próbki jednej sesji mówią prawie to samo.' };
    if (g >= 700 && g <= 770) return { truthText, verdict: 'trafione', comment: 'Tak: efektywna liczebność prawie się nie zmienia. Granicą jest liczba graczy, nie gęstość zapisu.' };
    if (g >= 600 && g <= 900) return { truthText, verdict: 'blisko', comment: `Dobry kierunek. Krzywa jest już prawie płaska — przyrost to ułamek jednej próbki (z ${fmtFixed(N_NOW, 1)} do ${fmtFixed(N_DENSE, 1)}).` };
    return { truthText, verdict: 'daleko', comment: 'Gęstszy zapis nie zmniejsza efektywnej liczebności, ale też prawie jej nie zwiększa: krzywa jest już płaska.' };
  },
  samples: { correct: roundTo(N_DENSE, 1), wrong: roundTo(10 * N_NOW, 0) },
};

// ── 5. notatka z błędami ──
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '12.1-z5', title: 'Notatka po analizie',
  prompt: 'Które zdania notatki są błędne?',
  context: `Analiza podobnych danych: ${fmtInt(2 * BASE.group)} graczy (${fmtInt(BASE.group)} ze słabym, ${fmtInt(BASE.group)} z mocnym sprzętem), po ${fmtInt(BASE.sessions)} sesji, po ${fmtInt(BASE.samples)} próbek na sesję. Pytanie: czy sprzęt zmienia udział czasu w Arenie?`,
  segments: [
    { id: 's1', text: `Mamy ${fmtInt(2 * BASE.group * BASE.sessions * BASE.samples)} próbek, więc błąd różnicy udziałów wynosi ok. ${pp(seNaive(BASE) * 100, 1)}.`, isError: true, why: `To błąd naiwny, liczony tak, jakby każda próbka była niezależna. Jednostką jest gracz, a prawdziwy błąd to ok. ${pp(seTrue(BASE) * 100, 2)}.` },
    { id: 's2', text: 'Każdego gracza zamieniłem na jeden udział — średnią z jego sesji, bo sesje są równej długości.', isError: false, why: 'Dobrze: przy równych sesjach średnia z sesji to dokładnie udział wszystkich próbek gracza.' },
    { id: 's3', text: `Test na ${fmtInt(2 * BASE.group * BASE.sessions)} sesjach dał p = 0,03, więc różnica jest prawdziwa.`, isError: true, why: `Sesje jednego gracza nie są niezależne. Przy ${fmtInt(BASE.sessions)} sesjach na gracza test po sesjach alarmuje w ok. ${fmtPct(alarmRate(BASE, 1), 0)} światów bez różnicy zamiast w ${fmtPct(ALPHA, 0)}.` },
    { id: 's4', text: 'Do następnego badania potrzebujemy więcej graczy, nie gęstszego zapisu.', isError: false, why: 'Dobrze: pewność ogranicza liczba graczy; gęstszy zapis prawie nie zwiększa efektywnej liczebności.' },
  ],
  correctReasoning: `${fmtInt(2 * BASE.group * BASE.sessions * BASE.samples)} próbek to ${fmtInt(2 * BASE.group)} niezależnych graczy. Każdego gracza zamieniamy na jeden udział i testujemy na tych liczbach; błąd liczony z rozrzutu graczy jest ok. ${fmtInt(Math.round(seTrue(BASE) / seNaive(BASE)))} razy większy niż naiwny. Test po sesjach też przesadza z pewnością, bo sesje jednego gracza są podobne. Kolejne badanie poprawi więcej graczy, nie gęstszy zapis.`,
  hints: ['Co w tych danych jest naprawdę niezależne?', 'Ile sesji ma jeden gracz i czy są do siebie podobne?', 'Błędne są zdania o błędzie z miliona próbek i o teście po sesjach; poprawne — agregacja do gracza i wniosek o liczbie graczy.'],
  explanation: 'Błędne są dwa zdania, które liczą próbki albo sesje jak niezależne obserwacje. Agregacja do gracza i plan „więcej graczy” są poprawne.',
  samples: { correct: ['s1', 's3'], wrong: ['s1', 's2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];

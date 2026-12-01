/**
 * Lekcja 12.5 — zadania: które miary porównać wprost, krętość okna, ile drogi zostaje przy zapisie co 2 s,
 * kolejność porównania tras, znajdź błąd w notatce po wdrożeniu.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ChoiceTask, Demo, FindErrorTask, NumericTask, OrderTask, PredictTask, SceneSpec, Task, Vec3 } from '../../engine/types';
import type { TrueTrajectory } from '../../world';
import { ANCHOR, ANCHOR_R21, DEFAULT_SEED_X, DIGITS, MANY, STEP_A, STEP_B, STEP_TASK, WINDOW, keepVerdict, measures, recordOf, trajectoryFor } from './model';
import { stationScene } from './scene';

const sec = (h: number): string => `${fmtNum(h)} s`;
const rd = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
const pctShown = (a: number, b: number, d: number): string => `${fmtFixed(Math.abs((rd(b, d) / rd(a, d) - 1) * 100), 1)}%`;
const A2 = ANCHOR[STEP_A], A1 = ANCHOR[STEP_B];

// ───────────────────────────── z1: wybór wielokrotny ─────────────────────────────

const z1: ChoiceTask = {
  kind: 'wybor', id: '12.5-z1', title: 'Co porównać wprost', multiple: true,
  prompt: `Build 1.5 zapisuje pozycję co ${sec(STEP_A)}, build 1.6 co ${sec(STEP_B)}. Gracze chodzą tak samo. **Które miary możesz porównać między buildami wprost, bez przepróbkowania?** Zaznacz wszystkie.`,
  options: [
    { id: 'arena', text: 'czas spędzony w Arenie', correct: true, why: 'Liczy się z chwil, w których gracz był w Arenie, a nie z odległości między próbkami. Przy zapisie co sekundę wejście i wyjście przesuwa się najwyżej o ułamek sekundy.' },
    { id: 'przem', text: 'przemieszczenie start–koniec', correct: true, why: 'Zależy tylko od dwóch skrajnych położeń, a oba zapisy mają próbkę na początku i na końcu sesji.' },
    { id: 'wizyty', text: 'liczba sesji, które odwiedziły Arenę', correct: true, why: 'Wizyta w Arenie trwa długo w porównaniu z krokiem zapisu, więc oba zapisy ją widzą.' },
    { id: 'droga', text: 'długość drogi', correct: false, why: `Kusi, bo różnica to „tylko” ${pctShown(A2.L, A1.L, DIGITS.L)}. Ale cała ta różnica to zapis: rzadsze próbki ścinają zakręty.` },
    { id: 'predkosc', text: 'średnia prędkość', correct: false, why: 'Kusi, bo prędkość wydaje się cechą gracza. Ale prędkość = droga / czas, więc dziedziczy błąd drogi w tej samej proporcji.' },
    { id: 'kretosc', text: `krętość w oknie ${sec(WINDOW)}`, correct: false, why: `Kusi, bo to miara kształtu, nie długości. Ale w liczniku ma drogę z próbek, a okno z rzadszego zapisu kończy się wcześniej: średnio ${pctShown(A2.T, A1.T, DIGITS.T)} spadku.` },
    { id: 'postoj', text: 'czas postoju', correct: false, why: `Kusi, bo postój to po prostu stanie w miejscu. Ale krótki postój w odcinku ${sec(STEP_B)} miesza się z marszem i średnia prędkość odcinka przekracza próg.` },
  ],
  hints: [
    'Która miara korzysta z odległości między kolejnymi próbkami?',
    'Czas w strefie liczy się z chwil, nie z odległości. Przemieszczenie bierze tylko dwa skrajne punkty.',
    `Średnio w ${fmtInt(MANY)} sesjach przy przejściu z ${sec(STEP_A)} na ${sec(STEP_B)}: czas w Arenie ${fmtFixed(A2.A, DIGITS.A)} → ${fmtFixed(A1.A, DIGITS.A)} s, przemieszczenie ${fmtFixed(A2.D, DIGITS.D)} → ${fmtFixed(A1.D, DIGITS.D)} m; droga ${fmtFixed(A2.L, DIGITS.L)} → ${fmtFixed(A1.L, DIGITS.L)} m (−${pctShown(A2.L, A1.L, DIGITS.L)}), prędkość ${fmtFixed(A2.V, DIGITS.V)} → ${fmtFixed(A1.V, DIGITS.V)} m/s, krętość ${fmtFixed(A2.T, DIGITS.T)} → ${fmtFixed(A1.T, DIGITS.T)} (−${pctShown(A2.T, A1.T, DIGITS.T)}), postój ${fmtFixed(A2.S, DIGITS.S)} → ${fmtFixed(A1.S, DIGITS.S)} s (−${pctShown(A2.S, A1.S, DIGITS.S)}).`,
  ],
  explanation: 'Wprost porównasz miary liczone z chwil albo ze skrajnych punktów: czas w strefach, przemieszczenie, odwiedziny długich stref. Droga, prędkość, krętość i postój korzystają z odległości między kolejnymi próbkami, więc najpierw sprowadź oba zapisy do wspólnego, rzadszego kroku.',
  samples: { correct: ['arena', 'przem', 'wizyty'], wrong: ['arena', 'droga'] },
};

// ───────────────────────────── z2: krętość okna ─────────────────────────────

export const Z2: ReadonlyArray<readonly [number, number]> = [[0, 0], [2, 0], [2, 2], [4, 2], [4, 4], [6, 4]];
export const Z2_STEP = 2;
const Z2_COUNT = fmtCount(Z2.length, 'próbka', 'próbki', 'próbek');
const segs = Z2.slice(1).map((p, i) => Math.hypot(p[0] - Z2[i][0], p[1] - Z2[i][1]));
export const Z2_PATH = segs.reduce((a, b) => a + b, 0);
const last = Z2[Z2.length - 1], dx = last[0] - Z2[0][0], dy = last[1] - Z2[0][1];
export const Z2_DISP = Math.hypot(dx, dy);
export const Z2_T = Z2_PATH / Z2_DISP;
const dispShown = rd(Z2_DISP, 2);
/** co druga próbka (zapis co 4 s) i jej krętość */
export const Z2_HALF = Z2.filter((_, i) => i % 2 === 0);
const halfPath = Z2_HALF.slice(1).reduce((acc, p, i) => acc + Math.hypot(p[0] - Z2_HALF[i][0], p[1] - Z2_HALF[i][1]), 0);
export const Z2_HALF_T = halfPath / Math.hypot(Z2_HALF[Z2_HALF.length - 1][0] - Z2_HALF[0][0], Z2_HALF[Z2_HALF.length - 1][1] - Z2_HALF[0][1]);
const z2Scene = (): SceneSpec => {
  const P: Vec3[] = Z2.map((p) => [p[0], p[1], 0]);
  return {
    camera: { mode: 'ortho', position: [3.2, 1.9, 30], target: [3.2, 1.9, 0], viewHeight: 7.4, viewWidth: (7.4 * 624) / 470 },
    actors: [
      { kind: 'axis', id: 'os-x', from: [0, -0.6, 0], to: [6, -0.6, 0], ticks: axisTicks([0, 6], 4, (v) => fmtInt(v)), title: 'x [m]' },
      { kind: 'axis', id: 'os-y', from: [-0.6, 0, 0], to: [-0.6, 4, 0], ticks: axisTicks([0, 4], 3, (v) => fmtInt(v)), tickDir: [-1, 0, 0], title: 'y [m]' },
      { kind: 'lines', id: 'trasa', series: [
        { key: 'droga', points: P, color: 'blue', width: 3, tags: ['przed'] },
        { key: 'prosta', points: [P[0], P[P.length - 1]], color: 'accent', width: 2, dashed: true, tags: ['okno'] },
      ] },
      { kind: 'blocks', id: 'probki', shape: 'sphere', items: P.map((p, i) => ({ key: `p${i}`, pos: p, size: 0.22, color: 'blue', info: `${sec(i * Z2_STEP)}: (${fmtNum(Z2[i][0])}; ${fmtNum(Z2[i][1])}) m` })) },
    ],
    caption: `${Z2_COUNT} od 0 do ${sec((Z2.length - 1) * Z2_STEP)}, co ${sec(Z2_STEP)}. Przerywana linia łączy pierwszą i ostatnią próbkę.`,
  };
};
const z2: NumericTask = {
  kind: 'liczbowe', id: '12.5-z2', title: 'Krętość jednego okna',
  prompt: `Fragment trasy od 0 do ${sec((Z2.length - 1) * Z2_STEP)}, próbki co ${sec(Z2_STEP)} w punktach ${Z2.map((p) => `(${fmtNum(p[0])}; ${fmtNum(p[1])})`).join(', ')} [m]. **Ile wynosi krętość tego fragmentu?** Podaj z dwoma miejscami po przecinku.`,
  answer: Z2_T, tolerance: 0.01, answerText: fmtFixed(Z2_T, 2),
  mistakes: [
    { value: Z2_DISP / Z2_PATH, message: 'To odwrotność: przemieszczenie / droga (prostoliniowość). Krętość ma drogę w liczniku i jest zawsze co najmniej 1.' },
    { value: 1, message: 'Gracz szedł ogólnie w jednym kierunku, ale zygzakiem: droga jest dłuższa od odcinka prostego, więc krętość jest większa od 1.' },
    { value: Z2_PATH / dx, message: 'W mianowniku jest samo przesunięcie w poziomie. Przemieszczenie to odległość w linii prostej, z obiema współrzędnymi.' },
  ],
  hints: [
    `Najpierw droga: ${fmtInt(segs.length)} odcinków między kolejnymi próbkami.`,
    `Każdy odcinek ma ${fmtNum(segs[0])} m, więc droga = ${fmtInt(segs.length)} × ${fmtNum(segs[0])} = ${fmtNum(Z2_PATH)} m. Teraz przemieszczenie od pierwszego do ostatniego punktu.`,
    `przemieszczenie = √(${fmtNum(dx)}² + ${fmtNum(dy)}²) = √${fmtNum(dx * dx + dy * dy)} = ${fmtFixed(dispShown, 2)} m; krętość = ${fmtNum(Z2_PATH)} / ${fmtFixed(dispShown, 2)} = ${fmtFixed(Z2_PATH / dispShown, 2)}`,
  ],
  solution: [
    `droga = ${fmtInt(segs.length)} × ${fmtNum(segs[0])} = ${fmtNum(Z2_PATH)} m`,
    `przemieszczenie = √(${fmtNum(dx)}² + ${fmtNum(dy)}²) = √${fmtNum(dx * dx + dy * dy)} = ${fmtFixed(dispShown, 2)} m`,
    `krętość = droga / przemieszczenie = ${fmtNum(Z2_PATH)} / ${fmtFixed(dispShown, 2)} = ${fmtFixed(Z2_PATH / dispShown, 2)}`,
  ],
  explanation: `Zygzak co ${sec(Z2_STEP)} daje drogę o ok. ${fmtInt(Math.round((Z2_T - 1) * 100))}% dłuższą od linii prostej. Przy zapisie co ${sec(2 * Z2_STEP)} zostałyby punkty ${Z2_HALF.map((p) => `(${fmtNum(p[0])}; ${fmtNum(p[1])})`).join(', ')}, leżące na jednej prostej, a krętość spadłaby do ${fmtNum(Z2_HALF_T)}: to ten sam mechanizm co w lekcji.`,
  demo: { params: [], init: () => ({}), view: z2Scene },
  samples: { correct: fmtFixed(Z2_T, 2), wrong: fmtFixed(Z2_PATH / dx, 2) },
};

// ───────────────────────────── z3: predykcja na scenie ─────────────────────────────

/** procent drogi z zapisu co 1 s, który zostaje przy zapisie co 2 s (z pokazanych dróg, jedno miejsce) */
export function keptPct(traj: TrueTrajectory): { pct: number; l1: number; l2: number } {
  const l1 = rd(measures(recordOf(traj, STEP_B)).L, DIGITS.L), l2 = rd(measures(recordOf(traj, STEP_TASK)).L, DIGITS.L);
  return { pct: Math.round((l2 / l1) * 1000) / 10, l1, l2 };
}
const W = 624, H = 470;
interface Z3State { traj: TrueTrajectory }
const z3Demo: Demo<Z3State> = {
  params: [],
  init: (env) => ({ traj: trajectoryFor(env.seed) }),
  view: (s) => {
    const base = stationScene({ records: [{ track: recordOf(s.traj, STEP_B), color: 'orange', id: 'b' }, { track: recordOf(s.traj, STEP_TASK), color: 'neutral', id: 'k', lift: 0.1 }] },
      `Widok z góry. Pomarańczowe: zapis co ${sec(STEP_B)}; szare: ta sama sesja zapisana co ${sec(STEP_TASK)}.`);
    return { ...base, camera: { mode: 'ortho', position: [0, 40, 0], target: [0, 0, 0], viewHeight: 22, viewWidth: (22 * W) / H } };
  },
};
const SAMPLE_KEPT = keptPct(trajectoryFor(DEFAULT_SEED_X)).pct;
const z3: PredictTask = {
  kind: 'predykcja', id: '12.5-z3', title: `ile drogi zostanie przy zapisie co ${sec(STEP_TASK)}`,
  prompt: `Ta sama sesja zapisana co ${sec(STEP_B)} i co ${sec(STEP_TASK)} (scenę zobaczysz po odpowiedzi). **Ile procent drogi z zapisu co ${sec(STEP_B)} zostanie w zapisie co ${sec(STEP_TASK)}?** Ustaw suwak.`,
  input: { type: 'slider', min: 50, max: 100, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: [
    `Pomyśl, co zapis co ${sec(STEP_TASK)} robi z zakrętem, który zapis co ${sec(STEP_B)} jeszcze łapał.`,
    'Dwa razy mniej próbek nie znaczy dwa razy krótszej drogi: odcinki są dłuższe i dalej łączą kolejne położenia. Strata bierze się tylko ze ściętych zakrętów.',
    `Średnio w ${fmtInt(MANY)} sesjach: droga co ${sec(STEP_TASK)} / droga co ${sec(STEP_B)} = ${fmtFixed(ANCHOR[STEP_TASK].L, DIGITS.L)} / ${fmtFixed(A1.L, DIGITS.L)} ≈ ${fmtFixed(ANCHOR_R21.mean * 100, 1)}%, w 90% sesji od ${fmtFixed(ANCHOR_R21.p5 * 100, 1)}% do ${fmtFixed(ANCHOR_R21.p95 * 100, 1)}%.`,
  ],
  explanation: 'Strata zależy od tego, ile zakrętów mieści się między dwiema próbkami. Przy dwóch sekundach mieści się ich więcej niż przy jednej, ale proste przejścia przez strefy zostają prawie bez strat.',
  demo: z3Demo,
  reveal: (answer, state) => {
    const k = keptPct((state as Z3State).traj), g = Number(answer), verdict = keepVerdict(g, k.pct);
    const avg = `Średnio w ${fmtInt(MANY)} sesjach zostaje ${fmtFixed(ANCHOR_R21.mean * 100, 1)}%, w 90% sesji od ${fmtFixed(ANCHOR_R21.p5 * 100, 1)}% do ${fmtFixed(ANCHOR_R21.p95 * 100, 1)}%.`;
    const comment = g <= 60 ? `Połowa próbek nie daje połowy drogi: odcinki co ${sec(STEP_TASK)} wciąż łączą kolejne położenia, gubią tylko zakręty między nimi. ${avg}`
      : g >= 98 ? `Za dużo: zapis co ${sec(STEP_TASK)} ścina zakręty, które zapis co ${sec(STEP_B)} jeszcze łapał. ${avg}`
        : verdict === 'trafione' ? `Dobre wyczucie. ${avg}` : g < k.pct ? `Za mało: proste przejścia przez strefy zostają prawie bez strat. ${avg}` : `Za dużo: każdy zakręt krótszy od ${sec(STEP_TASK)} zostaje ścięty. ${avg}`;
    return { truthText: `${fmtFixed(k.pct, 1)}% w tej sesji (${fmtFixed(k.l2, DIGITS.L)} / ${fmtFixed(k.l1, DIGITS.L)} m)`, verdict, comment };
  },
  samples: { correct: Math.round(SAMPLE_KEPT), wrong: 50 },
};

// ───────────────────────────── z4: kolejność ─────────────────────────────

const z4: OrderTask = {
  kind: 'kolejnosc', id: '12.5-z4', title: 'Porównanie tras dwóch buildów',
  prompt: 'Ułóż kroki porównania tras dwóch buildów, które mogą mieć różny krok zapisu pozycji.',
  items: [
    { id: 'sprawdz', text: 'Sprawdź krok zapisu w obu okresach z danych: mediana odstępu między kolejnymi próbkami sesji.', why: 'Bez tego nie wiesz, czy porównujesz zachowanie, czy zapis; zmiana kroku bywa nieopisana w notatkach.' },
    { id: 'wybierz', text: 'Wybierz wspólny krok: rzadszy z dwóch (albo jeszcze rzadszy).', why: 'Gęstszy zapis da się przerzedzić, rzadszego nie da się uczciwie zagęścić.' },
    { id: 'przeprobkuj', text: 'Przepróbkuj każdą sesję do wspólnego kroku.', why: 'Dopiero wtedy odległości między próbkami znaczą to samo w obu okresach.' },
    { id: 'policz', text: 'Policz miary na sesję: drogę, prędkość, krętość, postój.', why: 'Miary liczone po przepróbkowaniu są porównywalne.' },
    { id: 'porownaj', text: 'Porównaj rozkłady miar sesji między buildami (jednostką jest sesja).', why: 'Próbki jednej sesji nie są niezależne (lekcja 12.1); niepewność liczysz po sesjach.' },
    { id: 'sprawdzian', text: 'Czas w strefach i przemieszczenie porównaj też na surowych danych jako sprawdzian.', why: 'Te miary nie zależą od kroku: jeśli i one się zmieniły, zmieniło się zachowanie albo coś innego w danych.' },
  ],
  hints: [
    'Zanim cokolwiek policzysz, musisz wiedzieć, jak dane zostały zapisane.',
    'Wspólny krok wybierasz przed przepróbkowaniem, a miary liczysz po nim. Typowa pomyłka: przepróbkowanie do gęstszego kroku.',
    'Kolejność: sprawdź krok → wybierz wspólny (rzadszy) → przepróbkuj → policz miary → porównaj rozkłady sesji → sprawdzian na miarach odpornych.',
  ],
  explanation: 'Najpierw dane o zapisie, potem wspólny rzadszy krok, przepróbkowanie, miary na sesję i porównanie rozkładów sesji. Miary odporne (czas w strefach, przemieszczenie) sprawdzają, czy różnica nie wzięła się z czegoś innego.',
  samples: { correct: ['sprawdz', 'wybierz', 'przeprobkuj', 'policz', 'porownaj', 'sprawdzian'], wrong: ['sprawdz', 'przeprobkuj', 'wybierz', 'policz', 'porownaj', 'sprawdzian'] },
};

// ───────────────────────────── z5: znajdź błąd ─────────────────────────────

const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '12.5-z5', title: 'Notatka po wdrożeniu buildu 1.6',
  prompt: 'Wskaż zdania z błędem.',
  context: `Notatka zespołu po wdrożeniu buildu 1.6. W buildzie 1.6 krok zapisu pozycji zmienił się z ${sec(STEP_A)} na ${sec(STEP_B)}.`,
  segments: [
    { id: 's1', text: `Średnia droga w sesji spadła o ${pctShown(A2.L, A1.L, DIGITS.L)}, więc gracze mniej eksplorują.`, isError: true, why: `Sama zmiana kroku zapisu z ${sec(STEP_A)} na ${sec(STEP_B)} daje taki spadek bez żadnej zmiany zachowania.` },
    { id: 's2', text: `Czas w Arenie praktycznie bez zmian: ${fmtFixed(A2.A, DIGITS.A)} s i ${fmtFixed(A1.A, DIGITS.A)} s na sesję.`, isError: false, why: 'Czas w strefie liczy się z chwil, więc od kroku zapisu prawie nie zależy.' },
    { id: 's3', text: `Zapis z buildu 1.6 zagęściliśmy interpolacją do ${sec(STEP_A)}, więc miary są już porównywalne.`, isError: true, why: 'Interpolacja dokłada punkty na odcinkach prostych i nie odzyskuje drogi. Potrzebny jest wspólny, rzadszy krok.' },
    { id: 's4', text: `Podobieństwo tras liczymy odległością Frécheta po przepróbkowaniu obu zapisów do ${sec(STEP_B)}.`, isError: false, why: 'Fréchet porównuje punkty tras, więc obie trasy muszą mieć ten sam krok: tu wspólny, rzadszy.' },
  ],
  correctReasoning: `Droga, prędkość, krętość i postój zależą od kroku zapisu, więc porównuje się je dopiero po przepróbkowaniu obu buildów do ${sec(STEP_B)}. Czas w strefach i przemieszczenie można porównać wprost.`,
  hints: [
    'Przy każdym zdaniu zapytaj: czy ta miara korzysta z odległości między kolejnymi próbkami?',
    'Jedno zdanie wyciąga wniosek o graczach z miary zależnej od zapisu; drugie naprawia zapis w złą stronę.',
    `Błędne: s1 (spadek drogi to efekt zmiany kroku) i s3 (zagęszczanie nie odzyskuje drogi; trzeba przerzedzić do ${sec(STEP_B)}).`,
  ],
  explanation: 'Wniosek o zachowaniu wolno wyciągać z miar zależnych od kroku dopiero po przepróbkowaniu do wspólnego, rzadszego kroku. Czas w strefach i Fréchet po wspólnym kroku są w porządku.',
  samples: { correct: ['s1', 's3'], wrong: ['s1', 's2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];

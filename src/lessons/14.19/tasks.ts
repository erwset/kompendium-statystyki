/**
 * Zadania 14.19: (1) ile procent efektu zostaje po 28 dniach, (2) co wolno napisać po 7 dniach testu, (3) długość testu a przedział
 * efektu trwałego (piaskownica segmentu), (4) znajdź błąd w raporcie. Liczby zadań 1–2 są stałe (dane z treści), zadanie 3 liczy świat jak kroki.
 */
import { fmtCount, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, ChoiceTask, Demo, FindErrorTask, ManipulationTask, NumericTask, Task } from '../../engine/types';
import { fitNoveltyCurve } from '../../stats/experiments';
import { type Analysis, type Fit, type Settings, HALF_GRID, SEGMENT, TEST_DAYS, analyze, fitCurve } from './model';
import { CAM, SMALL, axisActors, daysOf, intervalText, m2, plotScene, widthShown, xOf, yOf } from './scene';

// ───────────── zadanie 1: efekt = 2 + 6 × 0,5 do potęgi (dzień / 2) ─────────────
export const Z1 = { sustained: 2, novelty: 6, half: 2, days: [0, 4, 28] as const };
const e1 = (d: number): number => Z1.sustained + Z1.novelty * Math.pow(0.5, d / Z1.half);
const left1 = (): number => (100 * e1(28)) / e1(0);
const C1 = { ...SMALL, xMax: 10, xStep: 2, yMin: 0, yMax: 9, yStep: 1 };
const z1: NumericTask = {
  kind: 'liczbowe', id: '14.19-z1', title: 'Ile zostaje po 28 dniach', unit: '%',
  prompt: `Efekt nowej mapy w dniu ekspozycji wynosi ${fmtNum(Z1.sustained)} + ${fmtNum(Z1.novelty)} × 0,5 do potęgi (dzień / ${fmtNum(Z1.half)}) minuty dziennie. Policz dla siebie efekt w dniu 0, w dniu 4 i w dniu 28. **Ile procent efektu z dnia 0 zostaje w dniu 28?**`,
  answer: Math.round(left1()), tolerance: 1, answerText: `${fmtInt(left1())}%`,
  mistakes: [
    { value: 0, tolerance: 0.5, message: 'Dodatek nowości prawie znika, ale efekt nie: zostaje jeszcze część stała, która od nowości nie zależy.' },
    { value: 50, tolerance: 1, message: 'Połowa zostaje po jednym półokresie, a do dnia 28 minęło ich znacznie więcej. Połowa dotyczy też tylko dodatku nowości, nie całego efektu.' },
    { value: (100 * Z1.novelty) / e1(0), tolerance: 1, message: 'To udział nowości w efekcie z dnia 0. Pytanie dotyczy tego, ile efektu zostaje w dniu 28.' },
  ],
  hints: [
    'W dniu 0 potęga ma wartość 1, więc cały dodatek nowości jest jeszcze na miejscu.',
    `Półokres wynosi ${fmtCount(Z1.half, 'dzień', 'dni', 'dni')}: dzień 4 to ${fmtInt(4 / Z1.half)} półokresy, czyli dodatek spada o połowę ${fmtInt(4 / Z1.half)} razy. Dzień 28 to ${fmtInt(28 / Z1.half)} półokresów.`,
    `dzień 0: ${fmtNum(Z1.sustained)} + ${fmtNum(Z1.novelty)} × 1 = ${fmtNum(e1(0))}; dzień 4: ${fmtNum(Z1.sustained)} + ${fmtNum(Z1.novelty)} × 0,25 = ${fmtNum(e1(4))}; dzień 28: ${fmtNum(Z1.sustained)} + ${fmtNum(Z1.novelty)} × 0,00006 = ${fmtNum(e1(28), 4)}, czyli ${fmtNum(e1(28), 1)}. Udział: ${fmtNum(e1(28), 1)} / ${fmtNum(e1(0))} = ${fmtInt(left1())}%.`,
  ],
  solution: [
    `efekt w dniu 0 = ${fmtNum(Z1.sustained)} + ${fmtNum(Z1.novelty)} × 1 = ${fmtNum(e1(0))} min`,
    `efekt w dniu 4: ${fmtInt(4 / Z1.half)} półokresy, ułamek nowości 0,5 × 0,5 = 0,25, efekt = ${fmtNum(Z1.sustained)} + ${fmtNum(Z1.novelty)} × 0,25 = ${fmtNum(e1(4))} min`,
    `efekt w dniu 28: ${fmtInt(28 / Z1.half)} półokresów, ułamek nowości 0,5 do potęgi ${fmtInt(28 / Z1.half)} = 0,00006, efekt = ${fmtNum(Z1.sustained)} + ${fmtNum(Z1.novelty)} × 0,00006 = ${fmtNum(e1(28), 4)} min`,
    `udział = efekt w dniu 28 / efekt w dniu 0 = ${fmtNum(e1(28), 1)} / ${fmtNum(e1(0))} = ${fmtInt(left1())}%`,
  ],
  explanation: `Po ${fmtInt(28 / Z1.half)} półokresach z dodatku nowości zostaje prawie zero, a zostaje część stała: ${fmtNum(Z1.sustained)} z ${fmtNum(e1(0))} minut, czyli ${fmtInt(left1())}%.`,
  demo: {
    params: [], init: () => ({}),
    view: () => ({
      camera: CAM,
      actors: [...axisActors(C1, 'dzień ekspozycji', 'efekt [min]'), {
        kind: 'lines', id: 'efekt', series: [{ key: 'e', points: Array.from({ length: 9 }, (_, d) => [xOf(C1, d), yOf(C1, e1(d)), 0.1] as [number, number, number]), color: 'blue', width: 3 }],
      } as ActorSpec],
      caption: 'Pierwsze dni krzywej z zadania: dodatek nowości słabnie, a część stała zostaje.',
    }),
  } as Demo<Record<string, never>>,
  samples: { correct: fmtInt(left1()), wrong: '50' },
};

// ───────────── zadanie 2: co wolno napisać po 7 dniach ─────────────
export const Z2 = [5.1, 4.6, 3.9, 3.6, 3.2, 2.9, 2.6] as const;
const z2mean = Z2.reduce((a, b) => a + b, 0) / Z2.length;
const z2fit = fitNoveltyCurve(Z2.map((_, d) => d), Z2, undefined, HALF_GRID);
const z2: ChoiceTask = {
  kind: 'wybor', id: '14.19-z2', title: 'Co wolno napisać po tygodniu',
  prompt: `Test trwał ${fmtCount(Z2.length, 'dzień', 'dni', 'dni')}. Efekt w dniach ekspozycji 0–${Z2.length - 1}: ${Z2.map((v) => fmtNum(v, 1)).join('; ')} min. **Co wolno napisać w raporcie?**`,
  options: [
    { id: 'a', text: `„Efekt +${fmtNum(z2mean, 1)} minuty dziennie.”`, correct: false, why: `Kusi, bo to średnia z całego testu i brzmi pewnie. Ale w tych dniach efekt cały czas spada (z ${fmtNum(Z2[0], 1)} do ${fmtNum(Z2[Z2.length - 1], 1)}), więc średnia opisuje okres nowości, a nie to, co zostanie.` },
    { id: 'b', text: '„Efekt słabnie. Z tak krótkiego testu efekt trwały da się tylko z grubsza oszacować (rząd jednej minuty, przedział bardzo szeroki). Potwierdzimy go grupą wstrzymaną.”', correct: true,
      why: `Tak. Krzywa dopasowana do tych dni daje efekt trwały ${fmtNum(z2fit.longRun, 1)} min i półokres ${daysOf(z2fit.halfLife)}, ale siedem punktów nie rozstrzyga, czy krzywa jest już płaska. To ostrożne oszacowanie z jawnym założeniem i planem pomiaru.` },
    { id: 'c', text: '„Efekt zniknie w ciągu dwóch tygodni.”', correct: false, why: 'Kusi, bo spadek jest szybki i wygląda jak droga do zera. Ale przedłużenie spadku do zera to też założenie, równie nieprzetestowane jak „zostanie tyle samo”. Krzywa nowości zwykle zmierza do poziomu trwałego, który może być dodatni.' },
    { id: 'd', text: '„Efekt rośnie.”', correct: false, why: 'Kusi, bo wszystkie wartości są dodatnie. Ale dodatnie nie znaczy rosnące: w kolejnych dniach efekt jest coraz mniejszy.' },
  ],
  hints: ['Zwróć uwagę na kierunek zmian w kolejnych dniach, a nie tylko na ich średnią.',
    'Sprawdź, które zdania opisują dane, a które przedłużają je poza zakres testu bez pomiaru.',
    `Średnia z danych to ${fmtNum(z2mean, 1)}, ale każdy kolejny dzień jest niższy od poprzedniego. Poprawne zdanie mówi o spadku, nazywa efekt trwały oszacowaniem z szerokim przedziałem i zapowiada pomiar grupą wstrzymaną.`],
  explanation: 'Raport ma opisywać to, co zmierzono, i uczciwie nazywać to, co założono.',
  samples: { correct: ['b'], wrong: ['a'] },
};

// ───────────── zadanie 3: długość testu a przedział efektu trwałego ─────────────
export const WIDTH_LIMIT = 1;
interface LenState { s: Settings; a: Analysis; fit: Fit }
const lenDemo: Demo<LenState> = {
  params: [{ id: 'length', label: 'Długość testu', help: 'Ile dni kalendarza trwa test; krzywą dopasowujemy do wszystkich dni ekspozycji, które w nim są.', kind: 'slider', default: 14, min: 7, max: 60, step: 1, format: (v) => fmtCount(v, 'dzień', 'dni', 'dni') }],
  init: (env) => {
    const s: Settings = { ...SEGMENT, length: Number(env.params.length) }, a = analyze(env, s);
    return { s, a, fit: fitCurve(env, s, a, s.length) };
  },
  view: (d) => {
    const c = { ...SMALL, xMax: Math.max(14, d.s.length), xStep: 7 }, f = d.fit, ok = Number.isFinite(f.lower) && Number.isFinite(f.upper);
    const x = xOf(c, c.xMax);
    return plotScene({
      chart: c, xTitle: 'dzień od pierwszego kontaktu ze zmianą', analysis: d.a, expo: { to: d.s.length - 1 }, fit: f,
      extra: ok ? [
        { kind: 'lines', id: 'przedzial', series: [{ key: 'p', points: [[x, yOf(c, f.lower), 0.3], [x, yOf(c, f.upper), 0.3]], color: 'orange', width: 6 }] },
        { kind: 'labels', id: 'podpis-przedzialu', items: [{ key: 'p', pos: [x - 0.2, yOf(c, f.upper) + 0.9, 0.3], text: `przedział: ${m2(f.lower)} do ${m2(f.upper)}`, style: 'value', color: 'orange', anchor: 'right' }] },
      ] : [],
      caption: 'Pomarańczowy odcinek na prawym brzegu: przedział 95% efektu trwałego z krzywej.',
    });
  },
  readouts: (d) => [{ label: 'szerokość przedziału efektu trwałego', text: Number.isFinite(d.fit.lower) ? `${m2(widthShown(d.fit.lower, d.fit.upper))} min (${intervalText(d.fit.lower, d.fit.upper)})` : 'brak: za mało dni z danymi', strong: true }],
};
const z3: ManipulationTask = {
  kind: 'manipulacja', id: '14.19-z3', title: 'Długość testu i niepewność efektu trwałego',
  prompt: `Ustaw długość testu tak, żeby przedział 95% efektu trwałego z krzywej miał szerokość poniżej ${fmtInt(WIDTH_LIMIT)} minuty.`,
  demo: lenDemo,
  check: (state) => {
    const d = state as LenState, f = d.fit;
    if (!(Number.isFinite(f.lower) && Number.isFinite(f.upper))) return { ok: false, status: `Przy teście trwającym ${fmtCount(d.s.length, 'dzień', 'dni', 'dni')} krzywa nie ma jeszcze przedziału: za mało dni z danymi.` };
    const w = widthShown(f.lower, f.upper);
    return { ok: w < WIDTH_LIMIT, status: `Test trwa ${fmtCount(d.s.length, 'dzień', 'dni', 'dni')}: przedział efektu trwałego (${intervalText(f.lower, f.upper)}) ma szerokość ${m2(w)} min.` };
  },
  hints: ['Przedział efektu trwałego zależy od tego, ile dni ekspozycji i ilu graczy z późnych dni jest w danych.',
    'Dłuższy test dokłada kolejne dni ekspozycji. Szerokość zwykle maleje, ale nierówno, bo wynik zależy też od losowania.',
    'Spróbuj około czterech tygodni: przy ziarnie domyślnym od mniej więcej 25 dni przedział jest węższy niż minuta.'],
  explanation: `Krótki test kosztuje niepewność co do tego, co zostaje: dane z kilku dni nie rozstrzygają, czy krzywa już się spłaszczyła, więc przedział jest szeroki. Dopiero kilka tygodni ekspozycji zawęża go poniżej minuty. W kroku 4 dni ekspozycji 0–13 pochodziły z testu trwającego ${fmtInt(TEST_DAYS)} dni; gdy cały test trwa 14 dni, późne dni ekspozycji mają mało graczy i przedział jest kilka razy szerszy.`,
  samples: { correct: { length: 40 }, wrong: { length: 7 } },
};

// ───────────── zadanie 4: znajdź błąd ─────────────
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.19-z4', title: 'Raport o nowej mapie',
  prompt: 'Zespół opisuje wyniki testu nowej mapy Areny. **Które zdania zawierają błąd?** Zaznacz wszystkie.',
  context: 'Raport powstał po teście i późniejszym pomiarze grupą wstrzymaną.',
  segments: [
    { id: 's1', text: 'Efekty liczyliśmy po dniu od pierwszego kontaktu gracza z nową mapą.', isError: false, why: 'To dobra oś: pokazuje, jak efekt zmienia się u jednego gracza, a nie jak mieszają się gracze w kalendarzu.' },
    { id: 's2', text: 'Na wykresie po kalendarzu efekt po 4 tygodniach wynosi 2,2, więc to jest efekt długoterminowy.', isError: true, why: 'Dzień kalendarza miesza dni ekspozycji: w każdym dniu dochodzą nowi gracze z największym efektem. Taki wykres zawyża późny efekt (przykład: 2,19 zamiast 1,52).' },
    { id: 's3', text: 'Efekt trwały 1,5 min (0,9–2,1) z krzywej został potwierdzony różnicą 1,4 min (0,6–2,2) w grupie wstrzymanej po 60 dniach.', isError: false, why: 'Dwie metody z różnymi założeniami dają zgodne wyniki, a przedziały się nakładają. To pomiar potwierdzający model.' },
    { id: 's4', text: 'Gracze, którzy byli aktywni w 28. dniu ekspozycji, mają efekt 1,5 min, więc to efekt dla wszystkich.', isError: true, why: 'Do 28. dnia dotrwali gracze bardziej zaangażowani, więc to nie jest ta sama grupa co na początku. Jeśli wariant B zmienia też aktywność, porównanie samych aktywnych jest obciążone (lekcja 5.12).' },
  ],
  correctReasoning: 'Efekt liczymy po dniu ekspozycji, nie po kalendarzu. Efekt trwały szacujemy z krzywej z przedziałem i potwierdzamy grupą wstrzymaną. Wniosek o wszystkich graczach opieramy na wszystkich losowo przydzielonych, a nie tylko na tych, którzy dotrwali do późnego dnia.',
  hints: ['Dwa zdania wyciągają wniosek szerszy, niż pozwalają dane, na których się opierają.',
    'Zastanów się nad zdaniem o wykresie po kalendarzu: czy ta oś pokazuje, co dzieje się z efektem u jednego gracza?',
    'Błąd 1: zdanie o kalendarzu (kalendarz miesza dni ekspozycji i zawyża późny efekt). Błąd 2: zdanie o graczach aktywnych w 28. dniu (to wybrana, bardziej zaangażowana grupa).'],
  explanation: 'Oś ekspozycji i grupa wstrzymana są poprawne. Błędne są dwa zdania: efekt z wykresu po kalendarzu oraz uogólnienie z graczy, którzy dotrwali do późnego dnia.',
  samples: { correct: ['s2', 's4'], wrong: ['s1', 's3'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];

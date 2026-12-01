import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { AA_OFFLINE, DEFAULT_SEED_X, SHOWN, TASK3_CFG, TASK3_RUNS, fastIts, rFactor, rnd, task3Count, task3Verdict, task3World, type FastFit, type World } from './model';
import { F_TASK, LOOK0, chartScene, domainOf } from './scene';

const f2 = (x: number): string => fmtFixed(x, 2), f3 = (x: number): string => fmtFixed(x, 3);
const par2 = (x: number): string => (x < 0 ? `(${f2(x)})` : f2(x));

// ── zadanie 1: dolna granica po poprawce (Taras) ──
export const T1 = { lvl: -1.2, se: 0.215, r: 0.32, tm: 2.01 };
const T1_FACT = rnd(rFactor(T1.r), 3), T1_SEA = rnd(T1.se * T1_FACT, 3);
export const T1_ANSWER = T1.lvl - T1.tm * T1.se * rFactor(T1.r);
const z1: NumericTask = {
  kind: 'liczbowe', id: '11.7-z1', title: 'Granica przedziału po poprawce', unit: 'ms',
  prompt: `Przerwany szereg dla Tarasu: skok ${f2(T1.lvl)} ms, błąd zwykły ${f3(T1.se)}, autokorelacja reszt ${f2(T1.r)}, mnożnik ${f2(T1.tm)}. **Podaj dolną (bardziej ujemną) granicę przedziału 95% po poprawce na autokorelację.**`,
  answer: T1_ANSWER, tolerance: 0.02, answerText: `${f2(T1_ANSWER)} ms`,
  mistakes: [
    { value: T1.lvl - T1.tm * T1.se, tolerance: 0.02, message: 'To granica bez poprawki: zwykły błąd zakłada niezależne dni.' },
    { value: T1.lvl - T1.se * rFactor(T1.r), tolerance: 0.02, message: 'Od skoku odjęty sam błąd — brakuje mnożnika.' },
    { value: T1.lvl - T1.tm * T1.se * (1 + T1.r) / (1 - T1.r), tolerance: 0.02, message: `Poprawka bez pierwiastka: ${f2(1 + T1.r)} / ${f2(1 - T1.r)} mnoży wariancję, a błąd rośnie o pierwiastek z tej liczby.` },
  ],
  hints: [
    'Najpierw popraw błąd, dopiero potem licz granicę.',
    `√((1 + ${f2(T1.r)}) / (1 − ${f2(T1.r)})) = √(${f2(1 + T1.r)} / ${f2(1 - T1.r)}), czyli ${f3(T1_FACT)}; poprawiony błąd: ${f3(T1.se)} × ${f3(T1_FACT)} = ${f3(T1_SEA)}.`,
    `dolna granica = skok − mnożnik × błąd poprawiony = ${f2(T1.lvl)} − ${f2(T1.tm)} × ${f3(T1_SEA)} = ${f2(rnd(T1.lvl - T1.tm * T1_SEA, 2))} ms`,
  ],
  solution: [
    `błąd poprawiony = błąd zwykły × √((1 + r) / (1 − r)) = ${f3(T1.se)} × ${f3(T1_FACT)} = ${f3(T1_SEA)}`,
    `dolna granica = ${f2(T1.lvl)} − ${f2(T1.tm)} × ${f3(T1_SEA)} = ${f2(rnd(T1.lvl - T1.tm * T1_SEA, 2))} ms`,
  ],
  explanation: 'Sąsiednie dni są podobne, więc zwykły błąd jest za mały. Poprawka mnoży go przez pierwiastek, a dopiero potem liczymy granicę.',
  samples: { correct: f2(T1_ANSWER), wrong: f2(T1.lvl - T1.tm * T1.se) },
};

// ── zadanie 2: p z testu fałszywej daty (Galeria) ──
export const T2 = { jump: -0.45, dates: 26, extreme: 9 };
const T2_P = (1 + T2.extreme) / (1 + T2.dates);
const z2: NumericTask = {
  kind: 'liczbowe', id: '11.7-z2', title: 'p z fałszywych dat',
  prompt: `W Galerii skok po zmianie oświetlenia wyniósł ${f2(T2.jump)} ms. Ten sam model na ${fmtInt(T2.dates)} fałszywych datach z okresu przed dał ${fmtInt(T2.extreme)} skoków o wartości bezwzględnej co najmniej ${f2(Math.abs(T2.jump))}. **Ile wynosi p z testu fałszywej daty?**`,
  answer: T2_P, tolerance: 0.005, answerText: f3(T2_P),
  mistakes: [
    { value: T2.extreme / T2.dates, tolerance: 0.003, message: 'Brakuje prawdziwej daty: do licznika i mianownika dodaje się po jeden.' },
    { value: (T2.dates - T2.extreme) / (1 + T2.dates), tolerance: 0.005, message: 'To 1 − p: odsetek dat z mniejszym skokiem. p liczy daty z co najmniej takim skokiem, plus prawdziwą datę.' },
    { value: (T2.dates - T2.extreme + 1) / (1 + T2.dates), tolerance: 0.005, message: 'Do licznika poszły daty z mniejszym skokiem (plus jeden). Liczymy daty z co najmniej takim skokiem.' },
  ],
  hints: [
    'p mówi, jak często daty, w których nic nie wdrożono, dają co najmniej taki skok; prawdziwą datę też się liczy.',
    'W liczniku: 1 + liczba fałszywych skoków co najmniej tak dużych; w mianowniku: 1 + liczba fałszywych dat.',
    `(1 + ${T2.extreme}) / (1 + ${T2.dates}) = ${1 + T2.extreme} / ${1 + T2.dates} = ${f3(T2_P)}`,
  ],
  solution: [`p = (1 + liczba fałszywych co najmniej tak dużych) / (1 + liczba fałszywych dat) = ${1 + T2.extreme} / ${1 + T2.dates} = ${f3(T2_P)}`],
  explanation: 'Mniej więcej co trzecia fałszywa data daje taki skok, więc wynik nie odróżnia się od zwykłych wahań.',
  samples: { correct: f3(T2_P), wrong: f3(T2.extreme / T2.dates) },
};

// ── zadanie 3: ile fałszywych alarmów przy pamięci 0,8 ──
interface T3State { world: World; fit: FastFit }
const t3Demo: Demo<T3State> = {
  params: [],
  init: (env) => { const world = task3World(env); return { world, fit: fastIts(world.y, world.deploy, { season: true, slope: true }) }; },
  view: (s) => {
    const { world: w, fit: f } = s;
    const domain = domainOf(w.y, Array.from(f.cf, (v, t) => v + f.bandHalf[t]).slice(w.deploy), Array.from(f.cf, (v, t) => v - f.bandHalf[t]).slice(w.deploy));
    const m = (a: number, b: number): number => w.y.slice(a, b).reduce((x, y) => x + y, 0) / (b - a);
    return chartScene(F_TASK, { y: w.y, deploy: w.deploy, domain, fitted: f.fitted, cf: f.cf, bandHalf: f.bandHalf, resid: f.resid, r: f.r, noChange: null, jumps: [], actual: f.level, pre: m(0, w.deploy), post: m(w.deploy, w.y.length) },
      { ...LOOK0, preOp: 1, postOp: 1, extReveal: 1, bandOp: 1, rungOp: 1 }, { caption: `Jeden z ${fmtInt(TASK3_RUNS)} szeregów: prawdziwego skoku nie ma, pamięć szumu ${fmtNum(TASK3_CFG.phi, 1)}.` });
  },
};
const T3_SAMPLE = task3Count(makeEnv(DEFAULT_SEED_X, {}));
const pct100 = (x: number): string => fmtInt(Math.round(x * 100));
const z3: PredictTask = {
  kind: 'predykcja', id: '11.7-z3', title: 'Fałszywe alarmy przy silnej pamięci',
  prompt: `Ustawienia jak w piaskownicy: prawdziwy skok 0, pamięć szumu ${fmtNum(TASK3_CFG.phi, 1)}, rytm w modelu, poprawka „brak”. Na scenie jeden taki szereg. Generujemy ${fmtInt(TASK3_RUNS)} takich szeregów. **W ilu na ${fmtInt(TASK3_RUNS)} zwykły przedział 95% dla skoku nie obejmie zera?**`,
  input: { type: 'number', min: 0, max: 100, step: 1, format: (v) => `${fmtInt(v)} na 100` },
  hints: [
    'Przedział 95% obiecuje 5 fałszywych alarmów na 100 tylko wtedy, gdy dni są niezależne.',
    `Przy pamięci ${fmtNum(AA_OFFLINE.phi, 1)} zwykły błąd dawał ok. ${fmtCount(Math.round(AA_OFFLINE.brak * 100), 'alarm', 'alarmy', 'alarmów')} na 100; pamięć ${fmtNum(TASK3_CFG.phi, 1)} jest silniejsza.`,
    `Silniejsza pamięć to jeszcze mniej informacji i jeszcze bardziej zaniżony błąd: w symulacji offline (${fmtInt(AA_OFFLINE.runs)} szeregów) wychodzi ok. ${pct100(AA_OFFLINE.brakPhi08)} na 100.`,
  ],
  explanation: `Im silniejsza pamięć dni, tym bardziej zwykły błąd zaniża niepewność: przy pamięci ${fmtNum(AA_OFFLINE.phi, 1)} ok. ${pct100(AA_OFFLINE.brak)} na 100, przy ${fmtNum(TASK3_CFG.phi, 1)} ok. ${pct100(AA_OFFLINE.brakPhi08)} na 100 fałszywych alarmów.`,
  demo: t3Demo,
  reveal: (answer, _state, env) => {
    const g = Number(answer), count = task3Count(env), verdict = task3Verdict(g);
    const comment = verdict === 'trafione'
      ? 'Tak. Zwykły błąd traktuje każdy dzień jak nową informację, a przy silnej pamięci dni prawie się powtarzają.'
      : g <= 10
        ? 'Tyle obiecuje przedział 95%, ale tylko dla niezależnych dni. Przy silnej pamięci zwykły błąd jest dużo za mały.'
        : `Kierunek dobry, skala inna: offline wychodzi ok. ${pct100(AA_OFFLINE.brakPhi08)} na 100.`;
    return { truthText: `${fmtInt(count)} na ${fmtInt(TASK3_RUNS)} w tym losowaniu (offline: ok. ${pct100(AA_OFFLINE.brakPhi08)} na 100)`, verdict, comment };
  },
  samples: { correct: T3_SAMPLE, wrong: 5 },
};

// ── zadanie 4: co zmieniła poprawka ──
const { LO, HI, LOA, HIA, LVL } = SHOWN;
const z4: ChoiceTask = {
  kind: 'wybor', id: '11.7-z4', title: 'Co zmieniła poprawka',
  prompt: `Zwykły przedział skoku: od ${f2(LO)} do ${f2(HI)} ms. Po poprawce na autokorelację: od ${f2(LOA)} do ${f2(HIA)} ms. **Co się zmieniło?**`,
  options: [
    { id: 'niepewnosc', text: 'Niepewność: dni z pamięcią niosą mniej informacji, więc przedział jest szerszy; sam skok się nie zmienił.', correct: true, why: `Tak. Środek obu przedziałów to ten sam skok ${f2(LVL)} ms; poprawka zmienia tylko błąd.` },
    { id: 'przesunela', text: 'Poprawka przesunęła efekt.', correct: false, why: 'Kusi, bo obie granice się ruszyły. Ale odsunęły się od środka w przeciwne strony o tyle samo, a środek stoi w miejscu.' },
    { id: 'trend', text: 'Poprawka usunęła trend.', correct: false, why: 'Kusi, bo „poprawka” brzmi jak czyszczenie danych. Ale trend jest w modelu od początku, a poprawka dotyczy tylko błędu.' },
    { id: 'istotny', text: 'Wynik przestał być istotny.', correct: false, why: `Kusi, bo przedział urósł. Ale ${HIA < 0 ? 'dalej leży cały poniżej zera' : 'trzeba sprawdzić, czy obejmuje zero'}, więc skok pozostaje wyraźny.` },
  ],
  hints: ['Porównaj środki obu przedziałów.', 'Środek przedziału leży w połowie drogi między granicami.', `Środek zwykłego: (${f2(LO)} + ${par2(HI)}) / 2 = ${f2(rnd((LO + HI) / 2, 2))}; środek po poprawce: (${f2(LOA)} + ${par2(HIA)}) / 2 = ${f2(rnd((LOA + HIA) / 2, 2))}. Zmieniła się tylko szerokość.`],
  explanation: 'Poprawka na autokorelację nie rusza oszacowania, tylko jego błąd: przedział jest szerszy wokół tego samego skoku.',
  samples: { correct: ['niepewnosc'], wrong: ['przesunela'] },
};

// ── zadanie 5: znajdź błąd ──
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '11.7-z5', title: 'Raport z Tunelu',
  prompt: 'Zaznacz zdania z błędem.',
  context: 'Przerwany szereg, czas klatki w Tunelu, build 1.7 w dniu 28 z 42.',
  segments: [
    { id: 's1', text: 'Dopasowałem linię z poprawkami dni tygodnia.', isError: false, why: 'Dobrze: rytm tygodnia trzeba mieć w modelu, inaczej udaje zmianę nachylenia.' },
    { id: 's2', text: 'Skok −0,9 ms, przedział [−1,2; −0,6] ze zwykłych błędów regresji.', isError: true, why: 'Reszty dzienne mają zwykle pamięć. Trzeba sprawdzić autokorelację reszt i poszerzyć przedział poprawką.' },
    { id: 's3', text: 'Na 15 fałszywych datach żaden skok nie przekroczył 0,5 ms.', isError: false, why: 'Dobrze: test fałszywej daty to właściwy sprawdzian metody na okresie „przed”.' },
    { id: 's4', text: 'Skoro linia jest dobrze dopasowana, efekt po 6 miesiącach też wyniesie −0,9 ms.', isError: true, why: 'Przedłużanie linii daleko poza dane: im dalej, tym więcej wyniku pochodzi z założenia, że trend trwałby dalej.' },
  ],
  correctReasoning: 'Linia z rytmem i test fałszywej daty są w porządku. Przedział trzeba policzyć z poprawką na autokorelację (sprawdzić r reszt), a o efekcie wolno mówić tylko w horyzoncie, w którym przedłużona linia jest wiarygodna.',
  hints: ['Czy dni w szeregu są od siebie niezależne?', 'Jak daleko od danych sięga przedłużona linia w ostatnim zdaniu?', 'Błędy są dwa: zwykłe błędy regresji bez poprawki na autokorelację i przedłużenie linii o pół roku.'],
  explanation: 'Zdania 2 i 4: przedział bez poprawki jest za wąski, a efekt „po 6 miesiącach” to założenie o trendzie, nie pomiar.',
  samples: { correct: ['s2', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];

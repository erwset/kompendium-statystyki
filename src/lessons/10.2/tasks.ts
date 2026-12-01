// Lekcja 10.2 — zadania.
import { fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { ActorSpec, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { acf, acfBands } from '../../stats/timeseries';
import { BLOCK_ACF1, BLOCK_COUNT, HALF_LIFE, TRUTH_NEFF, LEVEL, N_MIN, PHI, THIN_TASK, THIN_TASK_COUNT, THIN_TASK_NEFF, THIN_TASK_R, Z1, Z2, drawDay, r2, shortcut, thinVerdict, thinned } from './model';
import { CAM_TASK, type Box, correlogramActors, fmtR, seriesActors } from './scene';

const n1 = (v: number): string => fmtNum(v, 1);
const OK37 = Math.round(TRUTH_NEFF);

// ───────────── 1: skrót ─────────────
const Z1_ANSWER = shortcut(Z1.n, Z1.r);
const z1: NumericTask = {
  kind: 'liczbowe', id: '10.2-z1', title: 'Ile naprawdę obserwacji w Tunelu',
  prompt: `Czas klatki w Tunelu mierzono co minutę przez dobę: ${fmtInt(Z1.n)} pomiarów. Autokorelacja sąsiednich minut wynosi ${fmtNum(Z1.r)}, a pamięć gaśnie jak potęgi tej liczby. **Ile to niezależnych obserwacji?** Podaj z jednym miejscem po przecinku.`,
  answer: Z1_ANSWER, tolerance: 1, answerText: n1(Z1_ANSWER),
  mistakes: [
    { value: Z1.n * (1 - Z1.r), message: `Brakuje dzielenia przez 1 + ${fmtNum(Z1.r)} — zgubiony mianownik skrótu.` },
    { value: Z1.n * Z1.r, message: `Autokorelacja to odsetek pamięci, a nie informacji — nie mnóż przez nią liczby pomiarów.` },
    { value: Z1_ANSWER * 10, tolerance: 10, message: 'Pomyłka o rząd wielkości: sprawdź, ile wynosi iloraz (1 − autokorelacja) / (1 + autokorelacja).' },
  ],
  hints: [
    'Użyj skrótu z kroku 4: dla pamięci gasnącej jak potęgi wystarczy autokorelacja sąsiednich minut.',
    `(1 − ${fmtNum(Z1.r)}) / (1 + ${fmtNum(Z1.r)}) = ${fmtNum(1 - Z1.r)} / ${fmtNum(1 + Z1.r)} = ${fmtNum((1 - Z1.r) / (1 + Z1.r), 4)}`,
    `${fmtInt(Z1.n)} × ${fmtNum(1 - Z1.r)} / ${fmtNum(1 + Z1.r)} = ${n1(Z1_ANSWER)}`,
  ],
  solution: [
    'efektywna liczebność = liczba pomiarów × (1 − autokorelacja) / (1 + autokorelacja)',
    `= ${fmtInt(Z1.n)} × ${fmtNum(1 - Z1.r)} / ${fmtNum(1 + Z1.r)} = ${n1(Z1_ANSWER)}`,
  ],
  explanation: `${fmtInt(Z1.n)} minut przy autokorelacji ${fmtNum(Z1.r)} waży tyle co ok. ${fmtInt(Math.round(Z1_ANSWER))} niezależnych pomiarów. Pamięć jest słabsza niż w Arenie (${fmtNum(PHI)}), więc informacji jest ${krotnie(Z1_ANSWER / TRUTH_NEFF)} więcej niż tam (ok. ${fmtInt(OK37)}).`,
  samples: { correct: n1(Z1_ANSWER), wrong: fmtInt(Z1.n * (1 - Z1.r)) },
};

// ───────────── 2: pełna suma ─────────────
const Z2_POS = (() => { const out: number[] = []; for (const r of Z2.r) { if (r <= 0) break; out.push(r); } return out; })();
const Z2_SUM = Z2_POS.reduce((a, b) => a + b, 0);
const Z2_DEFF = 1 + 2 * Z2_SUM;
const Z2_ANSWER = Z2.n / Z2_DEFF;
const Z2_ALL = 1 + 2 * Z2.r.reduce((a, b) => a + b, 0);
const z2: NumericTask = {
  kind: 'liczbowe', id: '10.2-z2', title: 'Efektywna liczebność z korelogramu',
  prompt: `Godzinowy czas ładowania Tarasu, ${fmtInt(Z2.n)} godzin. Korelogram: ${Z2.r.map((r) => fmtNum(r)).join('; ')}, a dalej słupki w pasie szumu. **Ile wynosi efektywna liczebność?** Podaj z jednym miejscem po przecinku.`,
  answer: Z2_ANSWER, tolerance: 2, answerText: n1(Z2_ANSWER),
  mistakes: [
    { value: Z2.n / Z2_ALL, message: `Doliczona ujemna autokorelacja ${fmtNum(Z2.r[3])}. Suma kończy się przed pierwszą niedodatnią.` },
    { value: Z2.n / (1 + Z2_SUM), message: 'W efekcie schematu suma autokorelacji jest pomnożona przez 2 (opóźnienia w obie strony).' },
    { value: shortcut(Z2.n, Z2.r[0]), message: `To skrót z samej autokorelacji przy opóźnieniu 1. Tu pamięć nie gaśnie jak potęgi ${fmtNum(Z2.r[0])}: ${fmtNum(Z2.r[0])} do kwadratu to ${fmtNum(Z2.r[0] ** 2)}, a nie ${fmtNum(Z2.r[1])}. Użyj pełnej sumy.` },
  ],
  hints: [
    'Sumuj autokorelacje od opóźnienia 1 do pierwszej niedodatniej (jej już nie doliczaj).',
    `Suma: ${Z2_POS.map((r) => fmtNum(r)).join(' + ')} = ${fmtNum(Z2_SUM)}; efekt schematu = 1 + 2 × ${fmtNum(Z2_SUM)} = ${fmtNum(Z2_DEFF)}.`,
    `${fmtInt(Z2.n)} / ${fmtNum(Z2_DEFF)} = ${n1(Z2_ANSWER)}`,
  ],
  solution: [
    `efekt schematu = 1 + 2 × (${Z2_POS.map((r) => fmtNum(r)).join(' + ')}) = 1 + 2 × ${fmtNum(Z2_SUM)} = ${fmtNum(Z2_DEFF)}`,
    `efektywna liczebność = liczba godzin / efekt schematu = ${fmtInt(Z2.n)} / ${fmtNum(Z2_DEFF)} = ${n1(Z2_ANSWER)}`,
  ],
  explanation: `Pamięć jest krótka (kilka godzin), więc ${fmtInt(Z2.n)} godzin waży tyle co ok. ${fmtInt(Math.round(Z2_ANSWER))} niezależnych pomiarów. Skrót z samej autokorelacji przy opóźnieniu 1 działa tylko wtedy, gdy kolejne słupki są jej potęgami.`,
  samples: { correct: n1(Z2_ANSWER), wrong: n1(Z2.n / Z2_ALL) },
};

// ───────────── 3: przerzedzanie (predykcja na scenie) ─────────────
export const TASK_THIN = '10.2-z3';
const TOP_K: Box = { x0: -8, x1: 11, y0: 2.2, y1: 7.5 };
const CORR_K: Box = { x0: -8, x1: 3, y0: -6.5, y1: -1.5 };
const THIN_LAGS = 12;
interface ThinState { xs: number[]; p: number[]; r: number[] }
const thinDemo = {
  params: [],
  init: (env: Parameters<typeof drawDay>[0]): ThinState => {
    const xs = drawDay(env), p = thinned(xs, THIN_TASK);
    return { xs, p, r: Array.from(acf(p, THIN_LAGS)) };
  },
  view: (s: ThinState) => {
    const rr = r2(THIN_TASK_R);
    const actors: ActorSpec[] = [
      ...seriesActors('', s.p, TOP_K, { span: N_MIN, stepMin: THIN_TASK, domain: [LEVEL - 2.5, LEVEL + 2.5], mode: 'dots', faint: s.xs }),
      ...correlogramActors('', s.r, CORR_K, { maxLag: THIN_LAGS, rDomain: [-0.2, 1], band: acfBands(s.p.length), truth: (k) => THIN_TASK_R ** k, lagTicks: [0, 3, 6, 9, 12], lagTitle: `opóźnienie (punkty co ${fmtInt(THIN_TASK)} min)`, yAxis: true }),
      { kind: 'labels', id: 'rachunek', items: [
        { key: 'a', pos: [3.6, -2, 0], text: `${fmtInt(THIN_TASK_COUNT)} punkty co ${fmtInt(THIN_TASK)} min`, anchor: 'left' },
        { key: 'b', pos: [3.6, -3, 0], text: `autokorelacja: ${fmtR(rr)} (prawda)`, anchor: 'left' },
        { key: 'c', pos: [3.6, -4, 0], text: `autokorelacja: ${fmtR(s.r[1])} (ta doba)`, anchor: 'left' },
        { key: 'd', pos: [3.6, -5.2, 0], text: `${fmtInt(THIN_TASK_COUNT)} × ${fmtR(1 - rr)} / ${fmtR(1 + rr)} = ${n1(THIN_TASK_NEFF)}`, color: 'accent', anchor: 'left' },
      ] },
    ];
    return { camera: CAM_TASK, actors, caption: `Kropki: co ${fmtInt(THIN_TASK)}. minuta doby z kroków. Na dole korelogram przerzedzonego szeregu; przerywana krzywa to prawda.` };
  },
};
const z3: PredictTask = {
  kind: 'predykcja', id: TASK_THIN, title: 'Zapis co 10. minutę',
  prompt: `Doba z kroków: ${fmtInt(N_MIN)} minut, pamięć ${fmtR(PHI)}, efektywnie ok. ${fmtInt(OK37)} obserwacji. Zapisujemy tylko co ${fmtInt(THIN_TASK)}. minutę — zostają ${fmtInt(THIN_TASK_COUNT)} punkty. **Ile niezależnych obserwacji zostanie?**`,
  input: { type: 'number', min: 1, max: N_MIN, step: 0.1, unit: 'obserwacji', format: (v) => fmtNum(v, 1) },
  hints: [
    `Jak silnie są skorelowane punkty odległe o ${fmtInt(THIN_TASK)} minut?`,
    `Autokorelacja punktów co ${fmtInt(THIN_TASK)} minut to ${fmtR(PHI)} do potęgi ${fmtInt(THIN_TASK)}, czyli ${fmtR(r2(THIN_TASK_R))}. Pamięć dalej gaśnie jak potęgi, więc działa skrót.`,
    `${fmtInt(THIN_TASK_COUNT)} × (1 − ${fmtR(r2(THIN_TASK_R))}) / (1 + ${fmtR(r2(THIN_TASK_R))}) = ${fmtInt(THIN_TASK_COUNT)} × ${fmtR(1 - r2(THIN_TASK_R))} / ${fmtR(1 + r2(THIN_TASK_R))} = ${n1(THIN_TASK_NEFF)}`,
  ],
  explanation: `Przy pamięci spadającej poniżej połowy po ok. ${fmtInt(HALF_LIFE)} minutach zapis co minutę był w większości powtórzeniem. ${fmtInt(THIN_TASK)} razy mniej punktów to prawie tyle samo informacji: ok. ${n1(THIN_TASK_NEFF)} zamiast ok. ${fmtInt(OK37)}.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = thinVerdict(g);
    const comment = verdict === 'trafione' ? `Tak: punkty co ${fmtInt(THIN_TASK)} minut wciąż są silnie skorelowane, a informacji ubyło niewiele.`
      : Math.abs(g - THIN_TASK_COUNT) <= 10 ? `Kusi „teraz punkty są daleko od siebie”. Ale ${fmtInt(THIN_TASK)} minut to mniej niż pamięć szeregu: autokorelacja sąsiadów to wciąż ${fmtR(r2(THIN_TASK_R))}.`
      : g < 10 ? `Kusi „${fmtInt(THIN_TASK)} razy mniej danych, ${fmtInt(THIN_TASK)} razy mniej informacji”. Ale kolejne minuty w dużej części się powtarzały, więc wyrzucone punkty niosły mało nowego.`
      : `Policz skrót z autokorelacji punktów odległych o ${fmtInt(THIN_TASK)} minut.`;
    return { truthText: `ok. ${n1(THIN_TASK_NEFF)}`, verdict, comment };
  },
  demo: thinDemo,
  samples: { correct: Math.round(THIN_TASK_NEFF), wrong: THIN_TASK_COUNT },
};

// ───────────── 4: rozpoznaj korelogram ─────────────
const z4: MethodTask = {
  kind: 'dobierz-metode', id: '10.2-z4', title: 'Skąd ta pamięć?',
  prompt: 'Do każdego korelogramu dobierz źródło pamięci. Pas szumu ma w każdym przypadku szerokość ok. ±0,1.',
  options: [
    { id: 'bezwladnosc', label: 'bezwładność — pamięć gaśnie gładko' },
    { id: 'rytm', label: 'rytm — górki co okres' },
    { id: 'poziom', label: 'zmiana poziomu albo trend — słupki prawie nie gasną' },
    { id: 'brak', label: 'brak pamięci — słupki w pasie' },
  ],
  scenarios: [
    { id: 'a', text: 'Minutowy FPS z doby: słupki 0,8 po 5 minutach, 0,4 po 20, 0,1 po 40 minutach, dalej w pasie.', correct: 'bezwladnosc', why: 'Słupki maleją gładko i znikają w pasie: stan zmienia się płynnie. Przed liczeniem efektywnej liczebności nic nie trzeba usuwać — to jest pamięć, którą liczymy.' },
    { id: 'b', text: 'Godzinowa liczba sesji: słupki opadają poniżej zera około 12 godzin i wracają w górę przy 24, 48 i 72 godzinach.', correct: 'rytm', why: 'Górki co 24 godziny to ta sama pora doby. Najpierw odejmij rytm (rozkład na składniki z lekcji 10.1), potem mierz pamięć reszty.' },
    { id: 'c', text: 'Dzienny czas klatki z roku (365 dni): słupek przy 1 dniu ok. 0,6, przy 30 dniach wciąż ok. 0,45, słupki prawie nie gasną.', correct: 'poziom', why: 'Słupki stoją wysoko przez dziesiątki opóźnień: poziom się przesunął albo rośnie. Najpierw znajdź i usuń zmianę (lekcja 10.7) albo trend, inaczej efekt schematu wyjdzie przesadzony.' },
    { id: 'd', text: 'Przerwy między przycięciami w kolejnych sesjach: wszystkie słupki w pasie ±0,1.', correct: 'brak', why: 'Nic nie wystaje z pasu szumu: kolejne pomiary można traktować jak niezależne, efekt schematu ok. 1. Nic nie trzeba usuwać.' },
  ],
  hints: [
    'Patrz na kształt: czy słupki maleją, falują, czy stoją?',
    'Falowanie z górkami w stałych odstępach to rytm; słupki stojące wysoko bez spadku to przesunięcie poziomu albo trend.',
    'a — bezwładność, b — rytm, c — zmiana poziomu albo trend, d — brak pamięci.',
  ],
  explanation: 'Kształt korelogramu mówi, skąd pamięć: gładkie gaśnięcie to bezwładność, górki co okres to rytm, słupki bez spadku to zmiana poziomu albo trend. Rytm i zmianę usuń przed liczeniem efektywnej liczebności.',
  samples: { correct: { a: 'bezwladnosc', b: 'rytm', c: 'poziom', d: 'brak' }, wrong: { a: 'bezwladnosc', b: 'poziom', c: 'rytm', d: 'brak' } },
};

// ───────────── 5: znajdź błąd ─────────────
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '10.2-z5', title: 'Notatka o informacji w szeregu',
  prompt: 'Analityk zapisał plan dla szeregu minutowego z Areny. Zaznacz zdania z błędem.',
  context: `Doba: ${fmtInt(N_MIN)} minut średniego czasu klatki, autokorelacja sąsiednich minut ${fmtR(PHI)}, pamięć gaśnie jak potęgi tej liczby.`,
  segments: [
    { id: 's1', text: `${fmtInt(N_MIN)} minut przy autokorelacji ${fmtR(PHI)} to efektywnie ok. ${fmtInt(OK37)} obserwacji.`, isError: false, why: `Dobrze: ${fmtInt(N_MIN)} × (1 − ${fmtR(PHI)}) / (1 + ${fmtR(PHI)}) to ok. ${fmtInt(OK37)}.` },
    { id: 's2', text: `Żeby zyskać informację, przejdę na zapis co sekundę — ${fmtInt(N_MIN * 60)} pomiarów.`, isError: true, why: 'Błąd: sekundy mają jeszcze silniejszą pamięć niż minuty, więc efektywna liczebność prawie się nie zmieni (krok 7: gęstszy zapis przy silnej pamięci nic nie dodaje).' },
    { id: 's3', text: `Przedział średniej z ${fmtInt(BLOCK_COUNT)} bloków ${fmtInt(N_MIN / BLOCK_COUNT)}-minutowych liczę jak z niezależnych pomiarów.`, isError: true, why: `Błąd: sąsiednie bloki dzielą tę samą falę (autokorelacja ok. ${fmtR(BLOCK_ACF1)}), więc taki przedział jest ponad dwa razy za wąski (pułapka 1).` },
    { id: 's4', text: 'Przed liczeniem pamięci odjąłem rytm dobowy.', isError: false, why: 'Dobrze: rytm robi wysokie słupki korelogramu, które nie są pamięcią minut (krok 6).' },
  ],
  correctReasoning: `${fmtInt(N_MIN)} minut to ok. ${fmtInt(OK37)} niezależnych obserwacji. Więcej informacji dałby dłuższy okres pomiaru (więcej fal), a nie gęstszy zapis. Przedział z bloków licz z ich efektywnej liczebności albo bootstrapem blokowym; rytm odejmij przed liczeniem pamięci.`,
  hints: [
    'Co efekt schematu mówi o gęstszym zapisie przy silnej pamięci?',
    `Porównaj długość pamięci (spadek poniżej połowy po ok. ${fmtInt(HALF_LIFE)} minutach) z długością bloku.`,
    `Błędne są s2 i s3: sekundy prawie nie dodają informacji, a bloki ${fmtInt(N_MIN / BLOCK_COUNT)}-minutowe nie są niezależne.`,
  ],
  explanation: 'Zapis co sekundę i bloki „jak niezależne” to dwie twarze tego samego błędu: liczenie wierszy zamiast informacji.',
  samples: { correct: ['s2', 's3'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];

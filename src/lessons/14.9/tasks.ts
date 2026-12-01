/**
 * 14.9 — zadania: które wyzwanie będzie na szczycie, wynik ściągnięty H, wykres lejkowy, waga A = 0,5, raport z błędami.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, ManipulationTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { G, MEAN, MORE, PRIOR_FAIL, PRIOR_OK, PRIOR_STRENGTH, TABLE, round, shrunk, tableRows, topChances, weight } from './model';
import { STEP_DOMAIN, X0, X1, fr, fw, logAxis, meanLabel, plotScene, sixTable, xLog, type Dot } from './scene';

const xOf = xLog(STEP_DOMAIN);
const ROWS = tableRows(PRIOR_STRENGTH);
/** Litera z najwyższym wynikiem ściągniętym (C) i rozkład szans szczytu po 10× danych. */
export const BEST = [...ROWS].sort((a, b) => b.sh - a.sh)[0].key;
const chanceText = (): string => {
  const ch = topChances();
  return TABLE.map((t, i) => ({ key: t.key, c: ch[i] })).sort((a, b) => b.c - a.c).map((r) => `${r.key} ${fmtPct(r.c)}`).join(', ');
};

// ── 1: predykcja — kto na szczycie po 10× danych ──
const sixDemo: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view: () => {
    const dots: Dot[] = ROWS.map((r) => ({ key: r.key, x: xOf(r.n), y: r.raw, color: 'blue', label: r.key, info: `${r.key}: ${fmtInt(r.k)} / ${fmtInt(r.n)} = ${fr(r.raw)}` }));
    return plotScene({ dots, axes: [logAxis(STEP_DOMAIN)], center: { rate: MEAN, label: meanLabel() }, funnel: { xOf, dom: STEP_DOMAIN, center: MEAN }, overlays: [sixTable(ROWS, false, 'Sześć wyzwań z raportu')], caption: 'Wyniki surowe sześciu wyzwań na wykresie lejkowym.' });
  },
};
const z1: PredictTask = {
  kind: 'predykcja', id: '14.9-z1', title: `Kto będzie na szczycie po ${fmtInt(MORE)}× danych`,
  prompt: `Tabela pokazuje sześć wyzwań z raportu (porażki / podejścia). Średnio w Stacji pada ${fmtPct(MEAN)} podejść. **Które wyzwanie będzie miało najwyższy odsetek porażek, gdy zbierzemy ${fmtInt(MORE)} razy więcej podejść w każdym?**`,
  input: { type: 'choice', options: TABLE.map((t) => ({ id: t.key, text: `${t.key}: ${fmtInt(t.k)} / ${fmtInt(t.n)}` })) },
  hints: [
    'Małym grupom wierz tylko w części — ich wysoki odsetek to w dużej mierze los.',
    `Policz dla każdego wynik ściągnięty: (porażki + ${fmtInt(PRIOR_FAIL)}) / (podejścia + ${fmtInt(PRIOR_STRENGTH)}).`,
    `${ROWS.map((r) => `${r.key} ${fr(r.sh)}`).join(', ')} → najwyżej ${BEST}.`,
  ],
  explanation: `Najwyższy wynik ściągnięty ma ${BEST} — dużo podejść i wyraźnie powyżej średniej. Po ${fmtInt(MORE)}× danych wynik każdego wyzwania zbliża się do prawdziwego, a najlepszym szacunkiem prawdziwego jest wynik ściągnięty.`,
  reveal(answer) {
    const pick = ROWS.find((r) => r.key === answer), best = ROWS.find((r) => r.key === BEST)!, comment = `Symulacja (losujemy prawdę z przekonań zaktualizowanych, potem nowe podejścia): ${chanceText()}.`;
    const truthText = `${BEST} — najwyższy wynik ściągnięty (${fr(best.sh)}) i największa szansa szczytu`;
    if (!pick || pick.key === BEST) return { truthText, verdict: pick ? 'trafione' : 'daleko', comment };
    if (pick.placeRaw === 1) return { truthText, verdict: 'daleko', comment: `To zwycięzca rankingu surowego: ${pick.key} ma tylko ${fmtInt(pick.n)} podejść, więc jego wysoki odsetek to w dużej części los. ${comment}` };
    if (pick.n === Math.max(...ROWS.map((r) => r.n))) return { truthText, verdict: 'daleko', comment: `${pick.key} ma najwięcej danych, więc jego wynik jest najpewniejszy — ale pewnie niski (${fr(pick.sh)}). ${comment}` };
    return { truthText, verdict: 'blisko', comment: `Dobry kierunek: ${pick.key} po ściągnięciu ma ${fr(pick.sh)}, niewiele mniej niż ${BEST}. ${comment}` };
  },
  demo: sixDemo,
  samples: { correct: BEST, wrong: 'A' },
};

// ── 2: liczbowe — wynik ściągnięty H ──
const H = { k: 18, n: 30 };
const hAns = shrunk(H.k, H.n, PRIOR_STRENGTH), hW = round(weight(H.n, PRIOR_STRENGTH), 3);
const z2: NumericTask = {
  kind: 'liczbowe', id: '14.9-z2', title: 'Wynik ściągnięty wyzwania H',
  prompt: `Wyzwanie H na Tarasie: ${fmtInt(H.k)} porażek na ${fmtInt(H.n)} podejść (${fmtPct(H.k / H.n)}). Przekonanie wstępne: beta(${fmtInt(PRIOR_FAIL)}, ${fmtInt(PRIOR_OK)}), czyli ${fmtInt(PRIOR_FAIL)} porażek wirtualnych na ${fmtInt(PRIOR_STRENGTH)} podejść wirtualnych. Jaki jest wynik ściągnięty H (odsetek z trzema miejscami po przecinku)?`,
  answer: hAns, tolerance: 0.002, answerText: fr(hAns),
  mistakes: [
    { value: H.k / H.n, message: 'To wynik surowy, bez ściągania. Brakuje porażek i podejść wirtualnych.' },
    { value: (H.k + PRIOR_FAIL) / PRIOR_STRENGTH, message: 'W mianowniku zabrakło prawdziwych podejść H — dodaje się je do podejść wirtualnych.' },
    { value: (H.k / H.n + MEAN) / 2, message: 'To połowa na połowę: waga została zgadnięta, a nie policzona z liczby podejść.' },
  ],
  hints: [
    'Dodaj porażki wirtualne do porażek i podejścia wirtualne do podejść.',
    `Licznik: ${fmtInt(H.k)} + ${fmtInt(PRIOR_FAIL)}, mianownik: ${fmtInt(H.n)} + ${fmtInt(PRIOR_STRENGTH)}.`,
    `${fmtInt(H.k + PRIOR_FAIL)} / ${fmtInt(H.n + PRIOR_STRENGTH)} = ${fr(hAns)}`,
  ],
  solution: [
    'wynik ściągnięty = (porażki + porażki wirtualne) / (podejścia + siła przekonania)',
    `= (${fmtInt(H.k)} + ${fmtInt(PRIOR_FAIL)}) / (${fmtInt(H.n)} + ${fmtInt(PRIOR_STRENGTH)}) = ${fmtInt(H.k + PRIOR_FAIL)} / ${fmtInt(H.n + PRIOR_STRENGTH)} = ${fr(hAns)}`,
    `Sprawdzenie jako średnia ważona: waga = ${fmtInt(H.n)} / ${fmtInt(H.n + PRIOR_STRENGTH)} = ${fw(hW)}; ${fw(hW)} × ${fmtFixed(H.k / H.n, 2)} + ${fw(1 - hW)} × ${fmtFixed(MEAN, 2)} = ${fr(hW * (H.k / H.n) + (1 - hW) * MEAN)}`,
  ],
  explanation: `H ma tylko ${fmtInt(H.n)} podejść, więc waży mniej niż jedną czwartą; wynik ściąga mocno w stronę ${fmtFixed(MEAN, 2)}.`,
  samples: { correct: fmtNum(round(hAns, 3), 3), wrong: fmtNum(H.k / H.n, 2) },
};

// ── 3: wybór — zdania o wykresie lejkowym ──
const A = TABLE[0], D = TABLE[3], dGap = D.k / D.n - MEAN, dSe = Math.sqrt((MEAN * (1 - MEAN)) / D.n);
const aGap = A.k / A.n - MEAN, aSe = Math.sqrt((MEAN * (1 - MEAN)) / A.n);
const z3: ChoiceTask = {
  kind: 'wybor', id: '14.9-z3', title: 'Co mówi wykres lejkowy', multiple: true,
  prompt: `Które zdania o [[wykres lejkowy|wykresie lejkowym]] z granicami 95% są prawdziwe? Zaznacz wszystkie.`,
  options: [
    { id: 'a', text: `Kulka poza lejkiem przy ${fmtInt(A.n)} podejściach to dowód, że z wyzwaniem jest problem.`, correct: false, why: `Kusi, bo „poza lejkiem” brzmi jak alarm. Ale granice 95% z definicji przepuszczają 5% wyników przez sam los: z ${fmtInt(G)} wyzwań ok. ${fmtNum(G * 0.05)} wypadną poza lejek, nawet gdy wszystkie są takie same.` },
    { id: 'b', text: 'Lejek zwęża się jak 1 / pierwiastek z liczby podejść.', correct: true, why: 'Tak: połowa szerokości to 1,96 × pierwiastek z (średnia × (1 − średnia) / podejścia). Cztery razy więcej podejść — lejek dwa razy węższy.' },
    { id: 'c', text: 'Duże wyzwanie tuż poza lejkiem to mocniejszy sygnał niż małe wyzwanie daleko na szczycie.', correct: true, why: `Tak: na wykresie D (${fmtFixed(D.k / D.n, 2)} przy ${fmtInt(D.n)} podejściach) i A (${fmtFixed(A.k / A.n, 2)} przy ${fmtInt(A.n)}) wystają nad lejek podobnie, ale D to ${fmtFixed(dGap, 2)} / pierwiastek z (${fmtFixed(MEAN * (1 - MEAN), 2)} / ${fmtInt(D.n)}) = ${fmtNum(dGap / dSe, 1)} błędu standardowego od średniej, a A tylko ${fmtFixed(aGap, 2)} / pierwiastek z (${fmtFixed(MEAN * (1 - MEAN), 2)} / ${fmtInt(A.n)}) = ${fmtNum(aGap / aSe, 1)}.` },
    { id: 'd', text: 'Lejek rysuje się wokół średniej z małych wyzwań, bo to one są skrajne.', correct: false, why: 'Kusi, bo skrajności siedzą w małych grupach. Ale lejek pokazuje, gdzie leżałyby grupy różniące się tylko losowo od średniej wszystkich — środkiem jest średnia wszystkich podejść.' },
  ],
  hints: [
    'Pomyśl, co znaczy „95%” w granicach lejka.',
    'Szerokość lejka to połowa przedziału dla odsetka przy danej liczbie podejść. Jak zależy od liczby podejść?',
    `Prawdziwe: zwężanie jak 1 / pierwiastek i mocny sygnał dużego wyzwania (D: ok. ${fmtNum(dGap / dSe, 0)} błędów standardowych). Fałszywe: „dowód” przy ${fmtInt(A.n)} podejściach i środek z małych wyzwań.`,
  ],
  explanation: 'Lejek to granice dla grup różniących się tylko losowo od średniej wszystkich. Wyjście poza nie przy małej grupie zdarza się często; przy dużej znaczy dużo więcej.',
  samples: { correct: ['b', 'c'], wrong: ['a', 'b'] },
};

// ── 4: manipulacja — waga A = 0,5 ──
const TARGET = A.n, TOL = 2, COLX = X0 + (X1 - X0) * 0.45;
const half = (A.k / A.n + MEAN) / 2;
interface MState { s: number }
const weightDemo: Demo<MState> = {
  params: [{ id: 'sila', label: 'siła przekonania', kind: 'slider', default: PRIOR_STRENGTH, min: 0, max: 200, step: 1, format: (v) => fmtInt(v) }],
  init: (env) => ({ s: Number(env.params.sila) }),
  view: (d) => {
    const sh = shrunk(A.k, A.n, d.s);
    return plotScene({
      dots: [
        { key: 'surowo', x: COLX - 0.6, y: A.k / A.n, color: 'blue', label: 'A surowo', info: `A surowo: ${fr(A.k / A.n)}` },
        { key: 'sciagniety', x: COLX + 0.6, y: sh, color: 'orange', info: `A ściągnięty: ${fr(sh)}` },
      ],
      axes: [{ id: 'os-podejscia', title: 'wyzwanie A', ticks: [] }],
      center: { rate: MEAN, label: meanLabel() },
      hlines: [{ id: 'polowa', rate: half, label: 'połowa drogi', color: 'muted', dashed: true }],
      caption: 'Niebieska kulka — wynik surowy A, pomarańczowa — wynik ściągnięty.',
    });
  },
  readouts: (d) => [
    { label: 'waga A', text: fw(weight(A.n, d.s)), value: weight(A.n, d.s), tag: 'waga', strong: true },
    { label: 'wynik ściągnięty A', text: fr(shrunk(A.k, A.n, d.s)), value: shrunk(A.k, A.n, d.s), tag: 'sciagniety' },
  ],
};
const z4: ManipulationTask = {
  kind: 'manipulacja', id: '14.9-z4', title: 'Wynik A w połowie drogi',
  prompt: `Ustaw siłę przekonania tak, żeby wynik ściągnięty A (${fmtInt(A.k)} / ${fmtInt(A.n)}) leżał równo w połowie między ${fr(A.k / A.n)} a ${fmtFixed(MEAN, 2)}.`,
  demo: weightDemo,
  check: (state) => {
    const s = (state as MState).s, w = weight(A.n, s);
    return { ok: Math.abs(s - TARGET) <= TOL, status: `waga A = ${fmtInt(A.n)} / (${fmtInt(A.n)} + ${fmtInt(s)}) = ${fw(w)}; wynik ściągnięty ${fr(shrunk(A.k, A.n, s))}` };
  },
  hints: [
    'Połowa drogi znaczy: wynik grupy i średnia wszystkich ważą tyle samo.',
    'Waga A = podejścia / (podejścia + siła). Kiedy ten ułamek wynosi jedną drugą?',
    `Waga = 0,5, gdy siła = podejścia A = ${fmtInt(A.n)}: ${fmtInt(A.n)} / (${fmtInt(A.n)} + ${fmtInt(A.n)}) = 0,5.`,
  ],
  explanation: 'Siła przekonania to liczba podejść, przy której grupa waży tyle samo co średnia wszystkich.',
  samples: { correct: { sila: TARGET }, wrong: { sila: PRIOR_STRENGTH } },
};

// ── 5: znajdź błąd w raporcie ──
const SMALL_NOTE = 50;
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.9-z5', title: 'Raport o najtrudniejszych wyzwaniach',
  prompt: 'Zaznacz zdania raportu, które prowadzą do złych decyzji.',
  context: `Zespół analityki przygotował raport o ${fmtInt(G)} wyzwaniach Stacji.`,
  segments: [
    { id: 's1', text: 'Wyzwania uszeregowaliśmy po odsetku porażek z ostatniego tygodnia.', isError: true, why: 'Ranking bez liczby podejść: na szczyt i na dno trafiają małe grupy, którym los dołożył albo zabrał porażek.' },
    { id: 's2', text: 'Pięć najtrudniejszych dostanie łatwiejszą wersję; za tydzień sprawdzimy, czy się poprawiły.', isError: true, why: 'Poprawią się same — to regresja do średniej. Bez grupy porównawczej (część skrajnych wyzwań bez zmiany) nie da się odróżnić efektu zmiany od powrotu do średniej.' },
    { id: 's3', text: `Wyzwania z mniej niż ${fmtInt(SMALL_NOTE)} podejściami pokazujemy z adnotacją i przedziałem.`, isError: false, why: 'Dobrze: czytelnik widzi, które wyniki są niepewne.' },
    { id: 's4', text: `Wynik ściągnięty liczymy z przekonania beta dopasowanego do wszystkich ${fmtInt(G)} wyzwań.`, isError: false, why: 'Dobrze: to empiryczny Bayes — przekonanie wstępne odczytane z wyników wszystkich grup.' },
  ],
  correctReasoning: 'Ranking układamy po wyniku ściągniętym (przekonanie z wszystkich wyzwań), małe grupy pokazujemy z przedziałem, a skutek przeróbki sprawdzamy z grupą porównawczą, bo skrajne wyzwania i tak wrócą w stronę średniej.',
  hints: [
    'Szukaj zdań, które pomijają liczbę podejść albo powrót skrajnych wyników.',
    'Co stanie się z pięcioma „najtrudniejszymi” za tydzień, nawet jeśli nic w nich nie zmienimy?',
    'Błędne: ranking po samym odsetku (s1) i ocena zmiany bez grupy porównawczej (s2). Dobre: adnotacja z przedziałem (s3) i przekonanie z wszystkich wyzwań (s4).',
  ],
  explanation: 'Dwa błędy: ranking surowy i ocena poprawy bez porównania. Skrajne wyniki małych grup wracają w stronę średniej same z siebie.',
  samples: { correct: ['s1', 's2'], wrong: ['s1', 's3'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];

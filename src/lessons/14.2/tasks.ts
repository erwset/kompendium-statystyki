/**
 * Lekcja 14.2 — zadania: ile składowych zostawić (liczbowe), jak nazwać 1. składową (wybór),
 * udział 1. składowej przy korelacjach 0,9 (predykcja na scenie), błędy w raporcie z PCA (znajdź błąd).
 */
import { makeEnv } from '../../engine/env';
import { fmtInt, fmtNum } from '../../engine/format';
import type { CameraSpec, ChoiceTask, Demo, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { DEFAULT_SEED_142, N, P, TRUTH, analyse, rnd, shareVerdict, shownOf, type Corr } from './model';
import { CAM_FLAT, barsScene, c2, cloudScene, pct1, type BarSpec } from './scene';

// ───────────────────────────── 1. liczbowe: ile składowych ─────────────────────────────

export const Z1 = [2.6, 1.2, 0.6, 0.4, 0.2] as const;
export const Z1_THRESHOLD = 0.8;
const Z1_TOTAL = Z1.reduce((a, b) => a + b, 0);
const Z1_CUM = Z1.map((_, k) => Z1.slice(0, k + 1).reduce((a, b) => a + b, 0));
const Z1_PCT = Z1_CUM.map((c) => Math.round((100 * c) / Z1_TOTAL));
/** Najmniej składowych, których narastający udział dochodzi do progu. */
export const Z1_ANSWER = Z1_CUM.findIndex((c) => c / Z1_TOTAL >= Z1_THRESHOLD - 1e-9) + 1;
const KAISER = 0.3;
const Z1_KAISER = Z1.filter((v) => v > KAISER).length;

const z1Demo: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view: () => {
    const bars: BarSpec[] = Z1.map((v, i) => ({ key: `b${i}`, x: i * 1.4, value: v, color: i === 0 ? 'orange' : i === 1 ? 'blue' : 'muted', name: `${i + 1}.`, text: fmtNum(v) }));
    const camera: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [2.8, 0.9, 0], viewHeight: 8.5, viewWidth: 9 };
    return barsScene({ groups: [{ id: 'z1', title: 'rozrzut każdej składowej', bars }], y0: -2.5, unit: 1.6, titleY: 3.2, camera, caption: 'Rozrzuty pięciu składowych z pięciu wystandaryzowanych cech.' });
  },
};

const z1: NumericTask = {
  kind: 'liczbowe', id: '14.2-z1', title: 'Ile składowych zostawić',
  prompt: `Rozrzuty składowych z pięciu wystandaryzowanych cech: ${Z1.map((v) => fmtNum(v)).join('; ')}. **Ile składowych trzeba zostawić, żeby zachować co najmniej ${fmtInt(Z1_THRESHOLD * 100)}% rozrzutu?**`,
  answer: Z1_ANSWER, tolerance: 0, answerText: `${fmtInt(Z1_ANSWER)} składowe`,
  mistakes: [
    { value: Z1_ANSWER - 1, message: 'Tyle składowych zachowuje jeszcze za mało. Sprawdzaj narastający udział po dołożeniu każdej składowej.' },
    { value: Z1_KAISER, message: `Policzono składowe o rozrzucie większym niż ${fmtNum(KAISER)} — to inna reguła. Pytanie dotyczy narastającego udziału rozrzutu i progu.` },
  ],
  hints: [
    'Rozrzut całości to suma rozrzutów wszystkich składowych.',
    `Rozrzut całości wynosi ${fmtNum(Z1_TOTAL)}. Dokładaj składowe od największej i dziel sumę przez ${fmtNum(Z1_TOTAL)}.`,
    `rozrzut całości = ${Z1.map((v) => fmtNum(v)).join(' + ')} = ${fmtNum(Z1_TOTAL)}; narastająco ${Z1_CUM.slice(0, 3).map((c, k) => `${fmtNum(c)} / ${fmtNum(Z1_TOTAL)} = ${fmtInt(Z1_PCT[k])}%`).join(', ')}, więc ${fmtInt(Z1_ANSWER)} składowe.`,
  ],
  solution: [
    `rozrzut całości = ${Z1.map((v) => fmtNum(v)).join(' + ')} = ${fmtNum(Z1_TOTAL)}`,
    `udział narastająco: ${Z1_CUM.slice(0, 3).map((c, k) => `${fmtNum(c)} / ${fmtNum(Z1_TOTAL)} = ${fmtInt(Z1_PCT[k])}%`).join('; ')}`,
    `Próg ${fmtInt(Z1_THRESHOLD * 100)}% przekraczają dopiero ${fmtInt(Z1_ANSWER)} składowe.`,
  ],
  explanation: `Po dwóch składowych zostaje ${fmtInt(Z1_PCT[1])}% rozrzutu, po trzech ${fmtInt(Z1_PCT[2])}%. Reguła „składowa większa niż ${fmtNum(KAISER)}” to coś innego niż próg narastającego udziału.`,
  demo: z1Demo,
  samples: { correct: fmtInt(Z1_ANSWER), wrong: fmtInt(Z1_ANSWER - 1) },
};

// ───────────────────────────── 2. wybór: nazwa 1. składowej ─────────────────────────────

export const Z2_W = [0.6, 0.56, 0.57, 0.06] as const;
const Z2_NAMES = ['sesje', 'minuty', 'strefy', 'awarie na godzinę'];
const z2: ChoiceTask = {
  kind: 'wybor', id: '14.2-z2', title: 'Jak nazwać 1. składową',
  prompt: `Przepis 1. składowej z czterech cech: ${Z2_NAMES.map((n, i) => `${n} ${c2(Z2_W[i])}`).join('; ')}. **Jak ją nazwać?**`,
  options: [
    { id: 'ogolne', text: '„ogólne zaangażowanie — trzy cechy aktywności po równo, awarie prawie nic”', correct: true, why: `Trzy wagi aktywności są dodatnie i prawie równe (${Z2_W.slice(0, 3).map(c2).join('; ')}), a waga awarii wynosi ${c2(Z2_W[3])}. To średnia ważona trzech cech aktywności, więc nazwa „ogólne zaangażowanie” ją opisuje.` },
    { id: 'awarie', text: '„awarie”', correct: false, why: `Kusi, bo to cecha z listy. Ale jej waga to ${c2(Z2_W[3])}, prawie zero: awarie niemal nie wchodzą do składowej.` },
    { id: 'sesje', text: '„sesje są najważniejszą cechą”', correct: false, why: `Kusi, bo ${c2(Z2_W[0])} to największa liczba w przepisie. Ale różnica z ${c2(Z2_W[1])} i ${c2(Z2_W[2])} jest pomijalna, a PCA nie mówi nic o ważności cech, tylko o tym, jak się mieszają.` },
    { id: 'nic', text: '„składowa nic nie znaczy”', correct: false, why: 'Kusi, bo to mieszanka kilku cech. Ale mieszanka o podobnych, dodatnich wagach to po prostu średnia ważona i da się ją nazwać.' },
  ],
  hints: [
    'Przeczytaj wagi: które cechy mają dużą wagę, a która bliską zera?',
    'Trzy wagi są podobne i dodatnie, jedna prawie zerowa. Pomyśl, co wtedy znaczy wynik na tej składowej.',
    `Wynik na składowej = ${Z2_NAMES.map((n, i) => `${c2(Z2_W[i])} × ${n}`).join(' + ')}: to prawie średnia trzech cech aktywności, a awarie ledwo się liczą.`,
  ],
  explanation: 'Składową nazywamy, czytając jej przepis. Podobne dodatnie wagi trzech cech aktywności i waga bliska zera dla awarii dają „ogólne zaangażowanie”. Największa liczba w przepisie nie czyni cechy „najważniejszą”.',
  samples: { correct: ['ogolne'], wrong: ['awarie'] },
};

// ───────────────────────────── 3. predykcja: korelacje 0,9 ─────────────────────────────

const Z3_CORR: Corr = [0.9, 0.9, 0.9];
const Z3_TRUTH = rnd((100 * (1 + 2 * Z3_CORR[0])) / P, 1);
const z3Share = (env: Parameters<typeof analyse>[0]): number => shownOf(analyse(env, { corr: Z3_CORR })).share[0];
const Z3_DEFAULT = z3Share(makeEnv(DEFAULT_SEED_142, {}));

const z3Demo: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view: (_d, env) => cloudScene({ a: analyse(env, { corr: Z3_CORR }), t: 0, camera: CAM_FLAT, caption: `Chmura graczy przy wszystkich trzech korelacjach równych ${fmtNum(Z3_CORR[0])}.` }),
};

const z3: PredictTask = {
  kind: 'predykcja', id: '14.2-z3', title: `Korelacje ${fmtNum(Z3_CORR[0])}`,
  prompt: `Ustawiamy wszystkie trzy korelacje na ${fmtNum(Z3_CORR[0])} i losujemy ${fmtInt(N)} graczy (chmurę zobaczysz po odpowiedzi). **Jaki udział rozrzutu niesie 1. składowa?** Ustaw suwak na oko.`,
  input: { type: 'slider', min: 0, max: 100, step: 1, format: (v) => `${fmtInt(v)}%` },
  hints: [
    'Im silniej cechy idą w parze, tym bardziej chmura jest wydłużona w jednym kierunku.',
    `Rozrzut całości to ${fmtInt(P)}. Dla trzech równych korelacji rozrzut 1. składowej to 1 + 2 × korelacja.`,
    `rozrzut 1. składowej = 1 + 2 × ${fmtNum(Z3_CORR[0])} = ${fmtNum(1 + 2 * Z3_CORR[0])}; udział = ${fmtNum(1 + 2 * Z3_CORR[0])} / 3 = ${pct1(Z3_TRUTH)}`,
  ],
  explanation: `Dla równych korelacji r rozrzut 1. składowej wynosi 1 + 2 × r, czyli ${fmtNum(1 + 2 * Z3_CORR[0])}, a udział ${fmtNum(1 + 2 * Z3_CORR[0])} / 3 = ${pct1(Z3_TRUTH)}. Im silniej cechy idą w parze, tym więcej rozrzutu mieści jeden kierunek.`,
  reveal: (answer, _state, env) => {
    const g = Number(answer), s = z3Share(env), ref = Math.abs(g - s) < Math.abs(g - Z3_TRUTH) ? s : Z3_TRUTH;
    const verdict = shareVerdict(g, ref, 2, Z3_CORR[0] * 100);
    const formula = `${fmtNum(1 + 2 * Z3_CORR[0])} / ${fmtInt(P)} = ${pct1(Z3_TRUTH)}`;
    const comment = Math.abs(g - Z3_CORR[0] * 100) <= 1
      ? `Korelacja ${fmtNum(Z3_CORR[0])} to nie ${fmtInt(Z3_CORR[0] * 100)}% rozrzutu. Udział to rozrzut składowej podzielony przez rozrzut całości: ${formula}.`
      : `Im silniej cechy idą w parze, tym więcej rozrzutu mieści jeden kierunek: ${formula}. W tym losowaniu wyszło ${pct1(s)}.`;
    return { truthText: `${pct1(Z3_TRUTH)} (w tym losowaniu ${pct1(s)})`, verdict, comment };
  },
  demo: z3Demo,
  samples: { correct: Math.round(Z3_DEFAULT), wrong: 50 },
};

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

const R1 = fmtInt(Math.round(TRUTH.ratios[0] * 100)), R3 = fmtInt(Math.round(TRUTH.ratios[2] * 100)), R12 = fmtInt(Math.round((TRUTH.ratios[0] + TRUTH.ratios[1]) * 100));
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.2-z4', title: 'Raport z PCA',
  prompt: 'Zaznacz zdania raportu, które zawierają błąd.',
  context: 'Raport działu analiz: panel zaangażowania (sesje w tygodniu, minuty na sesję, odwiedzone strefy) sprowadzony do składowych głównych.',
  segments: [
    { id: 's1', text: 'Przed PCA wystandaryzowaliśmy cechy.', isError: false, why: 'Dobrze: bez standaryzacji cecha o największych liczbach sama zrobiłaby 1. składową.' },
    { id: 's2', text: `1. składowa niesie ${R1}% rozrzutu, więc odrzuciliśmy cechę „strefy”, bo ma najmniejszy ładunek.`, isError: true, why: `PCA niczego nie odrzuca: składowa to mieszanka wszystkich cech, a ładunek stref (${c2(TRUTH.loadings[0][2])}) jest duży. Ładunki 1. składowej to ${TRUTH.loadings[0].map(c2).join('; ')}.` },
    { id: 's3', text: `Zostawiliśmy 2 składowe, ${R12}% rozrzutu.`, isError: false, why: 'Dobrze: dwie składowe zachowują większość rozrzutu i dają prostszy opis niż trzy cechy.' },
    { id: 's4', text: `Skoro 3. składowa niesie tylko ${R3}% rozrzutu, na pewno nie przewiduje odejścia.`, isError: true, why: 'Rozrzut to nie związek z wynikiem. PCA nie widzi odejść, więc mała składowa może być właśnie tą, od której zależy odejście (pułapka 2).' },
  ],
  correctReasoning: 'Cechy zostały wystandaryzowane, zostawiono dwie składowe — to dobrze. Błędem jest odrzucanie cechy po ładunku (PCA tworzy nowe kierunki z mieszanki wszystkich cech) i wniosek, że mały rozrzut składowej wyklucza jej związek z odejściem.',
  hints: ['Dwa zdania mają błąd.', 'Jedno dotyczy tego, co PCA robi z cechami, drugie — związku rozrzutu z wynikiem.', 'Błędne są zdanie o odrzuceniu cechy „strefy” i zdanie, że mała składowa „na pewno” nie przewiduje odejścia.'],
  explanation: 'PCA nie wybiera ani nie odrzuca cech, a rozrzut składowej nie mówi nic o jej związku z odejściem.',
  samples: { correct: ['s2', 's4'], wrong: ['s1', 's2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];

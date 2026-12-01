/**
 * Lekcja 4.13 — zadania: iloraz 8 → 3 (liczbowe, główne), najmniej lampek dla 10 punktów (manipulacja),
 * trzy przepisy na strefę bota (znajdź błąd), losowania na wynik 0–4 (predykcja na scenie), które przepisy są uczciwe (wybór).
 */
import { fmtCount, fmtInt, fmtNum, plural } from '../../engine/format';

/** „1 losowanie”, „1,6 losowania”, „5 losowań” (do 2 miejsc po przecinku). */
export const losowania = (v: number): string => {
  const t = fmtNum(v, 2);
  return `${t} ${t.includes(',') ? 'losowania' : plural(Math.round(v), 'losowanie', 'losowania', 'losowań')}`;
};
import type { ChoiceTask, Demo, FindErrorTask, ManipulationTask, NumericTask, PredictTask, SceneSpec, Task } from '../../engine/types';
import {
  BITS32, ROWS, ROW_BITS, ROW_SPLIT, SIX, SPAWNS, TOY, TOY_BITS, TWO32, Z2_MAX_BITS, Z2_MIN_BITS, Z4_N, Z4_RESULTS, ZONE_N,
  assignment, biasRatio, drawsFor, drawsVerdict, minBitsBelow, rejection, sourceCounts, split,
} from './model';
import { fanScene, fmtRatio, fmtSci, generalFan } from './scene';

// ───────────── 1. liczbowe: ile razy częściej ─────────────

const C1 = sourceCounts('reszta', TOY, ZONE_N), Z1 = C1[0] / C1[2];
const strefy = (v: number): string => assignment('reszta', TOY, ZONE_N).map((t, u) => (t === v ? u : -1)).filter((u) => u >= 0).join(', ');
const z1: NumericTask = {
  kind: 'liczbowe', id: '4.13-z1', title: 'Ile razy częściej wypada 0',
  prompt: `Źródło daje ${TOY} możliwości (0–${TOY - 1}), każdą równie często, a strefę 0–${ZONE_N - 1} liczymy jako \`liczba % ${ZONE_N}\`. Ile razy częściej wypada strefa 0 niż strefa ${ZONE_N - 1}?`,
  answer: Z1, tolerance: 0.01, answerText: `${fmtNum(Z1, 2)} raza`,
  mistakes: [
    { value: 1, tolerance: 0.01, message: `To wynik dla stref wypadających równo. Sprawdź, czy liczby 0–${TOY - 1} rozkładają się na strefy po równo.` },
    { value: C1[2] / C1[0], tolerance: 0.01, message: `Iloraz jest odwrócony: to źródła strefy ${ZONE_N - 1} podzielone przez źródła strefy 0.` },
    { value: (C1[0] - C1[2]) / TOY, tolerance: 0.005, message: 'To różnica szans, a pytanie jest o iloraz: ile razy częściej.' },
    { value: C1[0], tolerance: 0.01, message: `To liczba źródeł strefy 0. Trzeba ją jeszcze porównać ze źródłami strefy ${ZONE_N - 1}.` },
    { value: TOY / ZONE_N, tolerance: 0.01, message: 'To średnia liczba źródeł na strefę. Policz źródła każdej strefy osobno.' },
  ],
  hints: [
    `Wypisz, które liczby 0–${TOY - 1} dają resztę 0, a które resztę ${ZONE_N - 1}.`,
    `Reszta 0: ${strefy(0)}. Reszta ${ZONE_N - 1}: ${strefy(ZONE_N - 1)}.`,
    `${C1[0]} źródła / ${C1[2]} źródła = ${fmtNum(Z1, 2)}: strefa 0 wypada o połowę częściej.`,
  ],
  solution: [
    `Strefa 0 ← ${strefy(0)}: ${C1[0]} źródła. Strefa ${ZONE_N - 1} ← ${strefy(ZONE_N - 1)}: ${C1[2]} źródła.`,
    `iloraz = źródła strefy 0 / źródła strefy ${ZONE_N - 1} = ${C1[0]} / ${C1[2]} = ${fmtNum(Z1, 2)}`,
  ],
  explanation: `Szanse to ${C1[0]} z ${TOY} i ${C1[2]} z ${TOY}, więc strefa 0 wypada ${fmtNum(Z1, 2)} raza częściej, czyli o ${fmtNum((Z1 - 1) * 100, 0)}% częściej. Powód: ${TOY} = ${ZONE_N} × ${split(TOY, ZONE_N).full} + ${split(TOY, ZONE_N).rest}, a nadmiar trafia do najmniejszych reszt.`,
  demo: { params: [], init: () => ({}), view: (): SceneSpec => fanScene({ size: TOY, n: ZONE_N, names: Array.from({ length: ZONE_N }, (_, v) => `strefa ${v}`), caption: `Źródło: liczby 0–${TOY - 1}. Na dole strefy 0–${ZONE_N - 1}.` }) },
  samples: { correct: fmtNum(Z1, 2), wrong: '1' },
};

// ───────────── 2. manipulacja: najmniej lampek ─────────────

const Z2_LIMIT = 1.01, Z2_BEST = minBitsBelow(SPAWNS, Z2_LIMIT);
function z2Status(bits: number): { ok: boolean; status: string } {
  const sp = split(2 ** bits, SPAWNS), head = `${fmtCount(bits, 'lampka', 'lampki', 'lampek')}: ${fmtInt(sp.size)} = ${SPAWNS} × ${fmtInt(sp.full)} + ${fmtInt(sp.rest)}`;
  if (sp.full === 0) return { ok: false, status: `${head}; punkty ${sp.rest}–${SPAWNS - 1} nie wypadają wcale.` };
  const r = biasRatio(sp), ratio = `iloraz ${fmtInt(sp.full + 1)} / ${fmtInt(sp.full)} = ${fmtRatio(r)}`;
  if (bits === Z2_BEST) return { ok: true, status: `${head}; ${ratio}, poniżej ${fmtNum(Z2_LIMIT, 2)}. To najmniejsza taka liczba lampek.` };
  if (r < Z2_LIMIT) return { ok: false, status: `${head}; ${ratio}, poniżej ${fmtNum(Z2_LIMIT, 2)}, ale wystarczy mniej lampek.` };
  return { ok: false, status: `${head}; ${ratio}: wciąż co najmniej ${fmtNum(Z2_LIMIT, 2)}.` };
}
const z2Demo: Demo<{ bits: number }> = {
  params: [{ id: 'lampki', label: 'Lampki źródła', kind: 'slider', default: Z2_MIN_BITS, min: Z2_MIN_BITS, max: Z2_MAX_BITS, step: 1, format: (v) => fmtInt(v) }],
  init: (env) => ({ bits: Number(env.params.lampki) }),
  view: (s) => fanScene(generalFan(s.bits, SPAWNS, `Źródło z ${s.bits} lampek, ${SPAWNS} punktów odrodzenia, przepis „reszta”.`)),
  intro: 'Przesuwaj liczbę lampek i patrz na odczyt ilorazu pod sceną.',
};
const b9 = split(2 ** (Z2_BEST - 1), SPAWNS), b10 = split(2 ** Z2_BEST, SPAWNS);
const z2: ManipulationTask = {
  kind: 'manipulacja', id: '4.13-z2', title: 'Najmniej lampek dla punktów odrodzenia',
  prompt: `${SPAWNS} punktów odrodzenia, przepis „reszta”: punkt = liczba % ${SPAWNS}. Ustaw najmniejszą liczbę lampek źródła, przy której najczęstszy punkt wypada mniej niż 1% częściej niż najrzadszy.`,
  demo: z2Demo,
  check: (state) => z2Status((state as { bits: number }).bits),
  hints: [
    `Iloraz to (pełne obiegi + 1) / pełne obiegi. Żeby był mniejszy niż ${fmtNum(Z2_LIMIT, 2)}, potrzeba ponad 100 pełnych obiegów.`,
    `${SPAWNS} × 100 = ${fmtInt(SPAWNS * 100)} możliwości źródła. Która potęga dwójki pierwsza to przekracza?`,
    `${fmtInt(b10.size)} = ${SPAWNS} × ${b10.full} + ${b10.rest}, iloraz ${b10.full + 1} / ${b10.full} = ${fmtRatio(biasRatio(b10))}; przy ${Z2_BEST - 1} lampkach ${fmtInt(b9.size)} = ${SPAWNS} × ${b9.full} + ${b9.rest}, iloraz ${fmtRatio(biasRatio(b9))}.`,
  ],
  explanation: `Najmniej ${Z2_BEST} lampek: ${b10.full} pełnych obiegów daje iloraz ${fmtRatio(biasRatio(b10))}. Przy ${Z2_BEST - 1} lampkach obiegów jest ${b9.full} i iloraz ${fmtRatio(biasRatio(b9))}.`,
  samples: { correct: { lampki: Z2_BEST }, wrong: { lampki: Z2_BEST - 1 } },
};

// ───────────── 3. znajdź błąd ─────────────

const z3: FindErrorTask = {
  kind: 'znajdz-blad', id: '4.13-z3', title: 'Strefa dla bota',
  prompt: 'Które przepisy nie dają sześciu stref z równymi szansami? Zaznacz wszystkie błędne.',
  context: `Skrypt w Pythonie przypisuje botom jedną z ${SIX} stref o numerach 0–${SIX - 1}. \`rng\` to generator numpy (\`np.random.default_rng()\`), \`random\` to moduł standardowy. Analitycy zaproponowali cztery wersje.`,
  segments: [
    { id: 'a', text: `(a) strefa = int(rng.random() * ${SIX})`, isError: false,
      why: `Poprawne: ułamek z 53 lampek razy ${SIX}, część całkowita. Obciążenie istnieje, ale 2^53 możliwości daje różnicę rzędu 10^−15, pomijalną.` },
    { id: 'b', text: `(b) strefa = round(rng.random() * ${SIX - 1})`, isError: true,
      why: `Błąd: zaokrąglanie daje strefom 0 i ${SIX - 1} odcinki o połowę krótsze. Szanse ${fmtNum(0.5 / (SIX - 1) * 100, 0)}% dla skrajnych i ${fmtNum(100 / (SIX - 1), 0)}% dla pozostałych.` },
    { id: 'c', text: `(c) strefa = random.randint(0, ${SIX})`, isError: true,
      why: `Błąd: \`randint\` w Pythonie obejmuje oba końce, więc daje ${SIX + 1} wartości, w tym nieistniejącą strefę ${SIX}. W numpy \`rng.integers(0, ${SIX})\` górny koniec jest wyłączony.` },
    { id: 'd', text: `(d) strefa = rng.integers(0, ${SIX})`, isError: false,
      why: `Poprawne: numpy daje liczbę z zakresu metodą odrzucania, a górny koniec jest wyłączony, więc wartości 0–${SIX - 1}.` },
  ],
  correctReasoning: 'Liczbę całkowitą bierz z gotowej funkcji, która odrzuca nadmiar (`rng.integers`, `random.randrange`), i sprawdzaj, czy górny koniec jest włączony. Ułamek razy liczba stref z częścią całkowitą jest uczciwy przy 53 lampkach; zaokrąglanie skraca skrajne strefy o połowę.',
  hints: [
    'Dla każdej wersji zapytaj: jakie wartości mogą wyjść i czy każda ma tę samą szansę?',
    'Jedna wersja psuje szanse skrajnych stref, inna daje wartość, której nie ma.',
    `Błędne: (b) skrajne strefy dostają odcinki o połowę krótsze; (c) \`randint(0, ${SIX})\` daje też ${SIX}. Poprawne: (a) i (d).`,
  ],
  explanation: 'Błędne są (b) i (c). Poprawne są (a) i (d).',
  samples: { correct: ['b', 'c'], wrong: ['a', 'b'] },
};

// ───────────── 4. predykcja na scenie: losowania na wynik ─────────────

export const Z4_ID = '4.13-z4';
const Z4 = rejection(TOY, Z4_N);
const z4Demo: Demo<{ draws: number }> = {
  params: [],
  init: (env) => ({ draws: drawsFor(env, TOY, Z4_N, Z4_RESULTS, TOY_BITS) }),
  view: (s, env) => {
    const names = Array.from({ length: Z4_N }, (_, v) => String(v));
    if (env.answers[Z4_ID] === undefined) return fanScene({ size: TOY, n: Z4_N, names, caption: `Źródło: liczby 0–${TOY - 1}. Chcemy wyniku 0–${Z4_N - 1} bez obciążenia.` });
    const counts = sourceCounts('odrzucanie', TOY, Z4_N);
    return fanScene({ size: TOY, n: Z4_N, names, target: assignment('odrzucanie', TOY, Z4_N), bars: counts, extra: counts.map(() => false), fair: counts[0], fairText: `uczciwie: ${counts[0]}`,
      showCounts: true, reject: true, counter: `${fmtInt(s.draws)} losowań na ${fmtInt(Z4_RESULTS)} wyników`, caption: `Granica ${Z4.limit}: liczby ${Z4.limit}–${TOY - 1} odrzucamy.` });
  },
  intro: `Po odpowiedzi scena puszcza ${fmtInt(Z4_RESULTS)} wyników i liczy losowania.`,
};
const z4: PredictTask = {
  kind: 'predykcja', id: Z4_ID, title: 'Ile losowań na wynik',
  prompt: `Źródło ma ${TOY_BITS} lampki (liczby 0–${TOY - 1}), a chcemy liczby 0–${Z4_N - 1} bez obciążenia. **Ile losowań średnio przypada na jeden wynik?**`,
  input: { type: 'number', min: 1, max: 5, step: 0.01, format: (v) => losowania(v) },
  hints: [
    'Ile liczb źródła trzeba odrzucić, żeby zostało ich tyle samo na każdy wynik?',
    `granica = zakres × pełne obiegi = ${Z4_N} × ${split(TOY, Z4_N).full}. Jaka część losowań zostaje przyjęta?`,
    `Przyjmujemy ${Z4.limit} z ${TOY} liczb, więc średnio losowań = ${TOY} / ${Z4.limit} = ${fmtNum(Z4.meanDraws, 2)}.`,
  ],
  explanation: `Granica ${Z4.limit}: odrzucamy ${TOY - Z4.limit} z ${TOY} możliwości, więc przyjmujemy ${Z4.limit} z ${TOY} losowań, średnio ${TOY} / ${Z4.limit} = ${fmtNum(Z4.meanDraws, 2)} losowania na wynik.`,
  demo: z4Demo,
  reveal: (answer, state) => {
    const g = Number(answer), s = state as { draws: number }, verdict = drawsVerdict(g);
    const sim = `W symulacji ${fmtInt(s.draws)} losowań na ${fmtInt(Z4_RESULTS)} wyników, czyli ${fmtNum(s.draws / Z4_RESULTS, 2)} na wynik.`;
    const lessonLimit = ZONE_N * split(TOY, ZONE_N).full;
    const comment = Math.abs(g - TOY / lessonLimit) < 0.02
      ? `Granica ${lessonLimit} była w lekcji dla zakresu ${ZONE_N}. Dla zakresu ${Z4_N} granica to ${Z4.limit}: odrzucamy ${TOY - Z4.limit} z ${TOY} liczb. ${sim}`
      : `Odrzucamy ${TOY - Z4.limit} z ${TOY} możliwości, więc przyjmujemy ${Z4.limit} z ${TOY} losowań: średnio ${TOY} / ${Z4.limit} losowań na wynik. ${sim}`;
    return { truthText: fmtNum(Z4.meanDraws, 2), verdict, comment };
  },
  samples: { correct: Z4.meanDraws, wrong: Number(fmtNum(TOY / (ZONE_N * split(TOY, ZONE_N).full), 2).replace(',', '.')) },
};

// ───────────── 5. wybór: które przepisy są uczciwe ─────────────

const big6 = split(TWO32, SIX);
const z5: ChoiceTask = {
  kind: 'wybor', id: '4.13-z5', title: 'Które przepisy są uczciwe', multiple: true,
  prompt: 'Które przepisy dają (praktycznie) równe szanse wszystkim wartościom? Zaznacz wszystkie.',
  options: [
    { id: 'a', correct: true, text: `\`liczba % ${SIX}\` z ${BITS32} lampek`,
      why: `Tak. ${fmtInt(TWO32)} = ${SIX} × ${fmtInt(big6.full)} + ${big6.rest}: różnica 1 źródło na ${fmtInt(big6.full)}, czyli ${fmtSci(biasRatio(big6) - 1)}.` },
    { id: 'b', correct: false, text: `\`liczba % ${fmtInt(ROWS)}\` z ${ROW_BITS} lampek`,
      why: `Kusi, bo ${ROW_BITS} lampek to dużo. Ale pełny obieg jest tylko jeden: wiersze 0 … ${fmtInt(ROW_SPLIT.rest - 1)} mają 2 źródła, pozostałe 1, więc 2 razy większą szansę.` },
    { id: 'c', correct: true, text: 'odrzucanie liczb od granicy n × pełne obiegi, potem `liczba % n`',
      why: 'Tak. Pod granicą każda wartość ma tyle samo źródeł, a odrzucone liczby losujemy znowu.' },
    { id: 'd', correct: true, text: `\`liczba % 8\` z ${BITS32} lampek generatora PCG`,
      why: `Tak. Kusi odpowiedź „nie” po lekcji 4.6, ale 2^32 dzieli się przez 8 bez reszty, a PCG miesza wyjście, więc nie ma słabych [[niskie bity|niskich bitów]].` },
    { id: 'e', correct: false, text: `\`liczba % 8\` z ${BITS32} lampek generatora LCG o zakresie 2^32`,
      why: 'Kusi, bo podzielność się zgadza i słupki byłyby równe. Ale reszta z 8 to trzy najniższe lampki LCG, które powtarzają się co 8 kroków (lekcja 4.6): wartości wypadają po kolei, nie losowo.' },
  ],
  hints: [
    'Dla każdego przepisu zapytaj o dwie rzeczy: czy liczba możliwości dzieli się przez zakres (albo ile jest pełnych obiegów) i czy lampki, z których bierzemy resztę, są dobre.',
    'Iloraz obciążenia = (pełne obiegi + 1) / pełne obiegi. Przy jednym obiegu wynosi 2.',
    'Uczciwe: (a) pomijalna różnica, (c) odrzucanie, (d) podzielność i dobre niskie lampki PCG. Nieuczciwe: (b) iloraz 2, (e) okres 8 niskich lampek LCG.',
  ],
  explanation: 'Uczciwe są (a), (c) i (d). Reszta jest bezpieczna, gdy pełnych obiegów jest bardzo dużo albo zakres dzieli liczbę możliwości, i gdy niskie lampki generatora są dobre.',
  samples: { correct: ['a', 'c', 'd'], wrong: ['a', 'b'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];

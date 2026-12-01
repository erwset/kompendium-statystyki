/**
 * Lekcja 4.6 — zadania: znajdź błąd (podział A/B), liczbowe (okres reszty z 16), manipulacja (największe n bez pustej
 * komórki), wybór (sposoby wyznaczania strefy). Wszystkie liczby są stałe (temat lekcji) i liczone z model.ts.
 */
import { fmtCount, fmtCountCase, fmtInt } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, LabelItem, ManipulationTask, NumericTask, SceneSpec, Task } from '../../engine/types';
import { abHalfWidth, AB, BOTS, GEN, MAIN, Z2, ZONE_N, Z2_ANSWER, Z2_PARAMS, Z2_RESIDUES, Z3, Z3_ANSWER, Z3_MIN_CELL, emptyAt, pairCounts, pairStats, zonesOf } from './model';
import { CAM_SMALL, compose, emptyPiece, legend, pairGrid } from './scene';

// ───────────────────────────── zadanie 1: znajdź błąd ─────────────────────────────

const NR_A1 = Z2_PARAMS.multiplier - 1;
const AB_LOW = AB.sessions / 2 - abHalfWidth();
const AB_HIGH = AB.sessions / 2 + abHalfWidth();

const z1: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '4.6-z1',
  title: 'Podział sesji na grupy A i B',
  context: `Analityk dzieli ${fmtInt(AB.sessions)} sesji testowych na grupy A i B w skrypcie symulatora i opisuje swoją metodę czterema zdaniami.`,
  prompt: 'Które fragmenty opisu zawierają błąd? Zaznacz wszystkie błędne.',
  segments: [
    {
      id: 'a',
      text: `Stan liczymy tak: \`stan = (${Z2_PARAMS.multiplier} * stan + ${Z2_PARAMS.increment}) % 2**32\`. To generator z „Numerical Recipes” i ma pełny okres 2^32.`,
      isError: false,
      why: `Poprawne. Przyrost ${fmtInt(Z2_PARAMS.increment)} jest nieparzysty, a ${fmtInt(Z2_PARAMS.multiplier)} − 1 = ${fmtInt(NR_A1)} dzieli się przez 4. To warunki z lekcji 4.4, więc okres jest pełny.`,
    },
    {
      id: 'b',
      text: 'Grupę wybieramy tak: `grupa = \'A\' if stan % 2 == 0 else \'B\'`, czyli parzysty stan to A, nieparzysty to B. To uczciwy losowy podział.',
      isError: true,
      why: 'Błąd. Parzystość stanu tego generatora zmienia się z każdym krokiem, więc sesje idą A, B, A, B… Grupa zależy od tego, czy sesja jest parzysta w kolejce, a nie od losu.',
    },
    {
      id: 'c',
      text: `Sprawdziliśmy: dokładnie ${fmtInt(AB.sessions / 2)} sesji w A i ${fmtInt(AB.sessions / 2)} w B, więc losowanie działa.`,
      isError: true,
      why: `Błąd. Idealna równość to objaw rytmu A, B, A, B. Uczciwe losowanie daje zwykle od ${fmtInt(AB_LOW)} do ${fmtInt(AB_HIGH)} sesji w A: typowy rozrzut to pierwiastek z (${fmtInt(AB.sessions)} × 1/2 × 1/2) = ${fmtInt(abHalfWidth() / 2)}, a zasięg błędu (19 z 20) to dwa typowe rozrzuty.`,
    },
    {
      id: 'd',
      text: 'Sesje są przetwarzane w kolejności startu, więc kolejność nie ma znaczenia dla porównania A i B.',
      isError: true,
      why: 'Błąd. Jeśli co druga sesja pochodzi z tego samego serwera albo sesje przychodzą parami od jednego użytkownika, grupy rozdzielą to idealnie i porównanie A/B będzie zafałszowane.',
    },
  ],
  correctReasoning: `Generator z fragmentu (a) ma pełny okres, ale jego najniższy bit, czyli parzystość stanu, zmienia się z każdym krokiem. Grupę trzeba brać z górnej części stanu, na przykład \`stan / 2**32 < 0.5\`. Wtedy kolejne sesje nie układają się w rytm A, B, A, B. Zamiast cieszyć się z równych liczebności, sprawdź pary kolejnych wyników: w rytmicznym podziale nie ma ani jednej pary A → A.`,
  hints: [
    'Zastanów się, co robi reszta z 2 w tym generatorze i czy dokładnie równa liczba sesji w grupach jest dobrym znakiem.',
    'Fragment o generatorze możesz sprawdzić warunkami pełnego okresu z lekcji 4.4. W pozostałych trzech chodzi o to, jak grupa zależy od parzystości stanu i od kolejności sesji.',
    `Fragment (a) jest poprawny: przyrost jest nieparzysty, a ${fmtInt(NR_A1)} dzieli się przez 4. Błędne są (b), (c) i (d): parzystość skacze z każdym krokiem (A, B, A, B…), równe ${fmtInt(AB.sessions / 2)} i ${fmtInt(AB.sessions / 2)} to objaw tego rytmu, a rytm razem z uporządkowanymi sesjami zafałszuje porównanie.`,
  ],
  explanation: 'Pełny okres nie chroni przed rytmem w najniższym bicie. Grupę wyznacza liczba z górnej części stanu, a dokładna równość liczebności jest sygnałem alarmowym, nie dowodem uczciwości.',
  samples: { correct: ['b', 'c', 'd'], wrong: ['a'] },
};

// ───────────────────────────── zadanie 2: liczbowe ─────────────────────────────

const A16 = Z2_PARAMS.multiplier % Z2.d;
const C16 = Z2_PARAMS.increment % Z2.d;

const RING_R = 5.2;
const ringScene = (): SceneSpec => {
  const piece = emptyPiece();
  const labels: LabelItem[] = [{ key: 'tytul', pos: [-10.5, 6.7, 0], text: `${Z2.d} stanowisk w Arenie, ziarno ${Z2.seed}`, style: 'title', anchor: 'left', keepLit: true }];
  for (let i = 0; i < Z2.d; i++) {
    const ang = (i / Z2.d) * 2 * Math.PI;
    const pos: [number, number, number] = [Math.sin(ang) * RING_R, Math.cos(ang) * RING_R - 0.3, 0];
    piece.blocks.push({ key: `st-${i}`, pos, size: [1.1, 1.1, 0.2], color: 'muted', tags: ['stanowisko'], info: `stanowisko ${i}` });
    labels.push({ key: `st-v-${i}`, pos: [pos[0], pos[1], 0.3], text: String(i), style: 'normal', tags: ['stanowisko'] });
  }
  piece.labels.push(...labels);
  piece.labels.push(...legend([{ text: `stanowisko = stan % ${Z2.d}`, color: 'muted' }], -2.4, -0.3, 0.7, 'wz'));
  return compose(piece, `Tarcza z ${fmtCountCase(Z2.d, 'stanowiskiem', 'stanowiskami')} w Arenie. Bot dostaje stanowisko równe reszcie z dzielenia stanu przez ${fmtInt(Z2.d)}.`, CAM_SMALL);
};
const ringDemo: Demo<Record<string, never>> = { params: [], init: () => ({}), view: () => ringScene() };

const z2: NumericTask = {
  kind: 'liczbowe',
  id: '4.6-z2',
  title: 'Okres stanowisk w Arenie',
  unit: 'losowań',
  prompt: `Generator nowy stan = (${fmtInt(Z2_PARAMS.multiplier)} × stan + ${fmtInt(Z2_PARAMS.increment)}) modulo ${fmtInt(Z2_PARAMS.modulus)} (jak w „Numerical Recipes”), ziarno ${Z2.seed}, przydziela botom stanowiska w Arenie: stanowisko = stan % ${Z2.d}, czyli ${fmtInt(Z2.d)} stanowisk o numerach 0–${fmtInt(Z2.d - 1)}. **Po ilu losowaniach ciąg stanowisk zaczyna się powtarzać?**`,
  answer: Z2_ANSWER,
  tolerance: 0.5,
  answerText: `${fmtInt(Z2_ANSWER)} losowań`,
  mistakes: [
    { value: Z2_PARAMS.modulus, message: 'To okres całego generatora. Pytanie dotyczy ciągu stanowisk, czyli samych reszt, a one wracają znacznie wcześniej.' },
    { value: 8, message: 'To okres reszty z 8 z lekcji. Tu dzielnik jest inny, więc okres reszty liczy się osobno.' },
    { value: 2, message: 'To okres samej parzystości. Stanowisko to reszta z większego dzielnika i ma własny, dłuższy okres.' },
  ],
  hints: [
    'Stanowisko zależy tylko od poprzedniego stanowiska, nie od całego stanu. Policz przepis na samo stanowisko.',
    `nowa reszta = (${A16} × reszta + ${C16}) modulo ${Z2.d}. Sprawdź warunki pełnego okresu z lekcji 4.4 dla zakresu ${Z2.d}.`,
    `Przyrost ${C16} jest nieparzysty, a ${A16} − 1 = ${A16 - 1} dzieli się przez 4: warunki spełnione, więc okres to ${fmtInt(Z2_ANSWER)}. Od ziarna ${Z2.seed} stanowiska to ${Z2_RESIDUES.slice(0, 4).join(', ')}, … i po ${fmtInt(Z2_ANSWER)} krokach znowu ${Z2_RESIDUES[Z2_ANSWER]}.`,
  ],
  solution: [
    `Zakres ${fmtInt(Z2_PARAMS.modulus)} dzieli się przez ${Z2.d}, więc reszta z ${Z2.d} sama jest generatorem na zegarze ${Z2.d}.`,
    `nowa reszta = (mnożnik modulo ${Z2.d} × reszta + przyrost modulo ${Z2.d}) modulo ${Z2.d} = (${A16} × reszta + ${C16}) modulo ${Z2.d}`,
    `Warunki z lekcji 4.4: przyrost ${C16} jest nieparzysty, a ${A16} − 1 = ${A16 - 1} dzieli się przez 4. Okres jest pełny: ${fmtInt(Z2_ANSWER)}.`,
  ],
  explanation: `Reszta z ${Z2.d} jest małym generatorem na zegarze ${Z2.d} i spełnia warunki pełnego okresu, więc obiega wszystkie ${fmtCount(Z2.d, 'stanowisko', 'stanowiska', 'stanowisk')} i wraca. Okres całego generatora (${fmtInt(Z2_PARAMS.modulus)}) nie ma tu nic do rzeczy.`,
  demo: ringDemo,
  samples: { correct: String(Z2_ANSWER), wrong: '8' },
};

// ───────────────────────────── zadanie 3: manipulacja ─────────────────────────────

interface TableState {
  n: number;
}

const tableScene = (n: number): SceneSpec => {
  const zones = zonesOf(MAIN, 'reszta', n, GEN.modulus);
  const pairs = pairCounts(zones, n);
  const st = pairStats(pairs, n);
  const pitch = Math.min(1.15, 9.6 / n);
  const x0 = n === ZONE_N ? -8 : -9.2;
  const piece = pairGrid({
      id: 'a',
      x0,
      yTop: 4.9,
      pitch,
      n,
      pairs,
      pairMax: Math.max(1, ...pairs),
      hist: [],
      histMax: 1,
      histH: 0,
      title: `strefa = stan % ${fmtInt(n)}, ${fmtInt(BOTS)} botów`,
      rowHeaders: true,
      withHist: false,
  });
  piece.labels.push(
    ...legend(
      [
        { text: `puste komórki: ${fmtInt(st.empty)} z ${fmtInt(n * n)}`, color: st.empty === 0 ? 'blue' : 'orange' },
        { text: `parzysta → parzysta: ${fmtInt(st.evenEven)} z ${fmtInt(st.pairs)}`, color: st.evenEven === 0 ? 'orange' : 'blue' },
      ],
      x0 + n * pitch + 0.8,
      4.4,
    ),
  );
  return compose(piece, 'Wiersz to strefa bota, kolumna — strefa następnego bota, słupek — liczba takich par. Pomarańczowy obrys: komórka bez ani jednej pary.', CAM_SMALL);
};

const tableDemo: Demo<TableState> = {
  params: [{ id: 'n', label: 'Liczba stref n', kind: 'slider', default: 6, min: Z3.min, max: Z3.max, step: 1, format: (v) => fmtInt(v) }],
  intro: `Przesuwaj suwak liczby stref od ${fmtInt(Z3.min)} do ${fmtInt(Z3.max)}. Strefa to reszta stanu z dzielenia przez n, generator z normy C, ${fmtInt(BOTS)} botów.`,
  init: (env) => ({ n: typeof env.params.n === 'number' ? Math.min(Z3.max, Math.max(Z3.min, Math.round(env.params.n))) : 6 }),
  view: (s) => tableScene(s.n),
};

const z3: ManipulationTask = {
  kind: 'manipulacja',
  id: '4.6-z3',
  title: 'Największe n bez pustej komórki',
  prompt: `Liczba stref n może wynosić od ${fmtInt(Z3.min)} do ${fmtInt(Z3.max)}. Strefa to \`stan % n\`, generator z normy C, ${fmtInt(BOTS)} botów. **Ustaw największe n, przy którym tabela par kolejnych stref nie ma żadnej pustej komórki.**`,
  demo: tableDemo,
  check(state) {
    const n = (state as TableState).n;
    const empty = emptyAt(n);
    const text = `n = ${fmtInt(n)}: pustych komórek ${fmtInt(empty)} z ${fmtInt(n * n)}.`;
    if (empty > 0) return { ok: false, status: text };
    if (n < Z3_ANSWER) return { ok: false, status: `${text} Jest jeszcze większe n bez pustych komórek.` };
    return { ok: true, status: `${text} Większe n ma już puste komórki.` };
  },
  hints: [
    'Puste komórki pojawiają się zawsze przy tych samych n. Czym te n różnią się od pozostałych?',
    'Przy n parzystym reszta z n zdradza parzystość stanu, a ta skacze z każdym krokiem.',
    `Największa liczba nieparzysta do ${fmtInt(Z3.max)} to ${fmtInt(Z3_ANSWER)}: pustych komórek ${fmtInt(emptyAt(Z3_ANSWER))}, najmniej par w jednej komórce ${fmtInt(Z3_MIN_CELL)}. Przy ${fmtInt(Z3.max)} pustych jest ${fmtInt(emptyAt(Z3.max))}.`,
  ],
  explanation: `Przy parzystym n reszta z n niesie parzystość stanu, a ta zmienia się z każdym krokiem, więc część par nigdy nie wystąpi. Przy nieparzystym n parzystość nie przechodzi na strefę i wszystkie komórki są pełne. Największe nieparzyste n w zakresie to ${fmtInt(Z3_ANSWER)}.`,
  samples: { correct: { n: Z3_ANSWER }, wrong: { n: 6 } },
};

// ───────────────────────────── zadanie 4: wybór ─────────────────────────────

const z4: ChoiceTask = {
  kind: 'wybor',
  id: '4.6-z4',
  title: 'Strefa bez rytmu parzystości',
  multiple: true,
  prompt: 'Które sposoby wyznaczania strefy dają ciąg, w którym parzystość kolejnych stref nie układa się w krótki, powtarzający się rytm? Zaznacz wszystkie.',
  options: [
    {
      id: 'a',
      text: `\`stan % 6\` z generatora o zakresie ${fmtInt(GEN.modulus)} (norma C)`,
      correct: false,
      why: 'Kusi, bo histogram jest równy. Ale 6 jest parzyste i dziedziczy parzystość stanu, a ta skacze z każdym krokiem.',
    },
    {
      id: 'b',
      text: `część całkowita z (\`stan × 6 / ${fmtInt(GEN.modulus)}\`) z tego samego generatora`,
      correct: true,
      why: 'Poprawne. Bierzemy górną część stanu, a w niej nie ma krótkiego rytmu.',
    },
    {
      id: 'c',
      text: `\`stan % 2\` z generatora minstd (zakres ${fmtInt(2 ** 31 - 1)})`,
      correct: true,
      why: 'Poprawne, choć kusi odpowiedź „nie”, bo to też generator liniowy kongruencyjny, i to na samej parzystości. Zakres 2^31 − 1 jest liczbą pierwszą, nie potęgą dwójki, więc reszta z 2 nie tworzy własnego małego zegara.',
    },
    {
      id: 'd',
      text: `\`stan % 10\` z generatora o zakresie ${fmtInt(Z2_PARAMS.modulus)} (Numerical Recipes)`,
      correct: false,
      why: 'Kusi, bo 10 to „okrągła” liczba. Ale jest parzysta, a zakres 2^32 dzieli się przez 2, więc parzystość stref skacze z każdym krokiem.',
    },
    {
      id: 'e',
      text: `\`(stan / 2) % 6\` (część całkowita z dzielenia przez 2) z generatora o zakresie ${fmtInt(GEN.modulus)}`,
      correct: false,
      why: 'Kusi, bo najniższy, zepsuty bit jest odcięty. Ale następny bit ma okres 4, więc parzystość stref układa się w rytm co 4 boty.',
    },
  ],
  hints: [
    'Dla każdego sposobu zapytaj: skąd bierze się parzystość strefy i czy ma ona krótki okres?',
    'Reszta z liczby parzystej przenosi parzystość stanu. Pytanie, czy parzystość stanu ma krótki okres, zależy od zakresu generatora i od tego, który bit stanu wchodzi do przepisu.',
    'Rytm mają (a), (d) i (e): w (a) i (d) parzystość skacze co krok, w (e) ma okres 4. Bez rytmu są (b), bo bierze górną część, i (c), bo zakres minstd nie jest potęgą dwójki.',
  ],
  explanation: 'Rytm w strefach pochodzi z niskich bitów generatora o zakresie będącym potęgą dwójki. Górna część stanu i generator o zakresie pierwszym tej wady nie mają.',
  samples: { correct: ['b', 'c'], wrong: ['a'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];

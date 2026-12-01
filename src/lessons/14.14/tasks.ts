import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, FindErrorTask, ManipulationTask, NumericTask, OrderTask, Readout, Task } from '../../engine/types';
import { DEFAULT_OPTS, GRID, lassoShrink, ridgeShrink, studyOf, type Study } from './model';
import { WIDE_CV, fLam, fLoss, pathScene } from './scene';

// ── z1: kolejność wypadania (klucz: ziarno domyślne, sprawdza go test) ──
const z1: OrderTask = {
  kind: 'kolejnosc', id: '14.14-z1', title: 'Kto wypada pierwszy',
  prompt: `Ułóż w kolejności wypadania przy rosnącej karze lasso (pierwsza na liście wypada przy najmniejszej karze): **minuty w Arenie** (bliźniak meczów w Arenie, korelacja ${fmtFixed(DEFAULT_OPTS.rho, 2)}), **minuty w Holu** (bez wpływu na odejście), **płacący** (silny wpływ, ale tylko ${fmtPct(DEFAULT_OPTS.payer, 1)} graczy) i **długość sesji** (silny wpływ, każdy gracz ma inną wartość). W tej próbie lasso z pary minuty i mecze w Arenie trzyma dłużej mecze w Arenie.`,
  items: [
    { id: 'arena', text: 'minuty w Arenie (bliźniak meczów w Arenie)', why: 'Dopóki w modelu są mecze w Arenie, minuty nic nie dodają: to druga wersja tej samej informacji. W innej próbie role mogą się odwrócić i wtedy pierwsze wypadną mecze.' },
    { id: 'hol', text: 'minuty w Holu (bez wpływu)', why: 'To czysty szum. Nie ma czego dodać do pozostałych cech, więc wypada zaraz po kopii.' },
    { id: 'platacy', text: 'płacący (silny wpływ, mało graczy)', why: 'Bycie płacącym zmienia dużo, ale płacących jest mało, więc kolumna 0/1 ma małe odchylenie i jej współczynnik na jedno odchylenie jest mały. Wypada przed długością sesji.' },
    { id: 'sesja', text: 'długość sesji', why: 'Każdy gracz ma inną wartość, a wpływ jest wyraźny: niesie najwięcej informacji, więc wypada ostatnia.' },
  ],
  hints: [
    'Lasso pyta o każdą cechę: ile ona dodaje do pozostałych?',
    'Kopia innej cechy i cecha bez wpływu dodają najmniej. Cecha 0/1, którą ma kilka procent graczy, ma małe odchylenie, więc jej wpływ na jedno odchylenie jest mały, nawet jeśli bycie płacącym zmienia dużo.',
    'Najpierw wypadają słabsza kopia i szum (ich wzajemna kolejność zależy od losowania, tu: minuty w Arenie, bo lasso trzyma dłużej mecze, potem minuty w Holu), potem rzadka cecha 0/1 (płacący), na końcu cecha, która różni wszystkich graczy (długość sesji).',
  ],
  explanation: 'Przy rosnącej karze lasso wyrzuca najpierw to, co nic nie dodaje (kopię i szum), potem to, co dodaje mało mimo dużego wpływu (rzadkich płacących), a zostawia najdłużej cechę z największą ilością informacji. „Wyrzucony” znaczy „mało wnosi w tej próbie”, a nie „nie działa”.',
  samples: { correct: ['arena', 'hol', 'platacy', 'sesja'], wrong: ['sesja', 'platacy', 'hol', 'arena'] },
};

// ── z2, z3: rachunek na jednej cesze ──
const B_Z = 0.35, LAM_Z = 0.15;
const f3 = (x: number): string => fmtNum(x, 3);
const z2: NumericTask = {
  kind: 'liczbowe', id: '14.14-z2', title: 'Współczynnik z lasso',
  prompt: `Jedna wystandaryzowana cecha, regresja liniowa, współczynnik bez kary ${fmtNum(B_Z)}. Ile wyniesie ten współczynnik z karą **lasso** przy λ = ${fmtNum(LAM_Z)}?`,
  answer: lassoShrink(B_Z, LAM_Z), tolerance: 0.005, answerText: f3(lassoShrink(B_Z, LAM_Z)),
  mistakes: [
    { value: ridgeShrink(B_Z, LAM_Z), message: 'To dzielenie przez (1 + kara), czyli kara grzbietowa. Lasso nie dzieli, tylko odejmuje.' },
    { value: 0, message: 'Kara większa od zera nie zeruje wszystkiego: lasso zeruje tylko współczynniki, których wielkość jest nie większa niż kara. Porównaj wielkość współczynnika z karą.' },
  ],
  hints: ['Lasso odejmuje, grzbietowa dzieli.', `Od wielkości współczynnika, czyli |${fmtNum(B_Z)}|, odejmujemy karę. Gdyby wyszło poniżej zera, wynik to 0.`, `współczynnik z karą = ${fmtNum(B_Z)} − ${fmtNum(LAM_Z)} = ${f3(lassoShrink(B_Z, LAM_Z))}`],
  solution: [`współczynnik z karą = znak × większe z (|współczynnik| − kara, 0) = większe z (${fmtNum(B_Z)} − ${fmtNum(LAM_Z)}, 0) = ${f3(lassoShrink(B_Z, LAM_Z))}`],
  explanation: 'Współczynnik jest większy od kary, więc lasso tylko go skraca o wartość kary. Gdyby był mniejszy, spadłby do zera.',
  samples: { correct: f3(lassoShrink(B_Z, LAM_Z)), wrong: f3(ridgeShrink(B_Z, LAM_Z)) },
};
const z3: NumericTask = {
  kind: 'liczbowe', id: '14.14-z3', title: 'Współczynnik z karą grzbietową',
  prompt: `Ta sama cecha: współczynnik bez kary ${fmtNum(B_Z)}. Ile wyniesie z karą **grzbietową** przy λ = ${fmtNum(LAM_Z)}? Podaj wynik z dokładnością do trzech miejsc po przecinku.`,
  answer: ridgeShrink(B_Z, LAM_Z), tolerance: 0.005, answerText: f3(ridgeShrink(B_Z, LAM_Z)),
  mistakes: [
    { value: lassoShrink(B_Z, LAM_Z), message: 'To odejmowanie kary, czyli lasso. Kara grzbietowa dzieli współczynnik przez (1 + kara).' },
    { value: B_Z, tolerance: 0.004, message: 'Tak wyglądałby współczynnik bez kary. Kara grzbietowa go zmniejsza, tylko inaczej niż odejmowanie.' },
  ],
  hints: ['Grzbietowa dzieli, lasso odejmuje.', 'Dzielimy przez jeden plus kara.', `współczynnik z karą = ${fmtNum(B_Z)} / (1 + ${fmtNum(LAM_Z)}) = ${fmtNum(B_Z)} / ${fmtNum(1 + LAM_Z)} = ${f3(ridgeShrink(B_Z, LAM_Z))}`],
  solution: [`współczynnik z karą = współczynnik / (1 + kara) = ${fmtNum(B_Z)} / ${fmtNum(1 + LAM_Z)} = ${f3(ridgeShrink(B_Z, LAM_Z))}`],
  explanation: 'Kara grzbietowa dzieli przez liczbę większą od 1: współczynnik się zmniejsza, ale nie dochodzi do zera, jak by nie rosła kara.',
  samples: { correct: f3(ridgeShrink(B_Z, LAM_Z)), wrong: f3(lassoShrink(B_Z, LAM_Z)) },
};

// ── z4: manipulacja ──
export const TARGET = 4;
/** Numery kar na siatce, przy których lasso zostawia dokładnie TARGET cech, i najmniejszy błąd walidacji wśród nich. */
export function fourFeature(s: Study): { idx: number[]; best: number; bestIdx: number[] } {
  const rows = s.cv('lasso').rows, idx = s.lasso.map((p, k) => (p.nonzero === TARGET ? k : -1)).filter((k) => k >= 0);
  const best = idx.length ? Math.min(...idx.map((k) => rows[k].mean)) : NaN;
  return { idx, best, bestIdx: idx.filter((k) => rows[k].mean === best) };
}
const manipDemo: Demo<{ key: string }> = {
  params: [{ id: 'kara', label: 'kara', kind: 'slider', default: 10, min: 0, max: GRID - 1, step: 1, format: (v) => `${fmtNum(Math.pow(1e-3, v / (GRID - 1)), 3)} × λmax` }],
  init: (env) => ({ key: String(env.params.kara) }),
  view: (_d, env) => {
    const s = studyOf(env);
    return pathScene({ study: s, layout: WIDE_CV, penalty: 'lasso', idx: Number(env.params.kara), reveal: GRID - 1, cv: s.cv('lasso'), caption: 'Ścieżka lasso i błąd walidacji. Pionowa linia pokazuje wybraną karę.' });
  },
  readouts: (_d, env): Readout[] => {
    const s = studyOf(env), idx = Number(env.params.kara), row = s.cv('lasso').rows[idx];
    return [
      { label: 'cechy w modelu', text: `${fmtInt(s.lasso[idx].nonzero)} z ${fmtInt(s.data.ids.length)}`, value: s.lasso[idx].nonzero, strong: true },
      { label: 'kara λ', text: fLam(s.lasso[idx].lambda), value: s.lasso[idx].lambda },
      { label: 'błąd walidacji', text: fLoss(row.mean), value: row.mean, tag: 'cv' },
    ];
  },
};
const z4: ManipulationTask = {
  kind: 'manipulacja', id: '14.14-z4', title: 'Cztery cechy i najmniejszy błąd',
  prompt: `Ustaw suwak „kara” tak, żeby w modelu lasso zostały dokładnie ${fmtCount(TARGET, 'cecha', 'cechy', 'cech')}, a błąd walidacji był najmniejszy ze wszystkich modeli z ${fmtCount(TARGET, 'cechą', 'cechami', 'cechami')}.`,
  demo: manipDemo,
  check: (_d, env) => {
    const s = studyOf(env), idx = Number(env.params.kara), k = s.lasso[idx].nonzero, row = s.cv('lasso').rows[idx], f = fourFeature(s);
    if (k !== TARGET) return { ok: false, status: `Przy tej karze w modelu jest ${fmtCount(k, 'cecha', 'cechy', 'cech')}, a mają być ${fmtInt(TARGET)}.` };
    const ok = row.mean === f.best;
    return { ok, status: ok ? `${fmtCount(TARGET, 'cecha', 'cechy', 'cech')} i błąd walidacji ${fLoss(row.mean)}: to najmniejszy błąd wśród modeli z ${fmtCount(TARGET, 'cechą', 'cechami', 'cechami')}.`
      : `${fmtCount(TARGET, 'cecha', 'cechy', 'cech')}, ale błąd ${fLoss(row.mean)} nie jest najmniejszy wśród modeli z ${fmtCount(TARGET, 'cechą', 'cechami', 'cechami')} (najmniejszy: ${fLoss(f.best)}).` };
  },
  hints: [
    'Liczba niezerowych współczynników zmienia się skokami. Najpierw znajdź kary, przy których zostają dokładnie tyle cech, ile trzeba.',
    'Cztery cechy zostają na całym odcinku kar, nie przy jednej wartości. Na tym odcinku porównaj błąd walidacji na dolnym wykresie.',
    'Przesuń suwak po wszystkich kolejnych karach z czterema cechami, odczytaj błąd walidacji przy każdej i wybierz najmniejszy. Właśnie ta kara spełnia warunek.',
  ],
  explanation: 'Na odcinku, na którym model ma cztery cechy, błąd walidacji zmienia się tylko o szum. Najlepszy punkt tego odcinka jest o mniej niż jeden błąd standardowy gorszy od najlepszego modelu w ogóle, więc cztery cechy kosztują niewiele jakości.',
  samples: { correct: { kara: 15 }, wrong: { kara: 0 } },
};

// ── z5: znajdź błąd ──
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.14-z5', title: 'Raport o modelu z karą',
  prompt: 'Przeczytaj raport analityka i zaznacz zdania, w których jest błąd w rozumowaniu.',
  context: 'Analityk dopasował do modelu odejść lasso i grzbietową i opisał, co zrobił.',
  segments: [
    { id: 's1', text: 'Przed dopasowaniem wystandaryzowaliśmy cechy.', isError: false, why: 'Dobrze: kara liczy wielkość współczynnika, więc cechy muszą mieć wspólną miarę.' },
    { id: 's2', text: 'Karę wybraliśmy tak, żeby błąd na danych uczących był najmniejszy.', isError: true, why: 'Na danych uczących najlepsza jest zawsze kara 0, bo każda kara pogarsza dopasowanie do nich. Do wyboru kary potrzebna jest walidacja krzyżowa, czyli błąd na danych odłożonych.' },
    { id: 's3', text: 'Lasso zostawiło „mecze w Arenie”, a wyrzuciło „minuty w Arenie”, więc liczy się liczba meczów, nie czas.', isError: true, why: 'Gdy dwie cechy są prawie kopiami (korelacja bliska 1), wybór jednej z nich jest prawie przypadkowy: inne ziarno albo inna próba odwróci go bez zmiany świata.' },
    { id: 's4', text: 'Grzbietowa dała wszystkim cechom niezerowe współczynniki, więc nie nadaje się do wyboru cech.', isError: false, why: 'Dobrze: grzbietowa tylko zmniejsza współczynniki i żadnego nie zeruje, więc cech nie wybiera. Nadaje się do zmniejszania szumu.' },
  ],
  correctReasoning: 'Cechy standaryzujemy przed dopasowaniem. Karę wybieramy walidacją krzyżową, na danych odłożonych, bo na uczących wygrywa zawsze kara 0. Przy dwóch prawie identycznych cechach wybór jednej z nich jest niemal przypadkowy, więc nie wynika z niego, która cecha „naprawdę” działa. Grzbietowa nie wybiera cech, tylko zmniejsza szum.',
  hints: [
    'Błędne są dwa zdania: jedno o tym, na jakich danych wybieramy karę, drugie o tym, co wolno wyczytać z wyboru jednej z dwóch podobnych cech.',
    'Sprawdź zdanie o wyborze kary: co się dzieje z błędem na danych uczących, gdy kara rośnie?',
    'Zdanie drugie jest błędne, bo na danych uczących wygrywa kara 0. Zdanie trzecie jest błędne, bo przy korelacji bliskiej 1 wybór jednej z kopii jest prawie przypadkowy.',
  ],
  explanation: 'Dwa błędy: kara wybrana na danych uczących (zawsze wyjdzie 0) i wniosek z wyboru jednej z dwóch prawie identycznych cech.',
  samples: { correct: ['s2', 's3'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];

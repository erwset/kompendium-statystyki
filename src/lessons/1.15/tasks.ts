/**
 * Lekcja 1.15 — zadania:
 *   1. manipulacja: dobierz szerokość wygładzania tak, żeby gęstość 3D miała dokładnie dwa skupiska,
 *   2. liczbowe: wysokość środka ciężkości przy innym podziale próbek,
 *   3. dobierz metodę: woksel 0,25 m, woksel 1 m czy dwa poziomy,
 *   4. znajdź błąd w notatce po analizie.
 * Liczby w treściach stałych pochodzą z przebiegu domyślnego (defaultCloud) albo ze stałych model.ts.
 */
import { fmtCountCase, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, LabelItem, Task } from '../../engine/types';
import {
  ARENA,
  BALCONY_CLUSTER,
  BALCONY_FLOOR,
  BW_DEFAULT,
  BW_VALUES,
  DIMS3,
  EYE,
  FLOOR_CLUSTER,
  N,
  PEAK_SHARE,
  STREAM_MAIN,
  T2,
  TYPICAL_BW,
  VOX_MAIN,
  VOX_SMALL,
  WEEK_N,
  bwIndex,
  bwRuns,
  clusterCurveHead,
  defaultCloud,
  density3,
  drawCloud,
  levels,
  peaks,
  t2Answer,
  t2Naive,
  trueCentroid,
  voxels,
} from './model';
import { CAM_MAIN, arenaLabels, buildScene, densityItems, label, m, peakItems, peakPoints3, pos3, probek, probekAvg, skupisk } from './scene';

const probkach = (n: number): string => fmtCountCase(n, 'próbce', 'próbkach');
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

// ───────────────────────────── 1. manipulacja: szerokość wygładzania ─────────────────────────────

export interface Z1State {
  bw: number;
  /** Liczba skupisk 3D od najmniejszej szerokości z BW_VALUES, aż skupisk przestanie przybywać (clusterCurveHead). */
  curve: number[];
  d3: Float64Array;
  peaks: number[];
}

const Z1_TARGET = 2;
const PIETRA = BALCONY_CLUSTER.center[1] - FLOOR_CLUSTER.center[1];

const z1Demo: Demo<Z1State> = {
  params: [{ id: 'bw', label: 'Szerokość wygładzania', kind: 'slider', default: BW_VALUES[BW_VALUES.length - 1], min: BW_VALUES[0], max: BW_VALUES[BW_VALUES.length - 1], step: 0.1, format: (v) => m(v) }],
  intro: `Skupisko to miejsce, w którym gęstość jest większa niż u wszystkich sąsiadów i przekracza ${fmtPct(PEAK_SHARE)} najwyższej.`,
  init(env) {
    const bw = num(env.params.bw, BW_DEFAULT);
    const pts = drawCloud(env.rng(STREAM_MAIN));
    const d3 = density3(pts, bw);
    return { bw, curve: clusterCurveHead(pts), d3, peaks: peaks(d3, DIMS3) };
  },
  view(s) {
    const labels: LabelItem[] = [
      label('liczba', [ARENA.min[0], ARENA.max[1] + 0.5, ARENA.min[2]], `szerokość ${m(s.bw)}: ${skupisk(s.peaks.length)}`, { anchor: 'left', style: 'value' }),
      ...arenaLabels(BALCONY_FLOOR).slice(0, 1),
    ];
    return buildScene({
      camera: CAM_MAIN,
      balcony: BALCONY_FLOOR,
      plateOpacity: 0.15,
      density: densityItems(s.d3),
      peaks: peakItems(peakPoints3(s.peaks)),
      labels,
      caption: 'Gęstość 3D: półprzezroczyste klocki tam, gdzie gęstość jest duża. Pomarańczowe kulki to skupiska.',
    });
  },
};

/** Status manipulacji: liczba skupisk przy bieżącej szerokości i kierunek, w którym leży „dokładnie dwa”. */
export function z1Check(s: Z1State): { ok: boolean; status: string } {
  const k = bwIndex(s.bw);
  // Krzywa kończy się, gdy skupisk już nie przybywa; dalej liczba skupisk z bieżącej gęstości.
  const count = k < s.curve.length ? s.curve[k] : s.peaks.length;
  const head = `Szerokość ${m(s.bw)}: **${skupisk(count)}**`;
  if (count === Z1_TARGET) return { ok: true, status: `${head}. Podłoga przy wejściu i balkon są osobno, a szum się nie przebija.` };
  const runs = bwRuns(s.curve, Z1_TARGET);
  const tenth = Math.round(s.bw * 10);
  const above = runs.some(([, hi]) => hi > tenth);
  const below = runs.some(([lo]) => lo < tenth);
  if (runs.length === 0) return { ok: false, status: `${head}. Przy tych próbkach dokładnie dwóch skupisk nie ma przy żadnej szerokości — zmień ziarno.` };
  const why = count > Z1_TARGET ? 'Za dużo: część skupisk to szum pojedynczych próbek.' : 'Za mało: dzwonki są tak szerokie, że piętra zlały się w jedno.';
  const where = above && below ? 'Dwa skupiska wychodzą i przy większej, i przy mniejszej szerokości.' : above ? 'Zwiększ szerokość.' : 'Zmniejsz szerokość.';
  return { ok: false, status: `${head}. ${why} ${where}` };
}

// ───────────────────────────── stałe z przebiegu domyślnego ─────────────────────────────

const CLOUD = defaultCloud();
const V_SMALL = voxels(CLOUD, VOX_SMALL);
const V_MAIN = voxels(CLOUD, VOX_MAIN);
const V_WEEK = voxels(defaultCloud(WEEK_N), VOX_SMALL);
const LV = levels(CLOUD);
const perSmall = N / V_SMALL.occupied;
const perMain = N / V_MAIN.occupied;
const perWeek = WEEK_N / V_WEEK.occupied;
const C_TRUE = trueCentroid();

// ───────────────────────────── 2. liczbowe ─────────────────────────────

const T2_N = T2.floor + T2.balcony;
const T2_EYES_B = BALCONY_CLUSTER.center[1];
const T2_SUM_A = T2.floor * EYE;
const T2_SUM_B = T2.balcony * T2_EYES_B;

export const tasks: Task[] = [
  {
    kind: 'manipulacja',
    id: '1.15-z1',
    title: 'Dobierz szerokość wygładzania',
    prompt: `Scena z kroku z gęstością 3D. **Ustaw szerokość wygładzania tak, żeby mapa 3D pokazała dokładnie dwa skupiska** — bez skupisk z szumu i bez zlania pięter.`,
    demo: z1Demo,
    hints: [
      'Zacznij od największej szerokości i zmniejszaj ją krok po kroku. Patrz, kiedy z jednej plamy robią się dwie.',
      `Przy jakiej szerokości balkon oddziela się od podłogi? Piętra dzieli ${m(PIETRA, 0)} w pionie. Dzwonek szerszy niż mniej więcej połowa tego odstępu łączy je w jedno.`,
      `Górna granica: połowa odstępu pięter, ${m(PIETRA, 0)} / 2 = ${m(PIETRA / 2)}; powyżej skupiska zlewają się w jedno. Dolna granica: odstęp między sąsiednimi próbkami w skupisku — dzwonki węższe niż on zostawiają osobne górki przy pojedynczych próbkach. Zwykle dwa skupiska wychodzą przy szerokościach od ok. ${m(TYPICAL_BW[0])} do ${m(TYPICAL_BW[1])}; ustaw na przykład ${m(BW_DEFAULT)}.`,
    ],
    explanation: `Szerokość wygładzania ma leżeć między dwiema odległościami. Musi być większa niż odstęp między sąsiednimi próbkami, bo inaczej każda samotna próbka robi własną górkę. Musi być mniejsza niż mniej więcej połowa odległości między tym, co chcesz rozróżnić — tu ${m(PIETRA, 0)} między podłogą a balkonem — bo inaczej dzwonki z obu pięter zachodzą na siebie i robią jedną górę. Dokładne granice zależą od próbek, dlatego przy innym ziarnie przesuwają się o kilka dziesiątych metra.`,
    check: (state) => z1Check(state as Z1State),
    samples: { correct: { bw: BW_DEFAULT }, wrong: { bw: BW_VALUES[BW_VALUES.length - 1] } },
  },
  {
    kind: 'liczbowe',
    id: '1.15-z2',
    title: 'Środek ciężkości innego popołudnia',
    prompt: `Inne popołudnie w Arenie: ${probek(T2.floor)} z podłogi (oczy na wysokości ${m(EYE)}) i ${probek(T2.balcony)} z balkonu (oczy na wysokości ${m(T2_EYES_B)}).\n\n**Na jakiej wysokości jest środek ciężkości?** Podaj w metrach.`,
    answer: t2Answer(),
    tolerance: 0.02,
    unit: 'm',
    answerText: m(t2Answer()),
    mistakes: [
      { value: t2Naive(), message: 'To zwykła średnia dwóch wysokości. Ale skupiska mają różną liczbę próbek: każda próbka liczy się osobno, więc większe skupisko ciągnie wynik do siebie.' },
      { value: EYE, message: 'To wysokość większego skupiska. Pytanie jest o średnią wszystkich próbek, a próbki z balkonu też do niej wchodzą.' },
    ],
    solution: [
      'wysokość środka ciężkości = suma wysokości wszystkich próbek / liczba próbek',
      `suma wysokości na podłodze = ${fmtInt(T2.floor)} × ${fmtNum(EYE)} = ${fmtInt(T2_SUM_A)}`,
      `suma wysokości na balkonie = ${fmtInt(T2.balcony)} × ${fmtNum(T2_EYES_B)} = ${fmtInt(T2_SUM_B)}`,
      `wysokość = (${fmtInt(T2_SUM_A)} + ${fmtInt(T2_SUM_B)}) / ${fmtInt(T2_N)} = ${fmtInt(T2_SUM_A + T2_SUM_B)} / ${fmtInt(T2_N)} = ${fmtNum(t2Answer())} m`,
    ],
    hints: [
      'Średnia wysokość = suma wysokości wszystkich próbek / liczba próbek. Próbki w jednym skupisku mają tę samą wysokość oczu.',
      `Sumę policz skupiskami: ${fmtInt(T2.floor)} × ${fmtNum(EYE)} = ${fmtInt(T2_SUM_A)} i ${fmtInt(T2.balcony)} × ${fmtNum(T2_EYES_B)} = ${fmtInt(T2_SUM_B)}. Na co ją podzielić?`,
      `suma = ${fmtInt(T2_SUM_A)} + ${fmtInt(T2_SUM_B)} = ${fmtInt(T2_SUM_A + T2_SUM_B)}; liczba próbek = ${fmtInt(T2.floor)} + ${fmtInt(T2.balcony)} = ${fmtInt(T2_N)}; wysokość = ${fmtInt(T2_SUM_A + T2_SUM_B)} / ${fmtInt(T2_N)} = ${fmtNum(t2Answer())} m. Na tej wysokości nikt nie ma oczu.`,
    ],
    explanation: `Środek ciężkości leży ${m(t2Answer() - EYE)} nad oczami graczy z podłogi i ${m(T2_EYES_B - t2Answer())} pod oczami graczy z balkonu — bliżej podłogi, bo tam jest ${krotnie(T2.floor / T2.balcony)} więcej próbek. To dalej punkt w powietrzu, w którym nikt nie stoi.`,
    samples: { correct: fmtNum(t2Answer()), wrong: fmtNum(t2Naive()) },
  },
  {
    kind: 'dobierz-metode',
    id: '1.15-z3',
    title: 'Jaki opis do jakiego pytania',
    prompt: '**Do każdego pytania dobierz opis danych.** Liczy się i pytanie, i liczba próbek.',
    options: [
      { id: 'w025', label: `woksel ${m(VOX_SMALL, 2)}` },
      { id: 'w1', label: `woksel ${m(VOX_MAIN, 0)}` },
      { id: 'poziomy', label: 'dwa poziomy (podłoga i balkon) bez wokseli' },
    ],
    scenarios: [
      {
        id: 'rog',
        text: `„W którym rogu Areny gromadzą się gracze?” — ${probek(N)} z jednego popołudnia.`,
        correct: 'w1',
        why: `Przy boku ${m(VOX_MAIN, 0)} zajętych jest ${fmtInt(V_MAIN.occupied)} wokseli, średnio ${probekAvg(perMain)} na zajęty — mapa pokazuje skupiska. Przy ${m(VOX_SMALL, 2)} wychodzi średnio ${probekAvg(perSmall)} na zajęty woksel, a ${fmtPct(V_SMALL.singles / V_SMALL.occupied)} zajętych ma jedną próbkę: szum. Róg Areny jest dużo większy niż ${m(VOX_MAIN, 0)}, więc drobniejszy woksel nic nie daje.`,
      },
      {
        id: 'pulpit',
        text: `„Czy gracze zatrzymują się przy pulpicie eksponatu szerokim na ${m(0.5, 1)}?” — ${probek(WEEK_N)} z tygodnia.`,
        correct: 'w025',
        why: `Szczegół jest mniejszy niż ${m(VOX_MAIN, 0)}, więc woksel ${m(VOX_MAIN, 0)} zlałby pulpit z otoczeniem. Przy ${probkach(WEEK_N)} woksel ${m(VOX_SMALL, 2)} ma średnio ${probekAvg(perWeek)} na zajęty (${krotnie(WEEK_N / N)} więcej próbek niż z jednego popołudnia) — dość, żeby odróżnić miejsce postoju od przypadku.`,
      },
      {
        id: 'balkon',
        text: '„Jaki odsetek czasu gracze spędzają na balkonie?”',
        correct: 'poziomy',
        why: `Pytanie dotyczy podziału na piętra, a nie mapy. Wystarczy policzyć próbki powyżej podłogi balkonu (${m(BALCONY_FLOOR, 0)}) i poniżej: w danych z lekcji ${fmtInt(LV.nHigh)} i ${fmtInt(LV.n - LV.nHigh)}, czyli setki próbek na każdy poziom, a nie kilka na woksel.`,
      },
    ],
    hints: [
      'Przy każdym pytaniu zapytaj: jak mały szczegół muszę zobaczyć i ile próbek wypadnie na jeden woksel?',
      `Z jednego popołudnia woksel ${m(VOX_SMALL, 2)} dostaje średnio mniej niż dwie próbki; z tygodnia — sto razy więcej. Pytanie o balkon nie potrzebuje mapy w ogóle.`,
      `Róg Areny przy ${probkach(N)}: woksel ${m(VOX_MAIN, 0)} (średnio ${probekAvg(perMain)} na zajęty, a przy ${m(VOX_SMALL, 2)} tylko ${fmtNum(perSmall, 1)}). Pulpit ${m(0.5, 1)} przy ${probkach(WEEK_N)}: woksel ${m(VOX_SMALL, 2)} (średnio ${probekAvg(perWeek)} na zajęty). Odsetek czasu na balkonie: dwa poziomy — próbki powyżej i poniżej ${m(BALCONY_FLOOR, 0)}.`,
    ],
    explanation: 'Rozmiar woksela dobiera się do dwóch rzeczy naraz: do najmniejszego szczegółu, który chcesz zobaczyć, i do liczby próbek, która ma na niego wypaść. Gdy pytanie dotyczy tylko podziału na kilka obszarów, mapa nie jest potrzebna — wystarczy policzyć próbki w każdym obszarze.',
    samples: { correct: { rog: 'w1', pulpit: 'w025', balkon: 'poziomy' }, wrong: { rog: 'w025', pulpit: 'w1', balkon: 'poziomy' } },
  },
  {
    kind: 'znajdz-blad',
    id: '1.15-z4',
    title: 'Notatka dla projektanta',
    prompt: 'Analityk napisał notatkę po analizie próbek z Areny. **Zaznacz każdy fragment, w którym rozumowanie się psuje.**',
    context: `${probek(N)} pozycji oczu (x, y, z) z jednego popołudnia. Gracze stoją na podłodze przy wylocie Tunelu albo na balkonie widokowym nad wejściem, ${m(PIETRA, 0)} wyżej.`,
    segments: [
      {
        id: 's1',
        text: `Średnia pozycja graczy to ${pos3(C_TRUE, 1)}, więc tam postawimy eksponat.`,
        isError: true,
        why: `Wysokość ${m(C_TRUE[1])} to punkt w powietrzu: ${m(C_TRUE[1] - EYE)} nad oczami graczy z podłogi i ${m(T2_EYES_B - C_TRUE[1])} pod oczami graczy z balkonu. W średniej pozycji nikt nie stoi.`,
      },
      {
        id: 's2',
        text: 'Mapa ciepła z góry pokazuje jedno skupisko przy wejściu, więc balkon jest pusty.',
        isError: true,
        why: 'Balkon leży nad wejściem. Mapa z góry pomija wysokość i sumuje piętra, więc oba skupiska zlewają się w jedną plamę. Jedno skupisko z góry nie znaczy, że balkon jest pusty.',
      },
      { id: 's3', text: 'Najdłuższa oś elipsoidy rozrzutu biegnie od wejścia do balkonu.', isError: false, why: 'Tak: chmura jest najbardziej rozciągnięta wzdłuż linii łączącej oba skupiska.' },
      {
        id: 's4',
        text: `Woksele ${m(VOX_MAIN, 0)} mają średnio ${probekAvg(perMain)}, więc mapa nie jest szumem.`,
        isError: false,
        why: `Tak: ${fmtInt(N)} / ${fmtInt(V_MAIN.occupied)} zajętych = ${probekAvg(perMain)} na zajęty woksel — dość, żeby skupiska nie były przypadkiem.`,
      },
    ],
    correctReasoning: `Średnia pozycja ${pos3(C_TRUE, 1)} wypada między piętrami, w powietrzu. Mapa z góry sumuje piętra i pokazuje jedno skupisko. Opis 3D (woksele ${m(VOX_MAIN, 0)} albo gęstość 3D) pokazuje dwa miejsca: podłogę przy wejściu i balkon ${m(PIETRA, 0)} wyżej. Eksponat powinien być widoczny z obu.`,
    hints: [
      'Sprawdź wysokość średniej pozycji: kto ma oczy na tej wysokości?',
      'Obróć w myślach kamerę z widoku z góry na widok z boku. Gdzie jest balkon względem wejścia?',
      `Pełne rozumowanie: gracze stoją na dwóch piętrach, ${m(EYE)} i ${m(T2_EYES_B)} nad podłogą. Średnia wysokość ${m(C_TRUE[1])} wypada między nimi, więc pierwszy fragment jest błędny. Mapa z góry kładzie balkon na wejście, więc drugi fragment też. Oś elipsoidy i średnio ${probekAvg(perMain)} na woksel ${m(VOX_MAIN, 0)} — w porządku.`,
    ],
    explanation: 'Dwa błędy z tej lekcji: średnia pozycja wzięta za miejsce, w którym ktoś stoi, i mapa z góry wzięta za całą prawdę o przestrzeni. Wysokość to osobna kolumna danych.',
    samples: { correct: ['s1', 's2'], wrong: ['s1'] },
  },
];


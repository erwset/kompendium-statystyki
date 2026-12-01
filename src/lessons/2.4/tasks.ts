/**
 * Lekcja 2.4 — pięć zadań z rozdz. 4.2 planu:
 *   1 liczbowe (dwa etapy: obie szanse warunkowe z tabeli 2×2 — opakowane w studium, bo zadanie
 *     liczbowe przyjmuje jedną liczbę), 2 manipulacja (niezależność), 3 manipulacja (80% awarii na
 *     mocnym, a słaby 3 razy gorszy), 4 znajdź błąd (Arena „powoduje” powroty), 5 liczbowe (lejek).
 * Liczby zadań 1 i 4 pochodzą z tabeli sesji ze src/world (tryb dokładny), liczby zadań 3 i 5 — ze stałych model.ts.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, plural } from '../../engine/format';
import type { Demo, LiveFormula, Readout, Task } from '../../engine/types';
import { CRASH_CHANCE, HARDWARE_SHARES_TWO } from '../../world';
import { BASE, CHANCE_STEP, SHARE_SLIDER, Z2_STRONG_MAX, Z3, Z5, Z5_SESSIONS, countsOf, drawWorld, independentCounts, twoClassConfig, z3Check, z3ExactWeakShare, z3Solutions, type World } from './model';
import { crashBar, flatCamera, flatHardwareSquare, krotnie, p3, pct, sesji } from './scene';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);
const shr = (label: string, value: number, tag?: string) => ({ label, value, text: p3(value), ...(tag ? { tag } : {}) });

// ───────────────────────────── zadanie 1: Arena i powroty ─────────────────────────────

const A = {
  n: BASE.n,
  arena: BASE.arena,
  returned: BASE.returned,
  both: BASE.arenaReturned,
  arenaOnly: BASE.arena - BASE.arenaReturned,
  returnOnly: BASE.returned - BASE.arenaReturned,
  neither: BASE.n - BASE.arena - BASE.returned + BASE.arenaReturned,
};
const Z1A = A.both / A.arena;
const Z1B = A.both / A.returned;
const RETURN_NO_ARENA = A.returnOnly / (A.n - A.arena);
/** Czy powrót nie zależy od Areny (porównanie na liczbach całkowitych). */
const ARENA_INDEPENDENT = A.both * (A.n - A.arena) === A.returnOnly * A.arena;

/** „10 punktów procentowych”, „1 punkt procentowy”. */
function points(step: number): string {
  const k = Math.round(step * 100);
  return `${fmtInt(k)} ${plural(k, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')}`;
}

/**
 * Jednostka zadań 1 i 4: użytkownik. Tabela pochodzi z sesji generatora, więc w treści ustalamy raz,
 * że każdy użytkownik miał tego dnia jedną sesję — wtedy liczba użytkowników = liczba sesji.
 */
const uzytkownikow = (n: number): string => fmtCount(n, 'użytkownik', 'użytkowników', 'użytkowników');
const ARENA_WORLD = `Wczoraj do Stacji weszło ${uzytkownikow(A.n)}, każdy w jednej sesji.`;

const ARENA_TABLE =`**byli w Arenie i wrócili następnego dnia:** ${fmtInt(A.both)}\n**byli w Arenie, nie wrócili:** ${fmtInt(A.arenaOnly)}\n**nie byli w Arenie, wrócili:** ${fmtInt(A.returnOnly)}\n**nie byli w Arenie, nie wrócili:** ${fmtInt(A.neither)}`;

// ───────────────────────────── zadanie 2: niezależność ─────────────────────────────

export interface IndependenceState {
  weakShare: number;
  crashStrong: number;
  world: World;
}

/** Szansa awarii na słabym sprzęcie w zadaniu 2 — ustalona (prawda o świecie). */
const Z2_WEAK = CRASH_CHANCE[0];

const independenceDemo: Demo<IndependenceState> = {
  params: [
    { id: 'slaby', label: 'Udział słabego sprzętu', kind: 'slider', default: HARDWARE_SHARES_TWO[0], min: SHARE_SLIDER.min, max: SHARE_SLIDER.max, step: SHARE_SLIDER.step, format: (v) => pct(v) },
    { id: 'mocnyAwaria', label: 'Szansa awarii na mocnym sprzęcie', kind: 'slider', default: CRASH_CHANCE[2], min: 0, max: Z2_STRONG_MAX, step: CHANCE_STEP, format: (v) => pct(v) },
  ],
  intro: `${sesji(BASE.n)}. Szansa awarii na słabym sprzęcie jest ustalona: ${pct(Z2_WEAK)}. Słupek z prawej pokazuje, jak wszystkie awarie dzielą się między grupy.`,
  init(env) {
    const weakShare = num(env.params.slaby, HARDWARE_SHARES_TWO[0]);
    const crashStrong = num(env.params.mocnyAwaria, CRASH_CHANCE[2]);
    return { weakShare, crashStrong, world: drawWorld(env, twoClassConfig(weakShare, Z2_WEAK, crashStrong)) };
  },
  view(s) {
    const c = countsOf(s.world);
    const sq = flatHardwareSquare(c.weak / c.n, c.crashWeak / c.weak, c.crashStrong / c.strong, [`słaby: ${fmtInt(c.weak)}`, `mocny: ${fmtInt(c.strong)}`]);
    const bar = crashBar(c.crashWeak, c.crashStrong);
    return {
      camera: flatCamera(1.5, 16.6),
      actors: [...sq.actors, ...bar.actors, { kind: 'labels', id: 'podpisy', items: [...sq.labels, ...bar.labels] }],
      caption: 'Liczba przy pomarańczowym prostokącie: jego wysokość, czyli szansa awarii w tej grupie. Słupek z prawej: podział wszystkich awarii między grupy.',
    };
  },
  readouts(s): Readout[] {
    const c = countsOf(s.world);
    return [
      { label: 'słaby sprzęt: sesje z awarią / wszystkie', text: `${fmtInt(c.crashWeak)} / ${fmtInt(c.weak)}`, tag: 'awaria-slaby' },
      { label: 'mocny sprzęt: sesje z awarią / wszystkie', text: `${fmtInt(c.crashStrong)} / ${fmtInt(c.strong)}`, tag: 'awaria-mocny' },
    ];
  },
};

// ───────────────────────────── zadanie 3: 80% awarii na mocnym, słaby 3 razy gorszy ─────────────────────────────

export interface ShareState {
  /** Ustawienia w procentach (liczby całkowite). */
  weakPct: number;
  crashWeakPct: number;
  crashStrongPct: number;
}

const toPct = (v: unknown, fallback: number): number => Math.round(num(v, fallback) * 100);

/**
 * Napis liczby obok zakresu: zwykle z `digits` miejscami; gdy wartość leży POZA zakresem, a zaokrąglona
 * wyglądałaby jak jego brzeg — dokładamy miejsca, aż różnica będzie widać (status nie może przeczyć ocenie).
 */
export function vsBand(x: number, lo: number, hi: number, inside: boolean, fmt: (v: number, d: number) => string, digits: number): string {
  let d = digits;
  while (!inside && d < digits + 4 && (fmt(x, d) === fmt(lo, d) || fmt(x, d) === fmt(hi, d))) d += 1;
  return fmt(x, d);
}

const SHARE_LO = Z3.shareLoPct / 100;
const SHARE_HI = Z3.shareHiPct / 100;
const RATIO_LO = Z3.ratioLoTenths / 10;
const RATIO_HI = Z3.ratioHiTenths / 10;
const bandShare = `od ${fmtPct(SHARE_LO)} do ${fmtPct(SHARE_HI)}`;
const bandRatio = `od ${fmtNum(RATIO_LO, 1)} do ${fmtNum(RATIO_HI, 1)}`;

/** Napisy udziału i stosunku dokładnie w tej postaci, w jakiej stoją w statusie i na scenie. */
export function z3Texts(s: ShareState): { share: string; times: string } {
  const c = z3Check(s.weakPct, s.crashWeakPct, s.crashStrongPct);
  return {
    share: c.anyCrash ? vsBand(c.share, SHARE_LO, SHARE_HI, c.shareOk, (v, d) => fmtPct(v, d), 1) : '—',
    times: Number.isFinite(c.times) ? vsBand(c.times, RATIO_LO, RATIO_HI, c.ratioOk, (v, d) => fmtFixed(v, d), 2) : '—',
  };
}

const shareDemo: Demo<ShareState> = {
  params: [
    { id: 'slaby', label: 'Udział słabego sprzętu', kind: 'slider', default: HARDWARE_SHARES_TWO[0], min: Z3.weakMinPct / 100, max: Z3.weakMaxPct / 100, step: CHANCE_STEP, format: (v) => pct(v) },
    { id: 'awariaSlaby', label: 'Szansa awarii na słabym sprzęcie', kind: 'slider', default: CRASH_CHANCE[0], min: 0, max: 1, step: CHANCE_STEP, format: (v) => pct(v) },
    { id: 'awariaMocny', label: 'Szansa awarii na mocnym sprzęcie', kind: 'slider', default: CRASH_CHANCE[2], min: 0, max: Z3.strongMaxPct / 100, step: CHANCE_STEP, format: (v) => pct(v) },
  ],
  intro: 'Kwadrat jednostkowy świata dwóch klas sprzętu. Pole pomarańczowego prostokąta to szansa „awaria i ta grupa”. Słupek z prawej: jaka część wszystkich awarii przypada na każdą grupę.',
  init(env) {
    return {
      weakPct: toPct(env.params.slaby, HARDWARE_SHARES_TWO[0]),
      crashWeakPct: toPct(env.params.awariaSlaby, CRASH_CHANCE[0]),
      crashStrongPct: toPct(env.params.awariaMocny, CRASH_CHANCE[2]),
    };
  },
  view(s) {
    const w = s.weakPct / 100;
    const a = s.crashWeakPct / 100;
    const b = s.crashStrongPct / 100;
    const sq = flatHardwareSquare(w, a, b, ['słaby', 'mocny']);
    const t = z3Texts(s);
    const c = z3Check(s.weakPct, s.crashWeakPct, s.crashStrongPct);
    // podpis części mocnego sprzętu to dokładnie ten sam napis co w statusie zadania; część słabego ma tyle
    // samo miejsc po przecinku, żeby oba podpisy sumowały się do 100% („21,01%” + „78,99%”, a nie „21,0%”)
    const digits = (t.share.split(',')[1] ?? '').replace('%', '').length;
    const bar = crashBar(w * a, (1 - w) * b, (x) => fmtPct(x, 1), c.anyCrash ? { weak: fmtPct(1 - c.share, digits), strong: t.share } : undefined);
    return {
      camera: flatCamera(1.5, 16.6),
      actors: [...sq.actors, ...bar.actors, { kind: 'labels', id: 'podpisy', items: [...sq.labels, ...bar.labels] }],
      caption: `Liczba przy pomarańczowym prostokącie: jego wysokość, czyli szansa awarii w grupie. Cel: na mocny sprzęt przypada ${bandShare} wszystkich awarii, a stosunek szans awarii (słaby / mocny) leży ${bandRatio}.`,
    };
  },
  readouts(s): Readout[] {
    const c = z3Check(s.weakPct, s.crashWeakPct, s.crashStrongPct);
    const t = z3Texts(s);
    return [
      { label: 'jaka część awarii jest na mocnym sprzęcie', text: t.share, ...(c.anyCrash ? { value: c.share } : {}), tag: 'awaria-mocny', strong: true },
      { label: 'stosunek szans awarii: słaby / mocny', text: t.times, ...(Number.isFinite(c.times) ? { value: c.times } : {}), strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const w = s.weakPct / 100;
    const a = s.crashWeakPct / 100;
    const b = s.crashStrongPct / 100;
    const areaW = w * a;
    const areaS = (1 - w) * b;
    // wynik trzeciego wzoru: ten sam napis-zasada co w statusie (poza zakresem nie udaje jego brzegu)
    const c3 = z3Check(s.weakPct, s.crashWeakPct, s.crashStrongPct);
    const out: LiveFormula[] = [
      { result: { label: 'pole: szansa (awaria i mocny sprzęt)', value: areaS, text: fmtNum(areaS, 4), tag: 'awaria-mocny' }, expr: [shr('udział mocnego sprzętu', 1 - w, 'mocny'), '×', shr('szansa awarii na mocnym', b, 'awaria-mocny')] },
      { result: { label: 'pole: szansa (awaria i słaby sprzęt)', value: areaW, text: fmtNum(areaW, 4), tag: 'awaria-slaby' }, expr: [shr('udział słabego sprzętu', w, 'slaby'), '×', shr('szansa awarii na słabym', a, 'awaria-slaby')] },
    ];
    if (areaW + areaS > 0) {
      out.push({
        result: {
          label: 'jaka część awarii jest na mocnym sprzęcie',
          value: areaS / (areaW + areaS),
          text: vsBand(areaS / (areaW + areaS), SHARE_LO, SHARE_HI, c3.shareOk, (v, d) => fmtNum(v, d), 3),
          tag: 'awaria-mocny',
        },
        expr: [
          { label: 'pole mocnego', value: areaS, text: fmtNum(areaS, 4), tag: 'awaria-mocny' },
          '/',
          '(',
          { label: 'pole słabego', value: areaW, text: fmtNum(areaW, 4), tag: 'awaria-slaby' },
          '+',
          { label: 'pole mocnego', value: areaS, text: fmtNum(areaS, 4), tag: 'awaria-mocny' },
          ')',
        ],
        note: 'Część pomarańczowego pola, która leży w pasie mocnego sprzętu.',
      });
    }
    return out;
  },
};

const SOL = Z3.solution;
const solW = SOL.weakPct / 100;
const solA = SOL.crashWeakPct / 100;
const solB = SOL.crashStrongPct / 100;
const solAreaS = (1 - solW) * solB;
const solAreaW = solW * solA;
const solShare = solAreaS / (solAreaS + solAreaW);
const exactW = z3ExactWeakShare();
/** Najbliższe ustawienia suwaka wokół dokładnego rozwiązania (przy stosunku dokładnie 3). */
const wBelow = Math.floor(exactW * 100) / 100;
const wAbove = Math.ceil(exactW * 100) / 100;
const shareAt = (w: number): number => (1 - w) / (1 - w + Z3.ratio * w);
/** Ile razy pole mocnego ma być większe od pola słabego, żeby na mocnym było dokładnie sharePct awarii (80 / 20 = 4). */
const AREA_TIMES = Z3.sharePct / (100 - Z3.sharePct);
/** Po skróceniu szansy na mocnym: udział mocnego = AREA_TIMES × stosunek × udział słabego (4 × 3 = 12). */
const SHARE_TIMES = AREA_TIMES * Z3.ratio;
/** Czy dokładny cel (udział i stosunek naraz) leży na siatce suwaka udziału słabego sprzętu. */
const EXACT_ON_GRID = (() => {
  const k = exactW * 100;
  const r = Math.round(k);
  return Math.abs(k - r) < 1e-9 && r >= Z3.weakMinPct && r <= Z3.weakMaxPct;
})();
/** Ile ustawień suwaków spełnia oba warunki i jakie mają udziały słabego sprzętu — policzone przeglądem całej siatki. */
const SOLUTIONS = z3Solutions();
const SOLUTION_WEAK = [...new Set(SOLUTIONS.map((x) => x[0]))];
const SOLUTION_SUMMARY =
  SOLUTION_WEAK.length === 1
    ? `Liczba ustawień suwaków spełniających oba warunki: ${fmtInt(SOLUTIONS.length)}; we wszystkich udział słabego sprzętu wynosi ${pct(SOLUTION_WEAK[0] / 100)}.`
    : `Liczba ustawień suwaków spełniających oba warunki: ${fmtInt(SOLUTIONS.length)}; udział słabego sprzętu wynosi w nich od ${pct(Math.min(...SOLUTION_WEAK) / 100)} do ${pct(Math.max(...SOLUTION_WEAK) / 100)}.`;

// ───────────────────────────── lista zadań ─────────────────────────────

/** Kolejność zadań (sprawdzana pod listą) — teksty odsyłają do zadań numerem liczonym stąd. */
const TASK_ORDER = ['2.4-z1', '2.4-z2', '2.4-z3', '2.4-z4', '2.4-z5'] as const;
const taskNo = (id: (typeof TASK_ORDER)[number]): number => TASK_ORDER.indexOf(id) + 1;

export const tasks: Task[] = [
  {
    kind: 'studium',
    id: '2.4-z1',
    title: 'Arena i powroty: dwie szanse warunkowe',
    prompt: 'Z jednej tabeli 2×2 policz obie szanse warunkowe — każdą w osobnym etapie.',
    intro: `${ARENA_WORLD} Zliczenia z logów:\n\n${ARENA_TABLE}`,
    hints: [
      'W każdym etapie najpierw ustal, do jakiej grupy użytkowników zawężasz świat — to ona stoi w mianowniku.',
      `W pierwszym etapie zawężasz do użytkowników, którzy byli w Arenie (${fmtInt(A.arena)}), w drugim — do tych, którzy wrócili (${fmtInt(A.returned)}).`,
      `Etap 1: ${fmtInt(A.both)} / ${fmtInt(A.arena)} = ${p3(Z1A)}. Etap 2: ${fmtInt(A.both)} / ${fmtInt(A.returned)} = ${p3(Z1B)}.`,
    ],
    explanation: `Ten sam licznik (${fmtInt(A.both)}), dwa różne mianowniki, dwie różne liczby: ${p3(Z1A)} i ${p3(Z1B)}. Która z nich mówi coś o tym, czy Arena sprzyja powrotom? Wrócisz do tego w zadaniu ${fmtInt(taskNo('2.4-z4'))}.`,
    stages: [
      {
        kind: 'liczbowe',
        id: '2.4-z1a',
        title: 'Powrót pod warunkiem Areny',
        prompt: '**Jaka jest szansa, że użytkownik wrócił następnego dnia, pod warunkiem że był w Arenie?** Wpisz ułamek dziesiętny, procent albo samo dzielenie.',
        answer: Z1A,
        tolerance: 0.005,
        answerText: `${p3(Z1A)} (czyli ${pct(Z1A)})`,
        solution: [
          'szansa powrotu pod warunkiem Areny = użytkownicy (Arena i powrót) / użytkownicy z Areną',
          `= ${fmtInt(A.both)} / (${fmtInt(A.both)} + ${fmtInt(A.arenaOnly)})`,
          `= ${fmtInt(A.both)} / ${fmtInt(A.arena)}`,
          `= ${p3(Z1A)}`,
        ],
        hints: [
          'Warunek zawęża świat. Do jakiej grupy zawężasz: do użytkowników, którzy byli w Arenie, czy do tych, którzy wrócili?',
          `Mianownik: wszyscy użytkownicy z Areną, czyli ${fmtInt(A.both)} + ${fmtInt(A.arenaOnly)} = ${fmtInt(A.arena)}. Licznik: ci z nich, którzy wrócili.`,
          `szansa powrotu pod warunkiem Areny = ${fmtInt(A.both)} / ${fmtInt(A.arena)} = ${p3(Z1A)}.`,
        ],
        // bez wyniku dzielenia przez powroty — to odpowiedź etapu 2, który użytkownik dopiero rozwiąże
        explanation: `Mianownik to świat po zawężeniu: użytkownicy, którzy byli w Arenie. Najczęstszy błąd to podzielić przez wszystkich, którzy wrócili — to szansa w drugą stronę, którą policzysz w następnym etapie.`,
        samples: { correct: `${A.both}/${A.arena}`, wrong: `${A.both}/${A.returned}` },
      },
      {
        kind: 'liczbowe',
        id: '2.4-z1b',
        title: 'Arena pod warunkiem powrotu',
        prompt: '**Jaka jest szansa, że użytkownik był w Arenie, pod warunkiem że wrócił następnego dnia?**',
        answer: Z1B,
        tolerance: 0.005,
        answerText: `${p3(Z1B)} (czyli ${pct(Z1B)})`,
        solution: [
          'szansa Areny pod warunkiem powrotu = użytkownicy (Arena i powrót) / użytkownicy, którzy wrócili',
          `= ${fmtInt(A.both)} / (${fmtInt(A.both)} + ${fmtInt(A.returnOnly)})`,
          `= ${fmtInt(A.both)} / ${fmtInt(A.returned)}`,
          `= ${p3(Z1B)}`,
        ],
        hints: [
          'Teraz warunkiem jest powrót. Kto stoi w mianowniku?',
          `Mianownik: wszyscy, którzy wrócili — ${fmtInt(A.both)} + ${fmtInt(A.returnOnly)} = ${fmtInt(A.returned)}. Licznik się nie zmienia.`,
          `szansa Areny pod warunkiem powrotu = ${fmtInt(A.both)} / ${fmtInt(A.returned)} = ${p3(Z1B)}.`,
        ],
        explanation: `Licznik ten sam co w etapie 1, mianownik inny — i wynik ${krotnie(Math.max(Z1A, Z1B) / Math.min(Z1A, Z1B))} ${Z1B > Z1A ? 'większy' : 'mniejszy'}. ${pct(Z1B)} wracających mogło być w Arenie choćby dlatego, że w Arenie było ${pct(A.arena / A.n)} wszystkich użytkowników.`,
        samples: { correct: `${A.both}/${A.returned}`, wrong: `${A.both}/${A.arena}` },
      },
    ],
  },
  {
    kind: 'manipulacja',
    id: '2.4-z2',
    title: 'Ustaw niezależność',
    prompt: `Szansa awarii na słabym sprzęcie jest ustalona: ${pct(Z2_WEAK)}. Suwakami zmieniasz udział słabego sprzętu i szansę awarii na mocnym sprzęcie.\n\n**Ustaw świat, w którym awaria i sprzęt są niezależne.**\n\nUdział sprzętu zmienia się co ${points(SHARE_SLIDER.step)}, szansa co ${points(CHANCE_STEP)}, więc liczby sesji w każdej grupie są całkowite i sprawdzenie jest dokładne: liczymy na klockach, bez tolerancji.`,
    demo: independenceDemo,
    hints: [
      'Niezależne znaczy: wiedza o sprzęcie nic nie mówi o awarii. Co musiałoby wyglądać tak samo w obu pasach kwadratu?',
      'Pomarańczowe w obu pasach ma sięgać tej samej wysokości: szansa awarii pod warunkiem mocnego sprzętu = szansa awarii pod warunkiem słabego. Udział sprzętu nie ma tu nic do rzeczy — możesz go zostawić.',
      `Ustaw szansę awarii na mocnym na ${pct(Z2_WEAK)}. Przy udziale słabego ${pct(HARDWARE_SHARES_TWO[0])}: awarie na słabym = ${fmtInt(BASE.weak)} × ${p3(Z2_WEAK)} = ${fmtInt(BASE.weak * Z2_WEAK)}, na mocnym = ${fmtInt(BASE.strong)} × ${p3(Z2_WEAK)} = ${fmtInt(Math.round(BASE.strong * Z2_WEAK))}. Szansa awarii = ${fmtInt(Math.round(BASE.n * Z2_WEAK))} / ${fmtInt(BASE.n)} = ${p3(Z2_WEAK)}. Sprawdzenie: szansa (awaria i słaby) = ${fmtInt(BASE.weak * Z2_WEAK)} / ${fmtInt(BASE.n)} = ${p3((BASE.weak * Z2_WEAK) / BASE.n)}, a szansa awarii × szansa słabego = ${p3(Z2_WEAK)} × ${p3(BASE.weak / BASE.n)} = ${p3((Z2_WEAK * BASE.weak) / BASE.n)} — równe, więc niezależne.`,
    ],
    explanation: `Niezależność nie znaczy, że awarie dzielą się po równo między grupy, ani że w obu grupach jest tyle samo awarii. Znaczy, że w każdej grupie awarie stanowią ten sam ułamek sesji. Wtedy skład awarii jest taki sam jak skład sesji: słupek z prawej dzieli się w tej samej proporcji co szerokości pasów. Dlatego „X% awarii jest na mocnym sprzęcie” coś mówi o sprzęcie dopiero po porównaniu z tym, ile mocnego sprzętu jest wśród wszystkich sesji.`,
    check(state) {
      const s = state as IndependenceState;
      const c = countsOf(s.world);
      const rW = c.crashWeak / c.weak;
      const rS = c.crashStrong / c.strong;
      const now = `Teraz wśród słabych awarię ma ${fmtInt(c.crashWeak)} z ${fmtInt(c.weak)} sesji (${p3(rW)}), wśród mocnych ${fmtInt(c.crashStrong)} z ${fmtInt(c.strong)} (${p3(rS)})`;
      if (independentCounts(c)) {
        return { ok: true, status: `${now} — ten sam ułamek. Wiedza o sprzęcie nic nie mówi o awarii: awaria i sprzęt są niezależne.` };
      }
      const sameCount = c.crashWeak === c.crashStrong ? ' Tyle samo awarii w obu grupach to jeszcze nie niezależność: grupy mają różną liczbę sesji.' : '';
      return { ok: false, status: `${now}. ${rW > rS ? 'Słaby' : 'Mocny'} sprzęt psuje się częściej, więc awaria zależy od sprzętu.${sameCount}` };
    },
    samples: { correct: { mocnyAwaria: Z2_WEAK }, wrong: { mocnyAwaria: Math.round(BASE.crashWeak / BASE.strong * 100) / 100 } },
  },
  {
    kind: 'manipulacja',
    id: '2.4-z3',
    title: `${fmtPct(Z3.sharePct / 100)} awarii na mocnym, a słaby gorszy`,
    prompt: `Ustaw świat, w którym **${fmtPct(Z3.sharePct / 100)} awarii jest na mocnym sprzęcie, a mimo to słaby sprzęt psuje się ${fmtInt(Z3.ratio)} razy częściej** (szansa awarii wśród słabych = ${fmtInt(Z3.ratio)} × szansa awarii wśród mocnych).\n\nSuwaki zmieniają się co ${points(CHANCE_STEP)}, ${EXACT_ON_GRID ? `a dokładnie ${fmtPct(Z3.sharePct / 100)} i dokładnie ${fmtInt(Z3.ratio)} razy da się ustawić naraz — wystarczy jednak trafić w zakres.` : `a przy takim kroku dokładnie ${fmtPct(Z3.sharePct / 100)} i dokładnie ${fmtInt(Z3.ratio)} razy naraz ustawić się nie da.`} Zaliczamy, gdy część wszystkich awarii przypadająca na mocny sprzęt leży ${bandShare}, a stosunek szans awarii (słaby / mocny) ${bandRatio} — brzegi się liczą. Liczymy wprost z ustawionych szans, bez zaokrąglania do całych sesji.`,
    demo: shareDemo,
    hints: [
      `Zacznij od stosunku: ustaw szansę awarii na słabym równo ${fmtInt(Z3.ratio)} razy większą niż na mocnym, na przykład ${pct(solA)} i ${pct(solB)}. Potem szukaj udziału słabego sprzętu.`,
      `Przy stosunku ${fmtInt(Z3.ratio)} pole słabego = udział słabych × szansa na słabym = udział słabych × ${fmtInt(Z3.ratio)} × szansa na mocnym, a pole mocnego = udział mocnych × szansa na mocnym. Szansa na mocnym stoi w obu polach, więc w ilorazie się skraca: pole mocnego / (pole mocnego + pole słabego) = udział mocnych / (udział mocnych + ${fmtInt(Z3.ratio)} × udział słabych). Część awarii na mocnym zależy już tylko od udziałów. Im mniej słabego sprzętu, tym większa część awarii trafia na mocny. Szukaj wśród kilku procent.`,
      `Przykład: szansa awarii na mocnym ${p3(solB)}, na słabym ${p3(solA)} (${fmtInt(Z3.ratio)} razy więcej), udział słabego ${p3(solW)}. Pole mocnego = ${p3(1 - solW)} × ${p3(solB)} = ${fmtNum(solAreaS, 4)}. Pole słabego = ${p3(solW)} × ${p3(solA)} = ${fmtNum(solAreaW, 4)}. Część awarii na mocnym = ${fmtNum(solAreaS, 4)} / (${fmtNum(solAreaW, 4)} + ${fmtNum(solAreaS, 4)}) = ${fmtNum(solAreaS, 4)} / ${fmtNum(solAreaS + solAreaW, 4)} = ${fmtPct(solShare, 1)} — w zakresie. Skąd udział słabego? Dokładnie ${fmtPct(Z3.sharePct / 100)} awarii na mocnym znaczy, że pole mocnego jest ${fmtInt(Z3.sharePct)} / ${fmtInt(100 - Z3.sharePct)} = ${krotnie(AREA_TIMES, 2)} większe od pola słabego. Po skróceniu szansy na mocnym (podpowiedź 2): udział mocnego = ${fmtNum(AREA_TIMES, 2)} × ${fmtInt(Z3.ratio)} × udział słabego, czyli 1 − udział słabego = ${fmtNum(SHARE_TIMES, 2)} × udział słabego. Stąd 1 = ${fmtNum(SHARE_TIMES + 1, 2)} × udział słabego, więc udział słabego = 1 / ${fmtNum(SHARE_TIMES + 1, 2)} = ${fmtNum(exactW, 3)}. Suwak daje ${pct(wBelow)} (${fmtPct(shareAt(wBelow), 1)} awarii na mocnym) albo ${pct(wAbove)} (${fmtPct(shareAt(wAbove), 1)}). ${SOLUTION_SUMMARY}`,
    ],
    explanation: `Większość awarii może pochodzić z grupy, która psuje się rzadziej — wystarczy, że ta grupa jest dużo liczniejsza. Na kwadracie to, jaka część awarii przypada na grupę, wyznacza pole, a pole to szerokość × wysokość: mocny sprzęt wygrywa szerokością, słaby wysokością. Dlatego „${fmtPct(Z3.sharePct / 100)} awarii jest na mocnym sprzęcie” nie odpowiada na pytanie, który sprzęt jest bardziej awaryjny. Odpowiada na nie dopiero porównanie szans awarii pod warunkiem sprzętu.`,
    check(state) {
      const s = state as ShareState;
      const c = z3Check(s.weakPct, s.crashWeakPct, s.crashStrongPct);
      const t = z3Texts(s);
      if (!c.anyCrash) return { ok: false, status: 'Teraz w świecie nie ma żadnej awarii — nie ma czego dzielić. Ustaw szanse awarii większe od zera.' };
      if (s.crashStrongPct === 0) {
        return { ok: false, status: 'Teraz na mocnym sprzęcie nie ma awarii: wszystkie są na słabym, więc na mocnym jest 0% awarii, a stosunku szans nie da się policzyć. Zwiększ szansę awarii na mocnym sprzęcie.' };
      }
      const sharePart = `Teraz na mocnym sprzęcie jest **${t.share}** awarii (cel: ${bandShare}) — ${c.shareOk ? 'w zakresie' : c.share < SHARE_LO ? 'za mało' : 'za dużo'}.`;
      const ratioPart = `Stosunek szans awarii (słaby / mocny) to **${t.times}** (cel: ${bandRatio}) — ${c.ratioOk ? 'w zakresie' : c.times < RATIO_LO ? 'za mało' : 'za dużo'}.`;
      const ok = c.shareOk && c.ratioOk;
      return { ok, status: `${sharePart} ${ratioPart}${ok ? ' Oba warunki spełnione.' : ''}` };
    },
    samples: {
      correct: { slaby: solW, awariaSlaby: solA, awariaMocny: solB },
      wrong: { slaby: wBelow, awariaSlaby: solA, awariaMocny: solB },
    },
  },
  {
    kind: 'znajdz-blad',
    id: '2.4-z4',
    title: 'Arena a powroty',
    prompt: 'Analityk napisał poniższy wniosek. Rachunki sprawdź sam. **Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
    context: `${ARENA_WORLD} Arenę odwiedziło ${fmtInt(A.arena)} z nich. Następnego dnia wróciło ${fmtInt(A.returned)}: ${fmtInt(A.both)} z tych, którzy byli w Arenie, i ${fmtInt(A.returnOnly)} z tych, którzy w niej nie byli.`,
    segments: [
      { id: 's1', text: `Z ${fmtInt(A.returned)} użytkowników, którzy wrócili następnego dnia, ${fmtInt(A.both)} było dzień wcześniej w Arenie,`, isError: false, why: 'To opis danych, bez wniosku.' },
      { id: 's2', text: `czyli ${pct(Z1B)} wracających odwiedziło Arenę.`, isError: false, why: `Rachunek poprawny: szansa Areny pod warunkiem powrotu = ${fmtInt(A.both)} / ${fmtInt(A.returned)} = ${p3(Z1B)}.` },
      {
        id: 's3',
        text: 'Skoro większość wracających była w Arenie, wizyta w Arenie zwiększa szansę powrotu.',
        isError: true,
        why: `Tu odwrócono warunek. ${pct(Z1B)} to szansa Areny pod warunkiem powrotu. O tym, czy Arena zwiększa szansę powrotu, mówi porównanie szansy powrotu pod warunkiem Areny (${fmtInt(A.both)} / ${fmtInt(A.arena)} = ${p3(Z1A)}) z szansą powrotu bez Areny (${fmtInt(A.returnOnly)} / ${fmtInt(A.n - A.arena)} = ${p3(RETURN_NO_ARENA)}). ${ARENA_INDEPENDENT ? 'Są równe: w tych danych powrót nie zależy od Areny.' : 'Dopiero ich różnica coś mówi.'} ${pct(Z1B)} wracających było w Arenie ${ARENA_INDEPENDENT ? 'tylko dlatego' : 'między innymi dlatego'}, że w Arenie było ${pct(A.arena / A.n)} wszystkich użytkowników.`,
      },
      {
        id: 's4',
        text: 'Arena powoduje powroty, więc trzeba kierować do niej nowych użytkowników.',
        isError: true,
        why: 'Nawet gdyby po Arenie wracało więcej osób, nie wynikałoby z tego, że to Arena powoduje powroty: do Areny mogą chętniej chodzić ci, którzy i tak lubią Stację. Zależność to jeszcze nie przyczyna — o tym jest część 11.',
      },
      { id: 's5', text: 'Zanim to ogłoszę, porównam szansę powrotu wśród użytkowników z Areną i bez niej.', isError: false, why: 'To dobry ruch: właśnie to porównanie odpowiada na pytanie, czy Arena ma związek z powrotem.' },
    ],
    correctReasoning: `Wśród wracających ${pct(Z1B)} było w Arenie, ale w Arenie było też ${pct(A.arena / A.n)} wszystkich użytkowników. Szansa powrotu po Arenie to ${p3(Z1A)}, bez Areny — ${p3(RETURN_NO_ARENA)}. ${ARENA_INDEPENDENT ? 'Te same liczby: powrót i Arena są niezależne.' : 'Różnica między nimi mówi o związku, nie o przyczynie.'} O przyczynie te dane nie mówią nic.`,
    hints: [
      'Dane i dzielenie są w porządku. Szukaj miejsc, w których jedna szansa warunkowa udaje inną albo związek udaje przyczynę.',
      'Policz szansę powrotu w dwóch światach: wśród użytkowników z Areną i wśród użytkowników bez Areny. Która liczba mówi, czy Arena „zwiększa szansę powrotu”?',
      `Powrót pod warunkiem Areny: ${fmtInt(A.both)} / ${fmtInt(A.arena)} = ${p3(Z1A)}. Powrót bez Areny: ${fmtInt(A.returnOnly)} / ${fmtInt(A.n - A.arena)} = ${p3(RETURN_NO_ARENA)}. Błędne są fragmenty trzeci (odwrócony warunek) i czwarty (przyczyna wyczytana z samej zależności).`,
    ],
    explanation: `Dwa błędy naraz: najpierw odwrócony warunek (szansa Areny wśród wracających zamiast szansy powrotu wśród odwiedzających Arenę), potem skok od zależności do przyczyny. Pytanie kontrolne: jaka część całego świata spełnia warunek? Arenę odwiedziło ${pct(A.arena / A.n)} wszystkich użytkowników. Gdyby Arena nie miała z powrotem nic wspólnego, także wśród wracających w Arenie byłoby ${pct(A.arena / A.n)} — więc „${pct(Z1B)} wracających było w Arenie” samo niczego nie dowodzi. Trzeba porównać szansę powrotu z Areną i bez niej.`,
    samples: { correct: ['s3', 's4'], wrong: ['s2'] },
  },
  {
    kind: 'liczbowe',
    id: '2.4-z5',
    title: 'Lejek po przebudowie',
    prompt: `Po przebudowie Stacji zmierzono lejek na nowym tygodniu danych:\n\n— do Galerii wchodzi ${pct(Z5.gallery)} wszystkich sesji,\n— z sesji, które weszły do Galerii, ${pct(Z5.workshopGivenGallery)} dociera do Warsztatu,\n— z sesji, które dotarły do Warsztatu, ${pct(Z5.taskGivenWorkshop)} kończy zadanie.\n\n**Jaka jest szansa, że losowa sesja przejdzie cały lejek, aż do ukończenia zadania?**`,
    answer: Z5.gallery * Z5.workshopGivenGallery * Z5.taskGivenWorkshop,
    tolerance: 0.005,
    answerText: `${p3(Z5.gallery * Z5.workshopGivenGallery * Z5.taskGivenWorkshop)} (czyli ${pct(Z5.gallery * Z5.workshopGivenGallery * Z5.taskGivenWorkshop)})`,
    solution: [
      'szansa całego lejka = szansa Galerii × szansa Warsztatu pod warunkiem Galerii × szansa zadania pod warunkiem Warsztatu',
      `= ${p3(Z5.gallery)} × ${p3(Z5.workshopGivenGallery)} × ${p3(Z5.taskGivenWorkshop)}`,
      `= ${p3(Z5.gallery * Z5.workshopGivenGallery)} × ${p3(Z5.taskGivenWorkshop)}`,
      `= ${p3(Z5.gallery * Z5.workshopGivenGallery * Z5.taskGivenWorkshop)}`,
    ],
    hints: [
      'Każda z trzech liczb jest liczona w innym świecie. W jakim? Przez co dzieli każda z nich?',
      `Do Warsztatu dociera ${pct(Z5.workshopGivenGallery)} sesji z Galerii, czyli ${p3(Z5.gallery)} × ${p3(Z5.workshopGivenGallery)} = ${p3(Z5.gallery * Z5.workshopGivenGallery)} wszystkich sesji. Został jeszcze ostatni etap.`,
      `szansa całego lejka = ${p3(Z5.gallery)} × ${p3(Z5.workshopGivenGallery)} × ${p3(Z5.taskGivenWorkshop)} = ${p3(Z5.gallery * Z5.workshopGivenGallery)} × ${p3(Z5.taskGivenWorkshop)} = ${p3(Z5.gallery * Z5.workshopGivenGallery * Z5.taskGivenWorkshop)}. Na ${sesji(Z5_SESSIONS)}: ${fmtInt(Z5_SESSIONS * Z5.gallery)} w Galerii → ${fmtInt(Z5_SESSIONS * Z5.gallery * Z5.workshopGivenGallery)} w Warsztacie → ${fmtInt(Z5_SESSIONS * Z5.gallery * Z5.workshopGivenGallery * Z5.taskGivenWorkshop)} z ukończonym zadaniem.`,
    ],
    explanation: `Tu mnożenie jest poprawne, choć etapy są zależne: każdy czynnik to szansa warunkowa, liczona w świecie zawężonym przez poprzedni etap. Częste błędy: wziąć samą ostatnią liczbę (${p3(Z5.taskGivenWorkshop)}) jako szansę ukończenia — to szansa tylko wśród sesji z Warsztatu — albo uśrednić trzy liczby.`,
    samples: { correct: fmtNum(Z5.gallery * Z5.workshopGivenGallery * Z5.taskGivenWorkshop, 3), wrong: fmtNum(Z5.taskGivenWorkshop, 3) },
  },
];

if (tasks.length !== TASK_ORDER.length || tasks.some((t, k) => t.id !== TASK_ORDER[k])) {
  throw new Error('Lekcja 2.4: TASK_ORDER w tasks.ts nie zgadza się z kolejnością zadań.');
}

/**
 * Lekcja 0.2 — zadania (docs/specs/0.2.md): 1 studium (dobierz rodzaj → wybór wielokrotny), 2 manipulacja
 * (kod najwyższej oceny), 3 liczbowe (odsetek → liczba sesji), 4 wybór (znacznik czasu), 5 znajdź błąd.
 * Liczby w treściach liczone ze stałych tego pliku i model.ts.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { BlockItem, CameraSpec, Demo, LabelItem, LineSeries, Readout, Task } from '../../engine/types';
import { CLASS_CODES, CLASS_NAMES, CLOCK_PAIR, HOUR_A, HOUR_B, KINDS, KIND_NAME, TZ_SHIFT, ZONE_CODES, ZONE_NAMES, fmtClock, type KindId } from './model';
import { deg, lab } from './scene';

// ───────────────────────────── zadanie 1: studium ─────────────────────────────

/** Kolumny studium (inne niż w krokach) z poprawnym rodzajem. */
const Z1_COLS: Array<{ id: string; text: string; kind: KindId; why: string }> = [
  { id: 'czas_ladowania_ms', text: `\`czas_ladowania_ms\` — czas ładowania strefy, np. ${fmtNum(1840.5, 1)}`, kind: 'ciagla', why: 'Pomiar w milisekundach: dowolna wartość z przedziału, sekundy dałyby to samo.' },
  { id: 'liczba_teleportow', text: '`liczba_teleportow` — ile razy gracz się teleportował w sesji', kind: 'zliczenie', why: 'Liczba całkowita od zera: ile razy coś się zdarzyło.' },
  { id: 'ukonczone_zadanie', text: '`ukonczone_zadanie` — 1, gdy gracz ukończył zadanie, 0 — gdy nie', kind: 'taknie', why: 'Dwie wartości, 1 i 0; średnia to odsetek ukończeń.' },
  { id: 'platforma', text: '`platforma` — PC, VR albo konsola', kind: 'kategoria', why: 'Nazwy grup bez kolejności.' },
  { id: 'jakosc_grafiki', text: '`jakosc_grafiki` — niska < średnia < wysoka < ultra', kind: 'porzadkowa', why: 'Poziomy mają kolejność, ale nie znane odstępy.' },
  { id: 'znacznik_bledu', text: '`znacznik_bledu` — TIMESTAMP chwili błędu', kind: 'czas', why: 'Chwila na osi czasu: odejmowanie daje czas trwania, iloraz nie ma sensu.' },
  { id: 'punkt_bledu_xyz', text: '`punkt_bledu_xyz` — (x, y, z) miejsca błędu', kind: 'pozycja', why: 'Trzy liczby, które mają sens tylko razem.' },
  { id: 'kierunek_ruchu_deg', text: `\`kierunek_ruchu_deg\` — kierunek ruchu awatara, ${fmtInt(0)}–${fmtInt(359)}°`, kind: 'kierunek', why: 'Kąt na kole: po 359° wraca 0°, więc wygląda jak liczba ciągła, a nią nie jest.' },
  { id: 'id_uzytkownika', text: '`id_uzytkownika` — np. `48213`', kind: 'kategoria', why: 'Liczba jest tylko nazwą gracza. Wygląda jak liczba, ale średnia identyfikatorów nic nie znaczy.' },
  { id: 'ocena_sesji', text: `\`ocena_sesji\` — ocena gracza od ${fmtInt(1)} do ${fmtInt(5)}`, kind: 'porzadkowa', why: `Oceny mają kolejność, ale nikt nie obiecał, że krok ${fmtInt(1)} → ${fmtInt(2)} jest taki sam jak ${fmtInt(4)} → ${fmtInt(5)}.` },
];

// ───────────────────────────── zadanie 2: manipulacja ─────────────────────────────

/** Oceny 1…5 i ile sesji dało każdą ocenę w dwóch buildach. */
export const RATINGS = [1, 2, 3, 4, 5];
export const Z2 = {
  b14: [0, 2, 4, 12, 2],
  b15: [3, 3, 3, 3, 8],
  slider: { min: 5, max: 10, step: 0.5 },
};
export const Z2_SETTINGS: number[] = (() => {
  const out: number[] = [];
  for (let k = Z2.slider.min * 2; k <= Z2.slider.max * 2; k += Z2.slider.step * 2) out.push(k / 2);
  return out;
})();
const z2Codes = (k: number): number[] => [...RATINGS.slice(0, -1), k];
/** Suma kodów i liczba sesji buildu przy kodzie k dla oceny najwyższej. */
export const z2Sum = (counts: number[], k: number): number => counts.reduce((a, c, i) => a + c * z2Codes(k)[i], 0);
const z2N = (counts: number[]): number => counts.reduce((a, b) => a + b, 0);
/** Czy średnia v1.5 jest wyższa (porównanie na sumach — oba buildy mają tyle samo sesji, kody co pół). */
export const z2Wins = (k: number): boolean => z2Sum(Z2.b15, k) * z2N(Z2.b14) > z2Sum(Z2.b14, k) * z2N(Z2.b15);
export const Z2_ANSWER = Z2_SETTINGS.find(z2Wins)!;
/** Wartość środkowa ocen buildu (ocena, nie kod). */
function middleRating(counts: number[]): number[] {
  const all = counts.flatMap((c, i) => Array<number>(c).fill(RATINGS[i]));
  const n = all.length;
  return n % 2 ? [all[(n - 1) / 2]] : [...new Set([all[n / 2 - 1], all[n / 2]])];
}
const midText = (counts: number[]): string => middleRating(counts).map(fmtInt).join('–');

interface Z2State {
  k: number;
}

const Z2_CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 16.6, viewWidth: 22 };
const Z2X = (code: number): number => -4.4 + (code / Z2.slider.max) * 14.4;

function buildRow(key: string, y: number, counts: number[], k: number, title: string): { blocks: BlockItem[]; lines: LineSeries[]; labels: LabelItem[] } {
  const codes = z2Codes(k);
  const mean = z2Sum(counts, k) / z2N(counts);
  const blocks: BlockItem[] = counts.map((c, i) => ({
    key: `${key}-${i}`,
    pos: [Z2X(codes[i]), y + (c * 0.22) / 2, 0],
    size: [0.55, Math.max(0.02, c * 0.22), 0.1],
    color: i === counts.length - 1 ? 'orange' : 'blue',
    tags: [`${key}-ocena-${RATINGS[i]}`],
    info: `ocena ${fmtInt(RATINGS[i])} (kod ${fmtNum(codes[i], 1)}): ${fmtInt(c)} sesji`,
  }));
  const lines: LineSeries[] = [{ key: `${key}-srednia`, points: [[Z2X(mean), y - 0.1, 0.2], [Z2X(mean), y + 3, 0.2]], color: 'accent', width: 3, tags: [`${key}-srednia`] }];
  const labels: LabelItem[] = [
    lab(`${key}-t`, -10.9, y + 0.6, title, { style: 'normal' }),
    lab(`${key}-m`, -10.9, y - 0.1, `średnia ${fmtNum(mean, 2)}`, { style: 'normal', color: 'accent', tags: [`${key}-srednia`] }),
    lab(`${key}-s`, -10.9, y - 0.8, `środek: ocena ${midText(counts)}`),
  ];
  return { blocks, lines, labels };
}

const z2Demo: Demo<Z2State> = {
  params: [{ id: 'kod5', label: `Kod oceny ${fmtInt(RATINGS[RATINGS.length - 1])}`, kind: 'slider', default: Z2.slider.min, min: Z2.slider.min, max: Z2.slider.max, step: Z2.slider.step, format: (v) => fmtNum(v, 1) }],
  intro: `Kody ocen ${RATINGS.slice(0, -1).map(fmtInt).join(', ')} są stałe; suwak zmienia tylko kod oceny najwyższej. Każdy kod od ${fmtInt(Z2.slider.min)} w górę zachowuje kolejność ocen. Słupek nad kodem: ile sesji dało tę ocenę; kreska — średnia kodów.`,
  init: (env) => ({ k: typeof env.params.kod5 === 'number' ? env.params.kod5 : Z2.slider.min }),
  view(s) {
    const a = buildRow('b14', 2.4, Z2.b14, s.k, 'build v1.4');
    const b = buildRow('b15', -4.6, Z2.b15, s.k, 'build v1.5');
    const ticks = range(Z2.slider.max + 1).map((v) => ({ t: v / Z2.slider.max, label: fmtInt(v) }));
    return {
      camera: Z2_CAM,
      actors: [
        { kind: 'axis', id: 'os-14', from: [Z2X(0), 2.4, 0], to: [Z2X(Z2.slider.max), 2.4, 0], ticks },
        { kind: 'axis', id: 'os-15', from: [Z2X(0), -4.6, 0], to: [Z2X(Z2.slider.max), -4.6, 0], ticks },
        { kind: 'blocks', id: 'slupki', shape: 'box', items: [...a.blocks, ...b.blocks] },
        { kind: 'lines', id: 'srednie', series: [...a.lines, ...b.lines] },
        { kind: 'labels', id: 'podpisy', items: [...a.labels, ...b.labels] },
      ],
      caption: `Słupki stoją nad kodami ocen; pomarańczowy to ocena ${fmtInt(RATINGS[RATINGS.length - 1])}. Kreska to średnia kodów buildu.`,
    };
  },
  readouts(s): Readout[] {
    const m14 = z2Sum(Z2.b14, s.k) / z2N(Z2.b14);
    const m15 = z2Sum(Z2.b15, s.k) / z2N(Z2.b15);
    return [
      { label: 'średnia kodów, build v1.4', text: fmtNum(m14, 2), value: m14, tag: 'b14-srednia' },
      { label: 'średnia kodów, build v1.5', text: fmtNum(m15, 2), value: m15, tag: 'b15-srednia', strong: true },
      { label: 'ocena środkowa v1.4 / v1.5', text: `${midText(Z2.b14)} / ${midText(Z2.b15)}` },
    ];
  },
  formulas(s) {
    return [Z2.b14, Z2.b15].map((counts, j) => {
      const codes = z2Codes(s.k);
      const expr: Array<string | { label: string; value: number; text: string }> = ['('];
      counts.forEach((c, i) => {
        if (c === 0) return;
        if (expr.length > 1) expr.push('+');
        expr.push({ label: `sesje z oceną ${fmtInt(RATINGS[i])}`, value: c, text: fmtInt(c) }, '×', { label: `kod oceny ${fmtInt(RATINGS[i])}`, value: codes[i], text: fmtNum(codes[i], 1) });
      });
      expr.push(')', '/', { label: 'liczba sesji', value: z2N(counts), text: fmtInt(z2N(counts)) });
      const mean = z2Sum(counts, s.k) / z2N(counts);
      return { result: { label: `średnia kodów, build ${j === 0 ? 'v1.4' : 'v1.5'}`, value: mean, text: fmtNum(mean, 3), tag: `${j === 0 ? 'b14' : 'b15'}-srednia` }, expr };
    });
  },
};

function range(n: number): number[] {
  return Array.from({ length: n }, (_, i) => i);
}

const Z2_PREV = Z2_SETTINGS[Z2_SETTINGS.indexOf(Z2_ANSWER) - 1];
const sumsText = (k: number): string =>
  `build v1.4: ${fmtInt(z2Sum(Z2.b14, k))} / ${fmtInt(z2N(Z2.b14))} = ${fmtNum(z2Sum(Z2.b14, k) / z2N(Z2.b14), 2)}; build v1.5: ${fmtInt(z2Sum(Z2.b15, k))} / ${fmtInt(z2N(Z2.b15))} = ${fmtNum(z2Sum(Z2.b15, k) / z2N(Z2.b15), 2)}`;
/** Sumy bez oceny najwyższej i liczby sesji z oceną najwyższą (do rachunku „przy kodzie k"). */
const REST14 = z2Sum(Z2.b14, 0);
const REST15 = z2Sum(Z2.b15, 0);
const TOP14 = Z2.b14[Z2.b14.length - 1];
const TOP15 = Z2.b15[Z2.b15.length - 1];

// ───────────────────────────── zadanie 3: liczbowe ─────────────────────────────

export const Z3 = { rows: 1500, avg: 0.12 };
const Z3_ANSWER = Math.round(Z3.avg * Z3.rows);

/** Zadanie 4: dwie godziny startu po dwóch stronach północy (godziny z ułamkiem). */
const Z4_LATE = CLOCK_PAIR[0] + 0.5;
const Z4_EARLY = 0.5;

// ───────────────────────────── zadanie 5: znajdź błąd ─────────────────────────────

const Z5 = { frame: 20.4, hwBefore: 1.05, hwAfter: 1.2, crash: 0.12, yaw: 178, zone: 2.9 };
const Z5_BETWEEN = [Math.floor(Z5.zone), Math.ceil(Z5.zone)].map((c) => ZONE_NAMES[ZONE_CODES.stacja.indexOf(c)]);

// ───────────────────────────── lista ─────────────────────────────

const kindOptions = KINDS.map((k) => ({ id: k, label: KIND_NAME[k] }));

export const tasks: Task[] = [
  {
    kind: 'studium',
    id: '0.2-z1',
    title: `Nowa tabela: ${fmtCount(Z1_COLS.length, 'kolumna', 'kolumny', 'kolumn')}`,
    prompt: 'Dwa etapy: najpierw rozpoznaj rodzaj każdej kolumny, potem zdecyduj, przy których `AVG()` ma uczciwy sens.',
    intro: `Zespół dostał nową tabelę z telemetrii Stacji: ${fmtCount(Z1_COLS.length, 'kolumna', 'kolumny', 'kolumn')}, zapisanych liczbami albo tekstem. Zanim ktokolwiek policzy średnie, trzeba wiedzieć, co jest czym.`,
    stages: [
      {
        kind: 'dobierz-metode',
        id: '0.2-z1a',
        title: 'Rodzaj każdej kolumny',
        prompt: 'Do każdej kolumny dobierz jej rodzaj z karty dozwolonych działań.',
        options: kindOptions,
        scenarios: Z1_COLS.map((c) => ({ id: c.id, text: c.text, correct: c.kind, why: c.why })),
        hints: [
          'Przy każdej kolumnie zapytaj: czy tę liczbę można by zapisać inaczej, równie poprawnie (inne numery, inne zero, inna jednostka)?',
          'Numery platform i użytkowników to etykiety, nie wielkości. Kąty żyją na kole. Oceny i poziomy jakości mają kolejność, ale nie odstępy.',
          `Klucz: ${Z1_COLS.map((c) => `${c.id} — ${KIND_NAME[c.kind]}`).join('; ')}. Sprawdzian przekodowania: jednostka (ms → s) nie zmienia znaczenia średniej czasu, numeracja zmienia średnią platform i identyfikatorów, obrót zera zmienia zwykłą średnią kątów, zmiana kodów ocen przy tej samej kolejności zmienia średnią ocen.`,
        ],
        explanation: 'Najczęstsze pomyłki: `id_uzytkownika` wzięty za zliczenie albo liczbę ciągłą (bo wygląda jak liczba), `ocena_sesji` za liczbę ciągłą, `kierunek_ruchu_deg` za liczbę ciągłą. We wszystkich trzech średnia zależy od tego, jak ktoś zapisał wartości.',
        samples: {
          correct: Object.fromEntries(Z1_COLS.map((c) => [c.id, c.kind])),
          wrong: Object.fromEntries(Z1_COLS.map((c) => [c.id, c.id === 'id_uzytkownika' ? 'zliczenie' : c.kind])),
        },
      },
      {
        kind: 'wybor',
        id: '0.2-z1b',
        title: 'Gdzie AVG() ma sens',
        multiple: true,
        prompt: 'Dla których kolumn `AVG()` da się uczciwie odczytać jako typową wartość albo odsetek? Zaznacz wszystkie.',
        options: [
          { id: 'ladowanie', text: '`czas_ladowania_ms`', correct: true, why: 'Pomiar: średnia przeżywa zmianę jednostki (ms → s), to typowy czas ładowania.' },
          { id: 'teleporty', text: '`liczba_teleportow`', correct: true, why: 'Zliczenie: średnia to „tyle teleportów na sesję”, nawet jeśli wychodzi ułamek.' },
          { id: 'ukonczone', text: '`ukonczone_zadanie`', correct: true, why: 'Średnia z zer i jedynek to odsetek sesji z ukończonym zadaniem.' },
          { id: 'platforma', text: `\`platforma\` zakodowana ${[1, 2, 3].map(fmtInt).join(', ')}`, correct: false, why: 'Kusi, bo po zakodowaniu kolumna ma liczby i `AVG()` coś zwraca. Ale numery platform są umowne — inna, równie dobra numeracja daje inną średnią.' },
          { id: 'id', text: '`id_uzytkownika`', correct: false, why: 'Kusi, bo to kolumna liczbowa typu INT64. Ale identyfikator to nazwa gracza; średnia nazw nie istnieje, a wynik zależy od tego, jak system rozdał numery.' },
          { id: 'kierunek', text: '`kierunek_ruchu_deg`', correct: false, why: 'Kusi, bo kąty wyglądają jak zwykłe liczby od 0 do 359. Ale na kole po 359° wraca 0°: zwykła średnia zależy od tego, gdzie postawisz zero.' },
          { id: 'jakosc', text: `\`jakosc_grafiki\` zakodowana ${[1, 2, 3, 4].map(fmtInt).join(', ')}`, correct: false, why: 'Kusi, bo kody zachowują kolejność poziomów. Ale średnia zakłada równe odstępy między poziomami; inne kody z tą samą kolejnością dają inną średnią.' },
        ],
        hints: [
          'Dla każdej kolumny wyobraź sobie inny, równie poprawny zapis. Czy średnia nadal mówi to samo?',
          'Sekundy zamiast milisekund niczego nie psują. Inne numery platform, inne kody jakości albo inne zero kąta — psują.',
          'Poprawne: `czas_ladowania_ms` (pomiar), `liczba_teleportow` (zliczenie), `ukonczone_zadanie` (odsetek). Pozostałe nie przechodzą sprawdzianu przekodowania: numery platform i użytkowników to etykiety, kody jakości zakładają równe odstępy, kąty żyją na kole.',
        ],
        explanation: 'Trzy kolumny przechodzą sprawdzian przekodowania. Przy pozostałych `AVG()` zwraca liczbę, ale ta liczba opisuje sposób zapisu, a nie sesje.',
        samples: { correct: ['ladowanie', 'teleporty', 'ukonczone'], wrong: ['ladowanie', 'teleporty', 'ukonczone', 'jakosc'] },
      },
    ],
    hints: [
      'Każdy etap ma własne podpowiedzi. Zacznij od rodzajów: od nich zależy odpowiedź w etapie 2.',
      'Do każdej kolumny przyłóż sprawdzian przekodowania: zapisz inaczej, równie poprawnie, i sprawdź, czy średnia mówi to samo.',
      'Etap 1: kolumny po kolei — ciągła, zliczenie, tak/nie, kategoria, porządkowa, znacznik czasu, pozycja 3D, kierunek, kategoria, porządkowa. Etap 2: czas ładowania, liczba teleportów, ukończone zadanie.',
    ],
    explanation: 'Rodzaj kolumny decyduje o działaniach. Typ w bazie danych (INT64, FLOAT64) tego nie mówi: identyfikator i ocena też są liczbami.',
  },
  {
    kind: 'manipulacja',
    id: '0.2-z2',
    title: 'Który build lepszy według średniej',
    prompt: `Gracze ocenili sesje w skali od ${fmtInt(RATINGS[0])} do ${fmtInt(RATINGS[RATINGS.length - 1])}, po ${fmtInt(z2N(Z2.b14))} sesji na build. Build v1.4: oceny ${RATINGS.map(fmtInt).join(', ')} w liczbie ${Z2.b14.map(fmtInt).join(', ')}. Build v1.5: ${Z2.b15.map(fmtInt).join(', ')}. Przy zwykłych kodach (ocena = kod) wygrywa v1.4.\n\n**Ustaw najmniejszy kod oceny ${fmtInt(RATINGS[RATINGS.length - 1])}, przy którym średnia buildu v1.5 przewyższa średnią v1.4** — bez zmiany kolejności ocen.`,
    demo: z2Demo,
    hints: [
      'Kody ocen niższych są stałe. Patrz, która kreska średniej przesuwa się szybciej, gdy podnosisz kod oceny najwyższej — i dlaczego.',
      `Średnia buildu = suma kodów / liczba sesji. Przy kodzie k: build v1.4 = (${fmtInt(REST14)} + ${fmtInt(TOP14)} × k) / ${fmtInt(z2N(Z2.b14))}, build v1.5 = (${fmtInt(REST15)} + ${fmtInt(TOP15)} × k) / ${fmtInt(z2N(Z2.b15))}. Kiedy drugie jest większe?`,
      `Build v1.5 wygrywa, gdy ${fmtInt(REST15)} + ${fmtInt(TOP15)} × k > ${fmtInt(REST14)} + ${fmtInt(TOP14)} × k, czyli ${fmtInt(TOP15 - TOP14)} × k > ${fmtInt(REST14 - REST15)}, czyli k > ${fmtNum((REST14 - REST15) / (TOP15 - TOP14), 2)}. Na suwaku co ${fmtNum(Z2.slider.step, 1)} najmniejsze takie k to ${fmtNum(Z2_ANSWER, 1)}. Sprawdzenie: przy ${fmtNum(Z2_PREV, 1)} — ${sumsText(Z2_PREV)} (v1.4 nie przegrywa); przy ${fmtNum(Z2_ANSWER, 1)} — ${sumsText(Z2_ANSWER)} (v1.5 wygrywa).`,
    ],
    explanation: `O tym, który build jest „lepszy według średniej”, zdecydował umowny kod oceny najwyższej: przy ${fmtNum(Z2.slider.min, 1)} wygrywa v1.4, od ${fmtNum(Z2_ANSWER, 1)} — v1.5. Ocena środkowa to ${midText(Z2.b14)} w obu buildach przy każdym kodzie. Build v1.5 dzieli graczy: ${fmtPct(Z2.b15[4] / z2N(Z2.b15))} piątek i ${fmtPct((Z2.b15[0] + Z2.b15[1]) / z2N(Z2.b15))} ocen najwyżej ${fmtInt(RATINGS[1])}. To widać w rozkładzie ocen, a nie w średniej.`,
    check(state) {
      const s = state as Z2State;
      const k = Z2_SETTINGS.reduce((best, v) => (Math.abs(v - s.k) < Math.abs(best - s.k) ? v : best), Z2_SETTINGS[0]);
      const m14 = z2Sum(Z2.b14, k) / z2N(Z2.b14);
      const m15 = z2Sum(Z2.b15, k) / z2N(Z2.b15);
      const head = `Przy kodzie ${fmtNum(k, 1)}: średnia v1.4 = **${fmtFixed(m14, 2)}**, średnia v1.5 = **${fmtFixed(m15, 2)}**; ocena środkowa w obu: ${midText(Z2.b14)}.`;
      if (!z2Wins(k)) return { ok: false, status: `${head} Build v1.5 jeszcze nie przewyższa v1.4 — podnieś kod.` };
      const prev = Z2_SETTINGS[Z2_SETTINGS.indexOf(k) - 1];
      if (prev !== undefined && z2Wins(prev)) return { ok: false, status: `${head} Build v1.5 wygrywa, ale wygrywał już przy niższym kodzie — szukaj najmniejszego.` };
      return { ok: true, status: `${head} To najmniejszy kod na suwaku, przy którym v1.5 wygrywa.` };
    },
    samples: { correct: { kod5: Z2_ANSWER }, wrong: { kod5: Z2.slider.max } },
  },
  {
    kind: 'liczbowe',
    id: '0.2-z3',
    title: 'Ile sesji miało awarię',
    prompt: `Tabela ma ${fmtInt(Z3.rows)} sesji. \`AVG(awaria)\`, gdzie awaria to 1 albo 0, daje ${fmtNum(Z3.avg, 2)}. **Ile sesji miało awarię?**`,
    answer: Z3_ANSWER,
    tolerance: 0,
    answerText: fmtInt(Z3_ANSWER),
    mistakes: [
      { value: Math.round(Z3.avg * 100), message: 'To jest odsetek w procentach, a pytanie dotyczy liczby sesji.' },
      { value: Z3.rows - Z3_ANSWER, message: 'To liczba sesji bez awarii — średnia liczy jedynki, a jedynka znaczy „była awaria”.' },
    ],
    solution: [
      'średnia z kolumny 0/1 = liczba jedynek / liczba wierszy',
      'liczba jedynek = średnia × liczba wierszy',
      `liczba sesji z awarią = ${fmtNum(Z3.avg, 2)} × ${fmtInt(Z3.rows)} = ${fmtInt(Z3_ANSWER)}`,
    ],
    hints: [
      'Średnia z zer i jedynek to liczba jedynek podzielona przez liczbę wierszy.',
      'Odwróć ten wzór: liczba jedynek = średnia × liczba wierszy.',
      `${fmtNum(Z3.avg, 2)} × ${fmtInt(Z3.rows)} = ${fmtInt(Z3_ANSWER)}.`,
    ],
    explanation: `\`AVG(awaria)\` = ${fmtNum(Z3.avg, 2)} to odsetek: ${fmtPct(Z3.avg)} sesji miało awarię, czyli ${fmtInt(Z3_ANSWER)} z ${fmtInt(Z3.rows)}.`,
    samples: { correct: String(Z3_ANSWER), wrong: String(Math.round(Z3.avg * 100)) },
  },
  {
    kind: 'wybor',
    id: '0.2-z4',
    title: 'Działanie na znacznikach czasu',
    prompt: 'Kolumna `znacznik_startu` ma typ TIMESTAMP, obok jest `znacznik_konca`. **Które działanie daje wynik z sensem?**',
    options: [
      { id: 'roznica', text: '`znacznik_konca − znacznik_startu`', correct: true, why: 'Różnica dwóch chwil to czas trwania sesji. Nie zależy od strefy czasowej ani od tego, od kiedy liczy się czas.' },
      { id: 'suma', text: '`znacznik_startu + znacznik_konca`', correct: false, why: 'Kusi, bo dodawanie to najprostsze działanie, a w bazie znaczniki są liczbami sekund. Ale suma dwóch chwil zależy od tego, gdzie leży zero osi czasu — po zmianie strefy czasowej przesuwa się o dwie godziny zamiast o jedną.' },
      { id: 'iloraz', text: `„Start o ${fmtInt(HOUR_B)}:00 jest ${fmtInt(HOUR_B / HOUR_A)} razy późniejszy niż o ${fmtInt(HOUR_A)}:00”`, correct: false, why: `Kusi, bo ${fmtInt(HOUR_B)} / ${fmtInt(HOUR_A)} = ${fmtInt(HOUR_B / HOUR_A)}. Ale w strefie czasowej o ${fmtInt(TZ_SHIFT)} h dalej te same chwile to ${fmtInt(HOUR_B + TZ_SHIFT)}:00 i ${fmtInt(HOUR_A + TZ_SHIFT)}:00, a ${fmtInt(HOUR_B + TZ_SHIFT)} / ${fmtInt(HOUR_A + TZ_SHIFT)} ≈ ${fmtNum((HOUR_B + TZ_SHIFT) / (HOUR_A + TZ_SHIFT), 2)}. Iloraz zależy od wyboru zera.` },
      { id: 'srednia', text: `Średnia godzina startu dla ${fmtClock(Z4_LATE * 60)} i ${fmtClock(Z4_EARLY * 60)} to ${fmtClock(((Z4_LATE + Z4_EARLY) / 2) * 60)}`, correct: false, why: `Kusi, bo (${fmtNum(Z4_LATE, 1)} + ${fmtNum(Z4_EARLY, 1)}) / 2 = ${fmtNum((Z4_LATE + Z4_EARLY) / 2, 1)}. Ale godzina doby jest kołowa: po północy liczenie zaczyna się od nowa, a obie chwile leżą blisko północy, nie południa.` },
    ],
    hints: [
      'Przy każdym działaniu zmień strefę czasową o godzinę. Czy wynik nadal znaczy to samo?',
      'Przesunięcie o godzinę zmienia każdy znacznik o tyle samo. Które działanie znosi to przesunięcie?',
      `Różnica: (koniec + ${fmtInt(TZ_SHIFT)} h) − (start + ${fmtInt(TZ_SHIFT)} h) = koniec − start — przeżywa. Suma przesuwa się o ${fmtInt(2 * TZ_SHIFT)} h, iloraz się zmienia, a średnia godzin doby myli się przy północy.`,
    ],
    explanation: 'Na znacznikach czasu sens ma różnica (czas trwania) i porządek. Godzina doby to osobny przypadek: dane kołowe, jak kierunek.',
    samples: { correct: ['roznica'], wrong: ['iloraz'] },
  },
  {
    kind: 'znajdz-blad',
    id: '0.2-z5',
    title: 'Raport tygodniowy',
    prompt: 'Analityk napisał raport tygodniowy. **Zaznacz zdania, w których działanie nie pasuje do rodzaju kolumny.**',
    context: `Kolumny: \`czas_klatki_ms\` (pomiar), \`klasa_sprzetu\` (kody ${CLASS_CODES.map(fmtInt).join(', ')} dla klas ${CLASS_NAMES.join(', ')}), \`awaria\` (1 albo 0), \`kierunek_patrzenia_deg\` (kąt od północy w stopniach), \`strefa_startu\` (numery stref w kolejności Stacji).`,
    segments: [
      { id: 's1', text: `Średni czas klatki w Arenie: ${fmtNum(Z5.frame, 1)} ms.`, isError: false, why: 'Czas klatki to pomiar — średnia ma sens.' },
      {
        id: 's2',
        text: `Średnia klasa sprzętu wzrosła z ${fmtNum(Z5.hwBefore, 2)} do ${fmtNum(Z5.hwAfter, 2)}, więc gracze mają sprzęt o ${fmtPct(Z5.hwAfter / Z5.hwBefore - 1)} mocniejszy.`,
        isError: true,
        why: `${fmtNum(Z5.hwAfter, 2)} / ${fmtNum(Z5.hwBefore, 2)} ≈ ${fmtNum(Z5.hwAfter / Z5.hwBefore, 2)} to iloraz kodów porządkowych. Kody mają kolejność, ale nie odstępy ani zero — „o ${fmtPct(Z5.hwAfter / Z5.hwBefore - 1)} mocniejszy” nic nie znaczy. Trzeba porównać, ile sesji jest w każdej klasie.`,
      },
      { id: 's3', text: `Odsetek sesji z awarią, ${fmtPct(Z5.crash)}, to \`AVG(awaria)\`.`, isError: false, why: 'Średnia z zer i jedynek to odsetek — dobrze.' },
      { id: 's4', text: `Średni kierunek patrzenia to ${deg(Z5.yaw, 0)}, więc gracze patrzą na południową trybunę.`, isError: true, why: `Kierunek to dane kołowe. Zwykła średnia kątów zależy od miejsca zera: kąty skupione wokół północy mogą dać ${deg(Z5.yaw, 0)}. Kierunek średni trzeba wziąć ze strzałek.` },
      {
        id: 's5',
        text: `Typowa strefa startu to ${fmtNum(Z5.zone, 1)} — między strefami ${Z5_BETWEEN[0]} i ${Z5_BETWEEN[1]}.`,
        isError: true,
        why: `Numer strefy to etykieta. Średnia ${fmtNum(Z5.zone, 1)} zmieni się przy innej numeracji. Typową strefę podaje najczęstsza wartość (dominanta).`,
      },
    ],
    correctReasoning: `Czas klatki: średnia, dobrze. Klasa sprzętu: podaj, ile sesji jest w każdej klasie (albo klasę środkową) przed i po. Awaria: \`AVG(awaria)\` to odsetek, dobrze. Kierunek: średnia strzałek, nie liczb. Strefa startu: najczęstsza strefa i liczby sesji w strefach.`,
    hints: [
      'Przy każdym zdaniu zapytaj: jakiego rodzaju jest kolumna i czy to działanie jest na karcie dozwolonych działań.',
      'Sprawdź zdania z klasą sprzętu, kierunkiem i strefą — to kolumny, których liczby są zapisem, a nie wielkością.',
      `Błędne są zdania drugie, czwarte i piąte. Drugie dzieli kody porządkowe (${fmtNum(Z5.hwAfter, 2)} / ${fmtNum(Z5.hwBefore, 2)} ≈ ${fmtNum(Z5.hwAfter / Z5.hwBefore, 2)}), czwarte uśrednia kąty jak zwykłe liczby, piąte uśrednia numery stref. Pierwsze i trzecie są w porządku.`,
    ],
    explanation: 'W jednym raporcie trzy rodzaje błędu z karty: iloraz kodów porządkowych, zwykła średnia danych kołowych i średnia kategorii.',
    samples: { correct: ['s2', 's4', 's5'], wrong: ['s2'] },
  },
];


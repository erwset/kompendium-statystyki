/**
 * Lekcja 7.14 — drzewo wyboru testu: stałe przykładu z pytania, poziomy drzewa, reguła liścia (karta części 8),
 * dwanaście scenariuszy i proste symulacje do pułapek (t z wariancjami grup, Mann–Whitney z rang, test normalności).
 * Bez tekstów lekcji — tylko etykiety gałęzi i scenariusze, które są danymi drzewa.
 */
import type { Env } from '../../engine/types';
import { fmtCount, fmtInt } from '../../engine/format';
import { mean, ranks, variance } from '../../stats/describe';
import { normalSf, tSf } from '../../stats/dist';
import { shapiroWilk } from '../../stats/htest-fit';
import { ksTwoSample } from '../../stats/htest-two';
import type { Rng } from '../../stats/rng';
import { drawSessionDurations, drawSessionFrames, generateBeforeAfter, sessionSamples } from '../../world';
import { entriesOfPart, getEntry } from '../registry';

// ───────────────────────────── przykład z pytania lekcji ─────────────────────────────

export const Q = { before: 300, after: 250, sdBefore: 3.9, sdAfter: 6.2, samples: 180_000 } as const;
export const Q_SESSIONS = Q.before + Q.after;
/** Drugi przejazd (krok 8, zadanie 1 j): sesje testerów i awarie. */
export const SECOND = { perGroup: 12, crashesBefore: 3, crashesAfter: 0 } as const;
/** Próg „małych liczb”: oczekiwana liczba w komórce poniżej 5 → test dokładny. */
export const SMALL_EXPECTED = 5;
export const expectedCrashes = (crashes: number, inGroup: number, all: number): number => (crashes * inGroup) / all;
/** Predykcja w kroku 4 i scena par. */
export const PAIR_SECTORS = 30;
/** Zadanie 4: strefy testowe zmierzone przed i po. */
export const Z4_ZONES = 50;
/** Kotwice z 7.11 (złamana niezależność: odsetek fałszywych alarmów zamiast 5%). */
export const ALPHA = 0.05;
export const BROKEN_UNIT_ALARMS = [0.26, 0.7] as const;
/** Liczba kart testów w części 8 (bez lekcji wprowadzającej 8.C0). */
export const CARD_COUNT = entriesOfPart(8).filter((e) => !/^8\.[A-J]0$/.test(e.id)).length;

// ───────────────────────────── karty z rejestru ─────────────────────────────

export function cardTitle(id: string): string {
  const e = getEntry(id);
  if (!e) throw new Error(`7.14: brak karty ${id} w rejestrze`);
  return e.title;
}
/** „8.B3 Test t Welcha”. */
export const cardLabel = (id: string): string => `${id} ${cardTitle(id)}`;
/** Pytanie karty z rejestru („Czy średnie się różnią (rozrzuty mogą być różne)?”). */
export function cardQuestion(id: string): string {
  const scene = getEntry(id)?.scene ?? '';
  const m = /^Pytanie: (.*?)(?: Kluczowy obraz:|$)/.exec(scene);
  return m ? m[1] : scene;
}

// ───────────────────────────── poziomy drzewa ─────────────────────────────

export const LEVEL_IDS = ['typ', 'cel', 'grupy', 'miara', 'jednostka'] as const;
export type LevelId = (typeof LEVEL_IDS)[number];
export type Path = Record<LevelId, string>;
export const EMPTY_PATH: Path = { typ: '', cel: '', grupy: '', miara: '', jednostka: '' };

export const LEVELS: Record<LevelId, { title: string; short: string; options: Array<{ id: string; label: string }> }> = {
  typ: {
    title: '1. Typ danych',
    short: 'typ danych',
    options: [
      { id: 'ciagla', label: 'liczba ciągła' },
      { id: 'taknie', label: 'tak–nie' },
      { id: 'zliczenie', label: 'zliczenie w czasie obserwacji' },
      { id: 'kategoria', label: 'kategoria' },
      { id: 'przezycie', label: 'czas do zdarzenia (urwane obserwacje)' },
      { id: 'przestrzen', label: 'pozycja lub kierunek w 3D' },
    ],
  },
  cel: {
    title: '2. Co chcemy wiedzieć',
    short: 'cel',
    options: [
      { id: 'porownac', label: 'porównać grupy' },
      { id: 'norma', label: 'porównać z normą lub zakładanymi udziałami' },
      { id: 'zgodnosc', label: 'zgodność z rozkładem' },
      { id: 'zaleznosc', label: 'zależność dwóch zmiennych' },
      { id: 'trend', label: 'trend lub zmiana w szeregu' },
      { id: 'uklad', label: 'układ w przestrzeni' },
    ],
  },
  grupy: {
    title: '3. Ile grup i czy pary',
    short: 'grupy',
    options: [
      { id: 'jedna', label: 'jedna (z normą)' },
      { id: 'dwie', label: 'dwie niezależne' },
      { id: 'pary', label: 'dwie sparowane (te same jednostki)' },
      { id: 'wiele', label: 'trzy i więcej' },
    ],
  },
  miara: {
    title: '4. Miara i kształt',
    short: 'miara',
    options: [
      { id: 'srednia', label: 'średnia (dzwon albo duża próba)' },
      { id: 'srednia-ogon', label: 'średnia, mała próba z długim ogonem' },
      { id: 'zwykle', label: '„zwykle większe” (kolejność)' },
      { id: 'percentyl', label: 'percentyl: mediana, p95, p99' },
      { id: 'rozklad', label: 'cały rozkład' },
      { id: 'odsetek', label: 'odsetek, duże liczby' },
      { id: 'male', label: 'odsetek, małe liczby (oczekiwane < 5)' },
    ],
  },
  jednostka: {
    title: '5. Jednostka',
    short: 'jednostka',
    options: [
      { id: 'niezalezne', label: 'wiersz = niezależna jednostka' },
      { id: 'probki', label: 'próbki w sesjach' },
      { id: 'gracze', label: 'wiele sesji tych samych graczy' },
      { id: 'szereg', label: 'minuty jednego szeregu' },
    ],
  },
};
export const optionLabel = (level: LevelId, id: string): string => LEVELS[level].options.find((o) => o.id === id)?.label ?? id;

const NUMERIC_MEASURES = ['srednia', 'srednia-ogon', 'zwykle', 'percentyl', 'rozklad'];
const BINARY_MEASURES = ['odsetek', 'male'];

/** Czy poziom ma znaczenie dla tej gałęzi (nieistotne są w drzewie wyszarzone). Gałąź jeszcze niewybrana: poziom czeka („?”), a nie „nie dotyczy”. */
export function relevant(level: LevelId, p: Path): boolean {
  if (level === 'grupy') return !p.cel || p.cel === 'porownac';
  if (level === 'miara') return (!p.typ || p.typ === 'ciagla' || p.typ === 'taknie') && (!p.cel || p.cel === 'porownac' || p.cel === 'norma');
  return true;
}

/** Ile kolejnych poziomów ma już odpowiedź (nieistotne liczą się jako przebyte). */
export function answeredDepth(p: Path): number {
  let k = 0;
  for (const l of LEVEL_IDS) {
    if (relevant(l, p) && !p[l]) break;
    k++;
  }
  return k;
}

export interface Leaf {
  /** Karta części 8 albo null (brak karty w tym drzewie — wtedy `reason`). */
  card: string | null;
  reason: string;
  notes: string[];
}

type Table = Record<string, string | null>;
const CONT: Record<string, Table> = {
  jedna: { srednia: '8.A2', 'srednia-ogon': '8.A2', zwykle: '8.A4', percentyl: '8.A3', rozklad: '8.E2' },
  dwie: { srednia: '8.B3', 'srednia-ogon': '8.B1', zwykle: '8.B5', percentyl: '8.B9', rozklad: '8.B8' },
  pary: { srednia: '8.C1', 'srednia-ogon': '8.C4', zwykle: '8.C2', percentyl: '8.C4', rozklad: '8.C4' },
  wiele: { srednia: '8.D1', 'srednia-ogon': '8.D1', zwykle: '8.D3', percentyl: null, rozklad: null },
};
const BIN: Record<string, Table> = {
  jedna: { odsetek: '8.A6', male: '8.A5' },
  dwie: { odsetek: '8.B10', male: '8.B12' },
  pary: { odsetek: '8.C5', male: '8.C5' },
  wiele: { odsetek: '8.D8', male: '8.D8' },
};
/** Typ × cel (bez miary): karta albo powód braku. */
const SIMPLE: Record<string, Record<string, string | null>> = {
  ciagla: { zgodnosc: '8.E2', zaleznosc: '8.F1', trend: '8.G4', uklad: null },
  taknie: { zgodnosc: null, zaleznosc: '8.F4', trend: '8.G4', uklad: null },
  zliczenie: { norma: '8.A7', zgodnosc: '8.E1', zaleznosc: '8.F2', trend: '8.G4', uklad: null },
  kategoria: { norma: '8.E1', zgodnosc: '8.E1', zaleznosc: '8.D8', trend: null, uklad: null },
  przezycie: { norma: '8.I1', zgodnosc: null, zaleznosc: '8.I3', trend: null, uklad: null },
  przestrzen: { norma: '8.H8', zgodnosc: '8.H1', zaleznosc: '8.H4', trend: null, uklad: '8.H1' },
};
const COMPARE: Record<string, Table> = {
  zliczenie: { jedna: '8.A7', dwie: '8.B13', pary: null, wiele: null },
  kategoria: { jedna: '8.E1', dwie: '8.D8', pary: null, wiele: '8.D8' },
  przezycie: { jedna: '8.I1', dwie: '8.I2', pary: null, wiele: '8.I2' },
  przestrzen: { jedna: null, dwie: '8.H6', pary: null, wiele: null },
};
const NOTE: Record<string, string> = {
  '8.A2': 'Mała próba z długim ogonem: zamiast dzwonu przedział bootstrapowy (lekcja 6.8).',
  '8.B10': 'Równoważny zapis: tabela 2×2 (8.B11).',
  '8.D1': 'Przy różnych rozrzutach 8.D2, na rangach 8.D3; przy małych grupach z ogonem — tasowanie etykiet grup.',
  '8.E2': 'Test normalności nie wybiera testu (8.E4).',
  '8.F1': 'Zależność rosnąca, ale nie liniowa: 8.F2; dowolna miara związku: 8.F3.',
  '8.G4': 'Szereg ma pamięć: sąsiednie minuty są podobne (część 10).',
  '8.H6': 'Chmury pozycji: 8.H7; kierunki: 8.H8.',
  '8.H1': 'W jakiej skali skupienia: 8.H3; gdzie gorące miejsca: 8.H5.',
};
/** Testy rangowe pytają o kolejność wartości („zwykle większe”), nie o medianę — o medianę pyta gałąź percentyli. */
export const ORDER_NOTE = 'Test rangowy odpowiada na pytanie o kolejność wartości („zwykle większe”), nie „czy mediana się zmieniła” — o medianę pytaj w gałęzi percentyli.';
const MEDIAN_NOTE: Record<string, string> = {
  dwie: 'Gdy chodzi o medianę: także test mediany Mooda (8.B7) albo bootstrap różnicy median (8.B2).',
  pary: 'Mediana różnic w parach: test znaków dla par (8.C3) albo test permutacyjny dla par (8.C4) z medianą jako miarą.',
};
const UNIT_NOTE: Record<string, string> = {
  probki: 'Próbki w sesjach: najpierw średnia po sesja_id albo tasowanie całych sesji (lekcje 6.9 i 7.1).',
  gracze: 'Wiele sesji tych samych graczy: jednostką jest gracz, agreguj po uzytkownik.',
};

/** Liść drzewa dla pełnej ścieżki. Pusta karta z powodem, gdy ścieżka niepełna albo bez karty. */
export function leafFor(p: Path): Leaf {
  const notes: string[] = [];
  if (answeredDepth(p) < LEVEL_IDS.length) return { card: null, reason: 'Odpowiedz na wszystkie aktywne pytania.', notes };
  if (p.jednostka === 'szereg' && p.cel !== 'trend') {
    return { card: null, reason: 'Minuty jednego szeregu nie są niezależne: przerwany szereg (lekcja 11.7) albo metody części 10.', notes };
  }
  let card: string | null | undefined;
  let reason = 'Ta gałąź nie ma karty w tym drzewie — zajrzyj do spisu części 8.';
  const g = p.cel === 'norma' ? 'jedna' : p.grupy;
  if (relevant('miara', p)) {
    const okSet = p.typ === 'ciagla' ? NUMERIC_MEASURES : BINARY_MEASURES;
    if (!okSet.includes(p.miara)) {
      return { card: null, reason: p.typ === 'ciagla' ? 'Odsetek to miara dla danych tak–nie.' : 'Dane tak–nie streszcza odsetek.', notes };
    }
    card = (p.typ === 'ciagla' ? CONT : BIN)[g][p.miara];
    if (card === null) reason = 'Dla wielu grup porównuj parami z poprawką (lekcje 7.8 i 8.D4).';
  } else if (p.cel === 'porownac' && p.typ !== 'ciagla' && p.typ !== 'taknie') {
    card = COMPARE[p.typ][g];
  } else {
    card = SIMPLE[p.typ][p.cel];
  }
  if (!card) return { card: null, reason, notes };
  if (NOTE[card]) notes.push(NOTE[card]);
  if (UNIT_NOTE[p.jednostka]) notes.push(UNIT_NOTE[p.jednostka]);
  if (p.typ === 'ciagla' && p.miara === 'zwykle') notes.push(ORDER_NOTE);
  if (p.typ === 'ciagla' && p.miara === 'percentyl' && MEDIAN_NOTE[g]) notes.push(MEDIAN_NOTE[g]);
  if (p.cel === 'porownac') notes.push('Przy porównaniu przed/po: trend, dzień tygodnia i skład udają efekt (lekcja 11.4).');
  return { card, reason: '', notes };
}

export const LESSON_PATH: Path = { typ: 'ciagla', cel: 'porownac', grupy: 'dwie', miara: 'srednia', jednostka: 'probki' };
export const SECOND_PATH: Path = { typ: 'taknie', cel: 'porownac', grupy: 'dwie', miara: 'male', jednostka: 'niezalezne' };

// ───────────────────────────── dwanaście scenariuszy ─────────────────────────────

export interface Scenario {
  id: string;
  card: string;
  path: Path;
  /** Liczby ze specyfikacji (zadanie 1). */
  base: readonly number[];
  /** Inne przebranie liczbowe (piaskownica). */
  vary(r: Rng): number[];
  text(n: readonly number[]): string;
  why: string;
}
const P = (typ: string, cel: string, grupy: string, miara: string, jednostka: string): Path => ({ typ, cel, grupy, miara, jednostka });
const crashes = (k: number): string => fmtCount(k, 'awaria', 'awarie', 'awarii');

export const SCENARIOS: Scenario[] = [
  {
    id: 'a', card: '8.B3', path: P('ciagla', 'porownac', 'dwie', 'srednia', 'niezalezne'), base: [300, 250],
    vary: (r) => [r.int(15, 40) * 10, r.int(12, 40) * 10],
    text: (n) => `Średni czas klatki w Arenie: ${fmtInt(n[0])} sesji przed wdrożeniem i ${fmtInt(n[1])} po; po wdrożeniu rozrzut wyraźnie większy.`,
    why: 'Liczba ciągła → porównać grupy → dwie niezależne → średnia przy setkach sesji (dzwon średnich) → sesja. Różne rozrzuty, więc osobne błędy standardowe, nie wspólne odchylenie.',
  },
  {
    id: 'b', card: '8.B10', path: P('taknie', 'porownac', 'dwie', 'odsetek', 'niezalezne'), base: [6000, 6000],
    vary: (r) => [r.int(30, 90) * 100, r.int(30, 90) * 100],
    text: (n) => `Odsetek sesji z awarią: ${fmtInt(n[0])} sesji przed wdrożeniem i ${fmtInt(n[1])} po.`,
    why: 'Tak–nie → porównać grupy → dwie niezależne → odsetek przy dużych liczbach. Ten sam wynik da chi-kwadrat 2×2 (8.B11), tylko zapisany jako tabela.',
  },
  {
    id: 'c', card: '8.C1', path: P('ciagla', 'porownac', 'pary', 'srednia', 'niezalezne'), base: [30],
    vary: (r) => [r.int(20, 60)],
    text: (n) => `Te same ${fmtInt(n[0])} sektorów Stacji: średni czas klatki każdego sektora przed i po wdrożeniu.`,
    why: 'Liczba ciągła → porównać grupy → pary, bo każdy sektor ma wartość przed i po → średnia zmiana na sektor → sektor.',
  },
  {
    id: 'd', card: '8.B13', path: P('zliczenie', 'porownac', 'dwie', '', 'niezalezne'), base: [48, 120, 30, 60],
    vary: (r) => [r.int(20, 80), r.int(8, 20) * 10, r.int(15, 60), r.int(4, 12) * 10],
    text: (n) => `Błędy renderowania: ${fmtInt(n[0])} w ${fmtInt(n[1])} godzinach gry przed wdrożeniem, ${fmtInt(n[2])} w ${fmtInt(n[3])} godzinach po.`,
    why: 'Zliczenie w czasie obserwacji → porównać grupy → dwa okresy o różnej długości: porównujemy tempo błędów na godzinę, nie surowe liczby.',
  },
  {
    id: 'e', card: '8.B9', path: P('ciagla', 'porownac', 'dwie', 'percentyl', 'niezalezne'), base: [2000, 2000],
    vary: (r) => [r.int(10, 50) * 100, r.int(10, 50) * 100],
    text: (n) => `Czy p95 czasu klatki się zmienił? ${fmtInt(n[0])} sesji przed i ${fmtInt(n[1])} po.`,
    why: 'Liczba ciągła → porównać grupy → dwie niezależne → miarą jest percentyl, a nie średnia.',
  },
  {
    id: 'f', card: '8.B8', path: P('ciagla', 'porownac', 'dwie', 'rozklad', 'niezalezne'), base: [1500, 1500],
    vary: (r) => [r.int(5, 30) * 100, r.int(5, 30) * 100],
    text: (n) => `Czy zmienił się cały rozkład długości sesji, nie tylko średnia? ${fmtInt(n[0])} sesji przed i ${fmtInt(n[1])} po.`,
    why: 'Liczba ciągła → porównać grupy → dwie niezależne → miarą jest cały rozkład (największy odstęp między schodkami).',
  },
  {
    id: 'g', card: '8.D1', path: P('ciagla', 'porownac', 'wiele', 'srednia', 'niezalezne'), base: [200],
    vary: (r) => [r.int(10, 40) * 10],
    text: (n) => `Średni czas klatki w trzech klasach sprzętu, po ${fmtInt(n[0])} sesji w każdej, podobne rozrzuty: czy któraś klasa odstaje?`,
    why: 'Liczba ciągła → porównać grupy → trzy grupy → średnia przy dużych grupach. Przy różnych rozrzutach analiza wariancji Welcha (8.D2), na rangach Kruskal–Wallis (8.D3).',
  },
  {
    id: 'h', card: '8.E1', path: P('kategoria', 'norma', '', '', 'niezalezne'), base: [5],
    vary: (r) => [r.int(2, 10)],
    text: (n) => `Udziały sześciu stref startowych w losowej próbie ${fmtInt(n[0])}% sesji kontra znane udziały całej Stacji.`,
    why: 'Kategoria → porównać z zakładanymi udziałami → liczebności w kategoriach kontra oczekiwane.',
  },
  {
    id: 'i', card: '8.G4', path: P('ciagla', 'trend', '', '', 'szereg'), base: [24],
    vary: (r) => [r.int(6, 48)],
    text: (n) => `Czy w minutowym szeregu FPS z ostatnich ${fmtInt(n[0])} godzin jest trend?`,
    why: 'Liczba ciągła → trend w szeregu → jednostką jest minuta jednego szeregu, a sąsiednie minuty są podobne (część 10).',
  },
  {
    id: 'j', card: '8.B12', path: P('taknie', 'porownac', 'dwie', 'male', 'niezalezne'), base: [12, 3, 12, 0],
    vary: (r) => {
      const n = r.int(8, 15);
      return [n, r.int(2, 4), n, r.int(0, 1)];
    },
    text: (n) => `Awaria tak/nie: ${fmtInt(n[0])} sesji testerów przed (${crashes(n[1])}) i ${fmtInt(n[2])} po (${crashes(n[3])}).`,
    why: 'Tak–nie → porównać grupy → dwie niezależne → małe liczby: oczekiwana liczba awarii w komórce jest mniejsza niż 5, więc test dokładny.',
  },
  {
    id: 'k', card: '8.I2', path: P('przezycie', 'porownac', 'dwie', '', 'niezalezne'), base: [800],
    vary: (r) => [r.int(3, 12) * 100],
    text: (n) => `Czas do porzucenia gry dla dwóch buildów, po ${fmtInt(n[0])} graczy; część graczy wciąż gra.`,
    why: 'Czas do zdarzenia z urwanymi obserwacjami → porównać grupy → dwie krzywe przetrwania. Średnia z urwanych czasów byłaby zaniżona.',
  },
  {
    id: 'l', card: '8.B1', path: P('ciagla', 'porownac', 'dwie', 'srednia-ogon', 'probki'), base: [50000, 12, 12],
    vary: (r) => [r.int(20, 80) * 1000, r.int(8, 15), r.int(8, 15)],
    text: (n) => `Średni czas klatki: ${fmtInt(n[0])} próbek z ${fmtInt(n[1])} sesji przed i ${fmtInt(n[2])} po; średnie sesji mają długi ogon (kilka sesji na słabym sprzęcie).`,
    why: 'Liczba ciągła → porównać grupy → dwie niezależne → średnia, ale po agregacji zostaje kilkanaście sesji z długim ogonem → jednostka: sesja. Tasujemy całe sesje, nie próbki.',
  },
];

// ───────────────────────────── rysunki do kroków (z ziarna) ─────────────────────────────

export const STREAM_DRAW = 1;
export interface Drawing {
  typRows: Array<{ ms: number; crash: boolean; errors: number }>;
  groups: { before: number[]; after: number[] };
  pairs: { before: number[]; after: number[] };
  tail: number[];
  sessions: Array<{ group: 0 | 1; samples: number[]; mean: number }>;
}
export const TYP_ROWS = 6, GROUP_SESSIONS = 20, TAIL_SESSIONS = 300, SAMPLE_SESSIONS = 4, SAMPLES_SHOWN = 12;

export function drawDrawing(env: Env): Drawing {
  const r = env.rng(STREAM_DRAW);
  const [r1, r2, r3, r4, r5] = [r.fork(), r.fork(), r.fork(), r.fork(), r.fork()];
  const ms = drawSessionFrames(TYP_ROWS, r1, { zone: 'arena', decimals: 1 }).frameMs;
  const typRows = Array.from(ms, (v) => ({ ms: v, crash: r1.bool(0.15), errors: r1.int(0, 4) }));
  const g = generateBeforeAfter({ sessionsPerGroup: GROUP_SESSIONS }, r2).frameMs;
  const groups = { before: Array.from(g.slice(0, GROUP_SESSIONS)), after: Array.from(g.slice(GROUP_SESSIONS)) };
  const base = Array.from({ length: PAIR_SECTORS }, () => r3.normal(20, 3));
  const pairs = { before: base.map((b) => b + r3.normal(0, 0.8)), after: base.map((b) => b - 1 + r3.normal(0, 0.8)) };
  const tail = Array.from(drawSessionDurations(TAIL_SESSIONS, r4));
  const d = generateBeforeAfter({ sessionsPerGroup: SAMPLE_SESSIONS, samplesPerSession: SAMPLES_SHOWN }, r5);
  const sessions = Array.from({ length: 2 * SAMPLE_SESSIONS }, (_, i) => ({
    group: d.group[i] as 0 | 1, samples: Array.from(sessionSamples(d, i)), mean: d.frameMs[i],
  }));
  return { typRows, groups, pairs, tail, sessions };
}

// ───────────────────────────── proste testy do symulacji pułapek ─────────────────────────────

/** p dwustronne testu t: osobne wariancje (Welch) albo wspólna (Student). */
export function tTestP(a: ArrayLike<number>, b: ArrayLike<number>, equalVar: boolean): number {
  const na = a.length, nb = b.length, va = variance(a, 1), vb = variance(b, 1);
  const diff = mean(b) - mean(a);
  let se: number, df: number;
  if (equalVar) {
    const pooled = ((na - 1) * va + (nb - 1) * vb) / (na + nb - 2);
    se = Math.sqrt(pooled * (1 / na + 1 / nb));
    df = na + nb - 2;
  } else {
    const qa = va / na, qb = vb / nb;
    se = Math.sqrt(qa + qb);
    df = (qa + qb) ** 2 / ((qa * qa) / (na - 1) + (qb * qb) / (nb - 1));
  }
  return Math.min(1, 2 * tSf(Math.abs(diff / se), df));
}

/** p dwustronne Manna–Whitneya z rang (dzwon z poprawką na ciągłość; dane ciągłe — bez remisów). */
export function mannWhitneyP(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const na = a.length, nb = b.length;
  const all = new Float64Array(na + nb);
  for (let i = 0; i < na; i++) all[i] = a[i];
  for (let i = 0; i < nb; i++) all[na + i] = b[i];
  const rk = ranks(all);
  let ra = 0;
  for (let i = 0; i < na; i++) ra += rk[i];
  const u = ra - (na * (na + 1)) / 2, mu = (na * nb) / 2, sigma = Math.sqrt((na * nb * (na + nb + 1)) / 12);
  const z = (Math.abs(u - mu) - 0.5) / sigma;
  return Math.min(1, 2 * normalSf(Math.max(0, z)));
}

export const ksP = (a: ArrayLike<number>, b: ArrayLike<number>): number => ksTwoSample(a, b).pValue;
export const normalityRejects = (xs: ArrayLike<number>): boolean => shapiroWilk(xs).pValue < ALPHA;

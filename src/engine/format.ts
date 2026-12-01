/**
 * Liczby po polsku: przecinek dziesiętny, wąska spacja nierozdzielająca między tysiącami,
 * prawdziwy znak minus (−, U+2212) zamiast łącznika.
 *
 * Wszystkie funkcje są czyste i nie zależą od ustawień regionalnych systemu
 * (dlatego bez Intl.NumberFormat — wynik ma być identyczny w przeglądarce i w testach w Node).
 */

/** Wąska spacja nierozdzielająca (U+202F) — separator tysięcy. */
export const THIN_NBSP = ' ';
/** Znak minus (U+2212). */
export const MINUS = '−';
/** Co pokazujemy, gdy liczby nie da się policzyć (np. dzielenie 0 / 0). */
export const NO_VALUE = '—';

const DEFAULT_MAX_DIGITS = 2;
const MAX_DIGITS = 12;

function clampDigits(digits: number): number {
  if (!Number.isFinite(digits)) return 0;
  return Math.min(MAX_DIGITS, Math.max(0, Math.round(digits)));
}

/**
 * Zaokrąglenie „szkolne" (połówki w górę co do wartości bezwzględnej) do podanej liczby miejsc.
 * Zwykłe toFixed potrafi zaokrąglić 1,005 do 1,00, bo 1,005 w zapisie dwójkowym to 1,00499999…;
 * mnożenie przez (1 + epsilon) cofa ten drobny niedomiar.
 * Zwraca napis z kropką dziesiętną i dokładnie `digits` miejscami, bez znaku.
 */
function roundAbs(abs: number, digits: number): string {
  if (abs >= 1e15) return abs.toFixed(digits); // za duże na dokładność po przecinku — bez korekty
  const scale = 10 ** digits;
  const rounded = Math.round(abs * scale * (1 + Number.EPSILON)) / scale;
  return rounded.toFixed(digits);
}

/** Wstawia separator tysięcy do ciągu cyfr części całkowitej. */
function groupThousands(intDigits: string): string {
  if (!/^\d+$/.test(intDigits)) return intDigits; // np. zapis wykładniczy bardzo dużych liczb
  let out = '';
  for (let i = 0; i < intDigits.length; i++) {
    if (i > 0 && (intDigits.length - i) % 3 === 0) out += THIN_NBSP;
    out += intDigits[i];
  }
  return out;
}

/** Wspólny rdzeń: znak, grupowanie tysięcy, przecinek. `trim` — obetnij końcowe zera po przecinku. */
function formatCore(x: number, digits: number, trim: boolean): string {
  if (Number.isNaN(x)) return NO_VALUE;
  if (x === Infinity) return '∞';
  if (x === -Infinity) return `${MINUS}∞`;
  const d = clampDigits(digits);
  const fixed = roundAbs(Math.abs(x), d);
  let [intPart, fracPart = ''] = fixed.split('.');
  if (trim) fracPart = fracPart.replace(/0+$/, '');
  const isZero = /^0*$/.test(intPart) && /^0*$/.test(fracPart);
  const sign = x < 0 && !isZero ? MINUS : ''; // „−0" i „−0,00" nie istnieją
  return sign + groupThousands(intPart) + (fracPart ? `,${fracPart}` : '');
}

/**
 * Liczba z co najwyżej `maxDigits` miejscami po przecinku (domyślnie 2), bez zbędnych zer:
 * 1234.5 → „1 234,5", 0.30 → „0,3", 2 → „2".
 */
export function fmtNum(x: number, maxDigits: number = DEFAULT_MAX_DIGITS): string {
  return formatCore(x, maxDigits, true);
}

/** Liczba z DOKŁADNIE `digits` miejscami po przecinku: 0.3 → „0,30". */
export function fmtFixed(x: number, digits: number): string {
  return formatCore(x, digits, false);
}

/** Liczba całkowita (zaokrąglona) z separatorem tysięcy: 10000 → „10 000". */
export function fmtInt(n: number): string {
  return formatCore(n, 0, false);
}

/** Ułamek jako procent: 0.161 → „16%"; z digits = 1 → „16,1%" (zawsze dokładnie tyle miejsc). */
export function fmtPct(x: number, digits: number = 0): string {
  if (!Number.isFinite(x)) return formatCore(x, 0, false);
  return `${formatCore(x * 100, digits, false)}%`;
}

/**
 * Liczba ze znakiem: „+1,8" / „−1,8"; zero bez znaku.
 * Z podanym `digits` — dokładnie tyle miejsc po przecinku; bez — jak fmtNum (do 2 miejsc, bez zbędnych zer).
 */
export function fmtSigned(x: number, digits?: number): string {
  const body = digits === undefined ? fmtNum(x) : fmtFixed(x, digits);
  if (!Number.isFinite(x)) return body;
  // Znak plus tylko wtedy, gdy po zaokrągleniu zostało coś różnego od zera.
  return x > 0 && /[1-9]/.test(body) ? `+${body}` : body;
}

/** Wartość p: trzy miejsca po przecinku („0,013"); poniżej 0,001 → „< 0,001". */
export function fmtP(p: number): string {
  if (!Number.isFinite(p)) return NO_VALUE;
  if (p < 0.001) return '< 0,001';
  return fmtFixed(p, 3);
}

/** Ułamek zapisany jako dzielenie: „19 / 118". */
export function fmtFraction(a: number, b: number): string {
  return `${fmtNum(a)} / ${fmtNum(b)}`;
}

// ───────────────────────────── odmiana przez liczby ─────────────────────────────

/**
 * Polska odmiana rzeczownika przy liczbie: 1 przycięcie, 2–4 przycięcia, 5–21 przycięć, 22 przycięcia…
 *   plural(3, 'świat', 'światy', 'światów') → 'światy'
 * Liczby ujemne odmieniają się jak dodatnie.
 * Ułamki: po polsku rzeczownik stoi wtedy w dopełniaczu liczby pojedynczej („1,5 wejścia", „0,5 świata",
 * „1,9 raza") — podaj tę formę jako piąty argument:
 *   plural(1.5, 'wejście', 'wejścia', 'wejść', 'wejścia') → 'wejścia'
 * Bez piątego argumentu liczba niecałkowita dostaje formę „wielu" (trzecią) — jak dotąd.
 */
export function plural(n: number, one: string, few: string, many: string, fraction: string = many): string {
  const abs = Math.abs(n);
  if (!Number.isInteger(abs)) return fraction;
  if (abs === 1) return one;
  const last = abs % 10;
  const lastTwo = abs % 100;
  if (last >= 2 && last <= 4 && !(lastTwo >= 12 && lastTwo <= 14)) return few;
  return many;
}

/**
 * Liczba całkowita razem z odmienionym rzeczownikiem: fmtCount(1200, 'wejście', 'wejścia', 'wejść') → „1 200 wejść".
 * Forma rzeczownika pasuje do liczby POKAZANEJ (zaokrąglonej), więc 2,0000001 daje „2 wejścia", a nie „2 wejść".
 */
export function fmtCount(n: number, one: string, few: string, many: string): string {
  const shown = Number.isFinite(n) ? Math.round(n) : n;
  return `${fmtInt(shown)} ${plural(shown, one, few, many)}`;
}

/**
 * Krotność słowami: „1,9 raza", ale „2 razy", „10 razy" i „1 raz". Odmiana według liczby POKAZANEJ
 * (po zaokrągleniu do `digits` miejsc): ułamek bierze dopełniacz liczby pojedynczej.
 */
export function krotnie(x: number, digits: number = 1): string {
  const text = fmtNum(x, digits);
  if (text.includes(',')) return `${text} raza`;
  const shown = Number.isFinite(x) ? Math.round(x) : x;
  return `${text} ${plural(shown, 'raz', 'razy', 'razy')}`;
}

/**
 * Liczba razem z rzeczownikiem w przypadku zależnym (dopełniacz, celownik, narzędnik, miejscownik):
 * przy 1 — liczba pojedyncza, przy każdej innej liczbie całkowitej — mnoga („przy 1 sesji”, „przy 2 sesjach”,
 * „przy 1 200 sesjach”). Ułamek bierze dopełniacz liczby pojedynczej — podaj go jako `fraction`, gdy różni się
 * od `sg` („w 1,5 świata”, ale „w 1 świecie”). Liczba całkowita z separatorem tysięcy; ułamek do `digits` miejsc.
 *   fmtCountCase(10, 'sesji', 'sesjach') → „10 sesjach”;  fmtCountCase(1.5, 'świecie', 'światach', 'świata', 1) → „1,5 świata”
 */
export function fmtCountCase(n: number, sg: string, pl: string, fraction: string = sg, digits: number = 0): string {
  const text = fmtNum(n, digits);
  if (text.includes(',')) return `${text} ${fraction}`;
  const shown = Number.isFinite(n) ? Math.round(n) : n;
  return `${fmtInt(shown)} ${Math.abs(shown) === 1 ? sg : pl}`;
}

/**
 * Forma czasownika (albo przymiotnika) zgodna z liczbą podmiotu: 1 — liczba pojedyncza, 2–4 (bez 12–14) — mnoga,
 * 5+ i ułamki — 3. os. l. poj. rodzaju nijakiego. To ta sama reguła co `plural`, ale ułamek zawsze bierze formę „wielu”.
 *   `${fmtCount(n, 'sesja', 'sesje', 'sesji')} ${verbFor(n, 'trwała', 'trwały', 'trwało')}` → „1 sesja trwała”, „3 sesje trwały”, „5 sesji trwało”
 */
export function verbFor(n: number, one: string, few: string, many: string): string {
  // jak fmtCount: błąd zaokrąglenia (0,1 × 30 = 3,0000000000000004) nie robi z liczby całkowitej ułamka
  const v = Number.isFinite(n) ? n : 0;
  const r = Math.round(v);
  return plural(Math.abs(v - r) < 1e-6 ? r : v, one, few, many, many);
}

/** Polskie wyliczenie: „a”, „a i b”, „a, b i c” (spójnik do zmiany, np. 'albo'). */
export function fmtList(items: readonly string[], conj: string = 'i'): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} ${conj} ${items[items.length - 1]}`;
}

/**
 * Kąt w stopniach: „12,5°”. Kierunek tuż pod 360°, który po zaokrągleniu dałby „360°”, zapisuje się jako „0°”
 * (na kole to ten sam kierunek). Z `wrap: true` kąt jest najpierw sprowadzany do 0…360 (−10 → „350°”, 370 → „10°”);
 * bez niego różnice kątów (także ujemne) zostają bez zmian.
 */
export function fmtDeg(x: number, digits: number = 1, opts: { wrap?: boolean } = {}): string {
  const v = opts.wrap && Number.isFinite(x) ? ((x % 360) + 360) % 360 : x;
  const t = fmtNum(v, digits);
  // tylko wartość poniżej 360, która zaokrągla się do 360 — samo 360 (np. pełny obrót) zostaje „360°”
  return `${t === fmtNum(360, digits) && v < 360 ? '0' : t}°`;
}

/**
 * Dwa odsetki, które razem dają dokładnie 100% także po zaokrągleniu: pierwszy z `part` (ułamek 0…1),
 * drugi = 100% − pierwszy, liczone w jednostkach ostatniego miejsca. Np. fmtPctPair(0.6666) → [„67%”, „33%”];
 * fmtPctPair(0.12345, 1) → [„12,3%”, „87,7%”]. `part` spoza 0…1 jest przycinany.
 */
export function fmtPctPair(part: number, digits: number = 0): [string, string] {
  if (!Number.isFinite(part)) return [fmtPct(part, digits), fmtPct(part, digits)];
  const d = clampDigits(digits);
  const whole = 100 * 10 ** d;
  const first = Math.round(Math.min(1, Math.max(0, part)) * whole * (1 + Number.EPSILON));
  return [fmtPct(first / whole, d), fmtPct((whole - first) / whole, d)];
}

/**
 * Wybrane wartości siatki zebrane w ciągłe odcinki: sąsiednie na siatce `grid` łączą się w jeden [od, do].
 * Wartości spoza siatki są pomijane; kolejność — jak na siatce.
 *   gridRuns([2, 3, 4.5, 6], [1, 2, 3, 4.5, 5, 6]) → [[2, 4.5], [6, 6]]
 */
export function gridRuns(values: readonly number[], grid: readonly number[]): Array<[number, number]> {
  const picked = new Set(values);
  const out: Array<[number, number]> = [];
  let open = false;
  for (const g of grid) {
    if (!picked.has(g)) {
      open = false;
      continue;
    }
    if (open) out[out.length - 1][1] = g;
    else out.push([g, g]);
    open = true;
  }
  return out;
}

/**
 * Odcinki siatki słowami: „od 2 do 4,5 ms i 6 ms”. `fmt` zapisuje samą liczbę (domyślnie fmtNum), `unit` stoi
 * po każdym końcu odcinka. Przyjmuje odcinki z `gridRuns` albo wprost wartości i siatkę:
 *   fmtRuns(gridRuns(wybrane, siatka), { unit: 'ms' })
 */
export function fmtRuns(runs: ReadonlyArray<readonly [number, number]>, opts: { unit?: string; fmt?: (v: number) => string; conj?: string } = {}): string {
  const f = opts.fmt ?? ((v: number) => fmtNum(v));
  const u = opts.unit ? ` ${opts.unit}` : '';
  return fmtList(
    runs.map(([a, b]) => (a === b ? `${f(a)}${u}` : `od ${f(a)} do ${f(b)}${u}`)),
    opts.conj,
  );
}

// ───────────────────────────── czytanie liczb wpisanych przez użytkownika ─────────────────────────────

/** Wszystkie odmiany spacji, jakie mogą trafić do pola tekstowego (zwykła, twarda, wąska, tabulator…). */
const SPACES = /[\s  -   ]+/g;
/** Znaki używane jako minus: znak minus, półpauza, pauza, łącznik nierozdzielający. */
const MINUS_LIKE = /[−–—‑‒﹣－]/g;

/** Jedna liczba bez znaku procentu i bez dzielenia, np. „1 234,5", „−2", „.5", „1e-3". */
function parsePlain(raw: string): number | null {
  let s = raw.trim();
  if (s === '') return null;

  let sign = 1;
  if (s[0] === '-' || s[0] === '+') {
    if (s[0] === '-') sign = -1;
    s = s.slice(1).trim();
  }

  // Spacje wewnątrz liczby wolno stawiać tylko jako separator tysięcy („1 234 567,5"), nie „1 2".
  if (/ /.test(s)) {
    if (!/^\d{1,3}( \d{3})+([.,]\d*)?$/.test(s)) return null;
    s = s.replace(/ /g, '');
  }

  // Wykładnik („1e-3") odkładamy na bok.
  let exponent = '';
  const expMatch = /^(.*\d[.,]?)(e[+-]?\d+)$/i.exec(s);
  if (expMatch) {
    s = expMatch[1];
    exponent = expMatch[2];
  }

  const commas = (s.match(/,/g) ?? []).length;
  const dots = (s.match(/\./g) ?? []).length;
  if (commas > 0 && dots > 0) {
    // Oba znaki naraz: ostatni jest dziesiętny, wcześniejszy rozdziela tysiące („1.234,5" albo „1,234.5").
    const decimalSep = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
    const groupSep = decimalSep === ',' ? '.' : ',';
    if ((decimalSep === ',' ? commas : dots) !== 1) return null;
    const [intPart, fracPart] = s.split(decimalSep);
    const groups = intPart.split(groupSep);
    if (!/^\d{1,3}$/.test(groups[0]) || groups.slice(1).some((g) => !/^\d{3}$/.test(g))) return null;
    s = `${groups.join('')}.${fracPart}`;
  } else if (commas + dots > 1) {
    return null; // „1,2,3" — nie wiadomo, o co chodzi
  } else {
    s = s.replace(',', '.'); // jeden znak (przecinek albo kropka) = dziesiętny
  }

  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const value = Number(s + exponent);
  if (!Number.isFinite(value)) return null;
  return sign * value;
}

/**
 * Usuwa jednostkę dopisaną na końcu wpisu („1,8 ms" przy unit = 'ms', „16 razy" przy unit = 'razy'),
 * żeby dało się odczytać samą liczbę. Wielkość liter bez znaczenia; bez jednostki — tekst bez zmian.
 * Przy unit = '%' zdejmuje też znak procentu: „30%" → „30" (odpowiedź jest wtedy w punktach procentowych).
 */
export function stripUnit(text: string, unit: string | undefined): string {
  const u = unit?.trim();
  if (!u) return text;
  const t = text.trim();
  if (t.toLowerCase().endsWith(u.toLowerCase())) return t.slice(0, t.length - u.length);
  return text;
}

/**
 * Zamienia tekst wpisany przez użytkownika na liczbę. Przyjmuje:
 *   „0,3", „0.3", „30%", „30 %", „18/60", „ 13 / 1000 ", „1 234,5", „−2", „+5", „1e-3".
 * Procent dzieli wynik przez 100. Zwraca null, gdy tekstu nie da się odczytać jako jednej liczby
 * (pusty, z literami, dzielenie przez zero, dwa ukośniki…).
 */
export function parseNumber(text: string): number | null {
  if (typeof text !== 'string') return null;
  let s = text.replace(MINUS_LIKE, '-').replace(SPACES, ' ').trim();
  if (s === '') return null;

  let percent = false;
  if (s.endsWith('%')) {
    percent = true;
    s = s.slice(0, -1).trim();
  }
  if (s.includes('%')) return null;

  const parts = s.split('/');
  if (parts.length > 2) return null;

  let value: number;
  if (parts.length === 2) {
    const a = parsePlain(parts[0]);
    const b = parsePlain(parts[1]);
    if (a === null || b === null || b === 0) return null;
    value = a / b;
  } else {
    const a = parsePlain(parts[0]);
    if (a === null) return null;
    value = a;
  }

  if (percent) value /= 100;
  if (!Number.isFinite(value)) return null;
  return value === 0 ? 0 : value; // bez „−0"
}

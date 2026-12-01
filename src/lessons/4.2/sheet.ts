/**
 * Lekcja 4.2 — ściąga. Kod Pythona uruchomiony w tej postaci (wyniki w komentarzach liczone z tych samych stałych
 * co lekcja); SQL sprawdzony pod składnię BigQuery, lokalnie nieuruchamiany.
 */
import { fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { DIGITS, SEED0, digitStats, orbit, stateCount } from './model';

const O1 = orbit(SEED0, DIGITS);
const S4 = digitStats(DIGITS);
const N4 = stateCount(DIGITS);
const HALF = 10 ** (DIGITS / 2);
/** Liczba w kodzie Pythona z podkreśleniem w tysiącach: 10_000. */
const py = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '_');
/** Ile kroków ciągu liczy zapytanie rekurencyjne (więcej niż liczba różnych stanów z ziarna). */
const SQL_STEPS = 200;

export const sheet: Sheet = {
  words: [
    {
      name: 'nowy stan',
      formula: 'środkowe cyfry (stan², zapisany podwójną liczbą cyfr)',
      note: `Dla ${fmtInt(DIGITS)} cyfr: kwadrat zapisany ${fmtInt(2 * DIGITS)} cyframi z zerami z przodu, środkowe ${fmtInt(DIGITS)}. W lekcji: ${SEED0} × ${SEED0} = ${fmtInt(SEED0 * SEED0)} → \`${String(SEED0 * SEED0).padStart(2 * DIGITS, '0')}\` → ${String(O1.sequence[1]).padStart(DIGITS, '0')}.`,
    },
    {
      name: 'liczba różnych stanów',
      formula: 'dobieg + długość pętli',
      note: `Z ziarna ${SEED0}: ${fmtInt(O1.tailLength)} + ${fmtInt(O1.cycleLength ?? 0)} = ${fmtInt(O1.sequence.length)}.`,
    },
    {
      name: 'wykorzystana część stanów',
      formula: 'średnia liczba różnych stanów / liczba możliwych stanów',
      note: `Dla wszystkich ziaren o ${fmtInt(DIGITS)} cyfrach: ${fmtNum(S4.mean, 1)} / ${fmtInt(N4)} ≈ ${fmtNum((S4.mean / N4) * 100, 2)}%.`,
    },
  ],
  symbols: [
    { tex: 'x_{n+1} = \\left\\lfloor \\frac{x_n^2}{10^{2}} \\right\\rfloor \\bmod 10^{4}', words: 'kwadrat stanu, odetnij dwie ostatnie cyfry, z reszty zostaw cztery ostatnie; x z numerem n to stan po n krokach' },
    { tex: '\\lfloor a \\rfloor', words: 'zaokrąglij a w dół do liczby całkowitej' },
    { tex: 'a \\bmod m', words: 'reszta z dzielenia a przez m — tu: cztery ostatnie cyfry' },
  ],
  english: [
    { pl: 'metoda środka kwadratu', en: 'middle-square method' },
    { pl: 'dobieg', en: 'tail' },
    { pl: 'pętla', en: 'cycle' },
    { pl: 'graf przejść', en: 'functional graph' },
  ],
  python: [
    {
      title: 'Krok przepisu, dobieg i pętla, wszystkie ziarna',
      code: `def ms(x):
    return (x * x // ${HALF}) % ${py(N4)}

def orbita(ziarno):
    seen = {}            # stan -> numer kroku, w którym pojawił się pierwszy raz
    ciag = []
    x = ziarno
    while x not in seen:
        seen[x] = len(ciag)
        ciag.append(x)
        x = ms(x)
    dobieg = seen[x]
    return ciag, dobieg, len(ciag) - dobieg

ciag, dobieg, petla = orbita(${SEED0})
print(len(ciag), dobieg, petla)

# każde ziarno, jakie może dostać bot symulatora
dlugosci = [len(orbita(s)[0]) for s in range(${py(N4)})]
print(sum(dlugosci) / len(dlugosci), max(dlugosci))`,
      note: `Wypisuje ${fmtInt(O1.sequence.length)} ${fmtInt(O1.tailLength)} ${fmtInt(O1.cycleLength ?? 0)}, a potem ${String(S4.mean).replace('.', ',')} i ${fmtInt(S4.max)}.`,
    },
  ],
  sql: [
    {
      title: 'Jeden krok dla ziaren botów',
      code: `SELECT
  bot_id,
  ziarno,
  MOD(DIV(ziarno * ziarno, ${HALF}), ${N4}) AS nastepny_stan
FROM \`projekt.stacja.boty_symulatora\`;`,
      note: '`DIV` dzieli z obcięciem części ułamkowej, `MOD` zostawia resztę — razem „odetnij dwie ostatnie cyfry i zostaw cztery ostatnie”.',
    },
    {
      title: 'Cały ciąg z jednego ziarna (ciekawostka)',
      code: `WITH RECURSIVE ciag AS (
  SELECT 0 AS krok, ${SEED0} AS stan
  UNION ALL
  SELECT krok + 1, MOD(DIV(stan * stan, ${HALF}), ${N4})
  FROM ciag
  WHERE krok < ${SQL_STEPS}
)
SELECT COUNT(DISTINCT stan) AS rozne_stany
FROM ciag;`,
      note: `Po wejściu w pętlę nowe stany już się nie pojawiają, więc przy ${fmtInt(SQL_STEPS)} krokach wynik to ${fmtInt(O1.sequence.length)}. Tylko do zabawy: BigQuery ogranicza liczbę powtórzeń rekurencji, a na produkcji ciąg liczy się w kodzie.`,
    },
  ],
  links: [
    { label: 'Losowość z maszyny: stan, przepis, okres', lessonId: '4.1' },
    { label: 'Arytmetyka zegarowa: modulo', lessonId: '4.3' },
    { label: 'Generator liniowy kongruencyjny z pełnym okresem', lessonId: '4.4' },
    { label: 'Co znaczy ogromny okres', lessonId: '4.9' },
  ],
};

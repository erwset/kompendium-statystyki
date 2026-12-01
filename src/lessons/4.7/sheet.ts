/**
 * Lekcja 4.7 — ściąga. Fragmenty Pythona uruchomione w tej postaci (Python 3.12, numpy, pandas); wydruki w notatkach
 * z tych uruchomień i z funkcji z model.ts (te same stałe co lekcja). SQL przejrzany pod składnię BigQuery.
 */
import { fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { formatBinary } from '../../stats/generators';
import { AND_BOT, AND_CLIP, AND_LOW, DIFF, FLAGS, HAM, MASK_LOW, REPROCESSED, ROTL, XS_SEED, XS_SHIFT, hex, litWeights, nibbles, pythonXorShift } from './model';

const n = (v: number): string => fmtInt(v);
const py = (b: boolean): string => (b ? 'True' : 'False');

export const sheet: Sheet = {
  words: [
    { name: 'liczba', formula: 'suma wag zapalonych lampek', note: `Wagi od prawej: 1, 2, 4, 8, … Przykład z lekcji: ${litWeights(FLAGS).map(n).join(' + ')} = ${n(FLAGS)}.` },
    { name: 'x AND maska', formula: 'lampki zapalone tam, gdzie świecą obie' },
    { name: 'x OR maska', formula: 'lampki zapalone tam, gdzie świeci którakolwiek' },
    { name: 'x XOR maska', formula: 'lampki zapalone tam, gdzie lampki są różne', note: 'Dwa razy ta sama maska — bez zmiany.' },
    { name: 'przesunięcie w lewo o k', formula: '(x × 2^k) modulo 2^szerokość' },
    { name: 'przesunięcie w prawo o k', formula: 'część całkowita z (x / 2^k)', note: 'Dla liczb bez znaku (nieujemnych).' },
    { name: 'x AND (2^k − 1)', formula: 'x modulo 2^k', note: `Lekcja: ${n(FLAGS)} AND ${n(MASK_LOW)} daje ${n(AND_LOW)}.` },
    { name: 'odległość Hamminga(a, b)', formula: 'liczba zapalonych lampek w (a XOR b)', note: `Lekcja: ${n(FLAGS)} i ${n(REPROCESSED)} różnią się na ${n(HAM)} lampkach.` },
  ],
  symbols: [
    { tex: 'x \\,\\&\\, m,\\; x \\,|\\, m,\\; x \\,\\hat{}\\, m', words: 'w kodzie: AND, OR, XOR' },
    { tex: 'x \\oplus m', words: 'XOR w zapisie matematycznym' },
    { tex: 'x \\ll k,\\; x \\gg k', words: 'przesuń w lewo / w prawo o k (w kodzie << i >>)' },
    { tex: '\\mathrm{rotl}(x, k)', words: 'obróć w lewo o k' },
    { tex: '\\texttt{0xB2}', words: 'liczba zapisana szesnastkowo' },
  ],
  english: [
    { pl: 'bit', en: 'bit' },
    { pl: 'zapis dwójkowy', en: 'binary notation' },
    { pl: 'słowo', en: 'word' },
    { pl: 'zapis szesnastkowy', en: 'hexadecimal' },
    { pl: 'maska bitowa', en: 'bit mask' },
    { pl: 'przesunięcie bitowe', en: 'bit shift' },
    { pl: 'obrót bitowy', en: 'bit rotation' },
    { pl: 'alternatywa wykluczająca', en: 'exclusive or (XOR)' },
    { pl: 'odległość Hamminga', en: 'Hamming distance' },
    { pl: 'liczba zapalonych bitów', en: 'population count (popcount)' },
  ],
  python: [
    {
      title: 'Zapis dwójkowy i szesnastkowy, czytanie flag',
      code: "flagi = 178\nprint(bin(flagi), format(flagi, '08b'), hex(flagi), 0xB2)\nprint(flagi & 2 != 0, flagi & 128 != 0, flagi | 2, flagi & 7)",
      note: `Wydruk: \`0b${formatBinary(FLAGS, 8)} ${formatBinary(FLAGS, 8)} ${hex(FLAGS).toLowerCase()} ${FLAGS}\`, potem \`${py(AND_CLIP !== 0)} ${py(AND_BOT !== 0)} ${FLAGS} ${AND_LOW}\`. W Pythonie & wiąże mocniej niż !=.`,
    },
    {
      title: 'Na ilu lampkach różnią się dwie wersje flag',
      code: "a, b = 178, 150\nprint(a ^ b, format(a ^ b, '08b'), (a ^ b).bit_count())  # bit_count: Python 3.10+",
      note: `Wydruk: \`${DIFF} ${nibbles(DIFF).replace(' ', '')} ${HAM}\`.`,
    },
    {
      title: 'Krok xorshift i obrót z maską słowa',
      code: `x = ${XS_SEED}\nx ^= (x << ${XS_SHIFT}) & 0xFFFFFFFF   # maska 32 lampek\nprint(x)\n\nflagi, k = 178, 3\nprint(((flagi << k) | (flagi >> (8 - k))) & 0xFF)   # obrót w lewo na 8 lampkach`,
      note: `Wydruk: \`${pythonXorShift(1, true)}\` i \`${ROTL}\`. Bez \`& 0xFFFFFFFF\` liczba rosłaby o ${XS_SHIFT} lampek z każdym krokiem.`,
    },
    {
      title: 'Flagi w ramce danych: test lampki i tabela lampek',
      code: "import numpy as np\nimport pandas as pd\n\ndf = pd.DataFrame({'flagi': [178, 150, 2, 128]})\nprint((df['flagi'] & 2 != 0).tolist())\nprint(np.unpackbits(df['flagi'].to_numpy(np.uint8)[:, None], axis=1))",
      note: 'Wydruk: [True, True, True, False], potem tabela 4 × 8 lampek (wiersz 178: 1 0 1 1 0 0 1 0; kolumny od lampki 7 do 0).',
    },
  ],
  sql: [
    {
      title: 'Przycięcia i boty testowe z kolumny flagi',
      code: "SELECT\n  COUNTIF(flagi & 2 != 0) AS przyciecia,\n  COUNTIF(flagi & 128 != 0) AS boty_testowe,\n  COUNT(*) AS zdarzenia\nFROM `projekt.stacja.zdarzenia`;",
      note: 'W BigQuery & wiąże mocniej niż porównanie. Kolumna flagi w tabeli zdarzenia to przykład z tej lekcji.',
    },
    {
      title: 'Ustawienie flagi, różnice po ponownym przetworzeniu, zapis szesnastkowy',
      code: "SELECT\n  sesja_id,\n  flagi_1 | 2 AS z_przycieciem,\n  flagi_1 ^ flagi_2 AS roznice,\n  BIT_COUNT(flagi_1 ^ flagi_2) AS odleglosc_hamminga,\n  flagi_1 >> 4 AS gorne_4_lampki,\n  FORMAT('%x', flagi_1) AS szesnastkowo\nFROM `projekt.stacja.zdarzenia_porownanie`\nWHERE BIT_COUNT(flagi_1 ^ flagi_2) > 1;",
      note: 'Uwaga: >> na INT64 dopisuje z lewej zera, więc dla liczb ujemnych to nie dzielenie (pułapka 1).',
    },
  ],
  links: [
    { label: 'Arytmetyka zegarowa: modulo i przepełnienie', lessonId: '4.3' },
    { label: 'Słabe niskie bity', lessonId: '4.6' },
    { label: 'Rejestr przesuwny i xorshift', lessonId: '4.8' },
    { label: 'Mersenne Twister', lessonId: '4.10' },
    { label: 'PCG i SplitMix', lessonId: '4.11' },
    { label: 'Losowość z funkcji skrótu', lessonId: '4.12' },
  ],
};

/**
 * Lekcja 4.8 — ściąga. Fragmenty Pythona uruchomione w tej postaci (Python 3.13, numpy 2.2); wydruki w notatkach
 * liczone z funkcji z model.ts (te same stałe co lekcja). SQL przejrzany pod składnię BigQuery.
 */
import { fmtCountCase, fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { AV_ALL, AV_BASE, AV_STEPS, LFSR_PERIOD, LFSR_W, MIX_K, MIX_MEAN, STATS_FIVE, STATS_SPLIT, PAIRS, XS_FIRST, XS_PERIOD, WORD } from './model';

const n = fmtInt;
/** Liczba w zapisie Pythona (kropka dziesiętna) — tylko do komentarzy w kodzie. */
const py = (v: number): string => String(Math.round(v * 100) / 100);
const pl = (v: number): string => fmtFixed(v, 2);
/** Wynik `SeedSequence(numer).generate_state(1)[0]` — liczby z uruchomienia w numpy 2.2 (stałe z wydruku). */
const SEEDSEQ_OUT = [1835504127, 2834126987, 1576890651];

export const sheet: Sheet = {
  words: [
    { name: 'rejestr przesuwny, jeden krok', formula: 'nowa lampka z lewej = XOR wybranych lampek; reszta przesuwa się o jedno miejsce w prawo', note: `Odczepy w lekcji: lampki 0, 2, 3 i 4 na ${n(LFSR_W)} lampkach.` },
    { name: 'xorshift32, jeden krok', formula: 'trzy razy „stan XOR przesunięta kopia stanu”: w lewo o 13, w prawo o 17, w lewo o 5', note: 'Wszystko na 32 lampkach; wynikiem jest nowy stan.' },
    { name: 'największy możliwy okres rejestru lub xorshift', formula: '2 do potęgi liczby lampek − 1 (stan zerowy wykluczony)', note: `Osiągają go tylko dobrze dobrane odczepy i przesunięcia, np. odczepy 0, 2, 3, 4 na ${fmtCountCase(LFSR_W, 'lampce', 'lampkach')} (${n(LFSR_PERIOD)}) i trójka 13, 17, 5 na ${fmtCountCase(WORD, 'lampce', 'lampkach')} (${n(XS_PERIOD)}).` },
    { name: 'lawina po k krokach', formula: 'średnia liczba różnych lampek po zmianie jednej lampki wejścia', note: `Ideał: połowa słowa, czyli ${n(WORD / 2)} z ${n(WORD)}. xorshift32 sięga progu 15 po ${n(MIX_K)} krokach (średnio ${pl(MIX_MEAN)}).` },
    { name: 'średnia po wszystkich lampkach', formula: 'suma różnych lampek po wszystkich zmienionych lampkach / liczba lampek', note: `Po ${n(MIX_K)} krokach: ${n(AV_ALL.sum[MIX_K])} / ${n(WORD)} = ${pl(MIX_MEAN)}.` },
    { name: 'różnica po kroku xorshift', formula: 'ten sam krok zastosowany do różnicy przed krokiem, bez względu na same stany', note: 'Dlatego różnica sąsiednich ziaren przechodzi przez generator tym samym wzorem, a samo odrzucanie liczb jej nie rozprasza.' },
  ],
  symbols: [
    { tex: 'x \\leftarrow x \\oplus (x \\ll 13)', words: 'x staje się x XOR x przesunięte w lewo o 13' },
    { tex: 'd(f(a), f(b))', words: 'odległość Hamminga wyników dla wejść a i b' },
    { tex: 'f(a) \\oplus f(b) = f(a \\oplus b)', words: 'różnica wyników to wynik różnicy: liniowość xorshift' },
  ],
  english: [
    { pl: 'rejestr przesuwny ze sprzężeniem zwrotnym', en: 'linear feedback shift register (LFSR)' },
    { pl: 'odczep', en: 'tap' },
    { pl: 'xorshift', en: 'xorshift' },
    { pl: 'lawina', en: 'avalanche effect' },
    { pl: 'rozgrzewanie (odrzucanie pierwszych liczb)', en: 'warm-up, burn-in' },
    { pl: 'martwy stan (same zera)', en: 'dead state, all-zero state' },
    { pl: 'liniowość nad XOR', en: 'linearity over GF(2)' },
  ],
  python: [
    {
      title: 'xorshift32 i pierwsze liczby małych ziaren',
      code: `def xorshift32(x):\n    x ^= (x << 13) & 0xFFFFFFFF\n    x ^= x >> 17\n    x ^= (x << 5) & 0xFFFFFFFF\n    return x\n\nprint([xorshift32(s) for s in (1, 2, 3)])  # [${XS_FIRST.join(', ')}]`,
      note: 'Pierwsze liczby ziaren 1, 2 i 3 (wydruk w komentarzu). Maska 0xFFFFFFFF obcina liczbę do 32 lampek, bo Python nie obcina sam.',
    },
    {
      title: 'Lawina: na ilu lampkach różnią się dwa ciągi',
      code: `a, b = ${AV_BASE}, ${AV_BASE + 1}\nciag_a, ciag_b = [a], [b]\nfor _ in range(${AV_STEPS}):\n    ciag_a.append(xorshift32(ciag_a[-1]))\n    ciag_b.append(xorshift32(ciag_b[-1]))\nprint([(p ^ q).bit_count() for p, q in zip(ciag_a, ciag_b)])  # [${AV_ALL.counts[0].join(', ')}]; bit_count: Python 3.10+`,
      note: 'Zmieniona lampka 0; wynik jak na diagramie lawiny w lekcji. Funkcja xorshift32 z poprzedniego fragmentu.',
    },
    {
      title: 'Średnia lawiny po wszystkich 32 lampkach',
      code: `def po_krokach(x, k):
    for _ in range(k):
        x = xorshift32(x)
    return x

print([round(sum(po_krokach(1 << j, k).bit_count() for j in range(32)) / 32, 2) for k in range(1, 9)])  # [${AV_ALL.mean.slice(1).map(py).join(', ')}]`,
      note: `Średnie po krokach od 1 do 8; po ${n(MIX_K)} krokach ${pl(MIX_MEAN)}. Różnica po kroku zależy tylko od różnicy przed krokiem, więc wystarczy puścić przez generator samą różnicę 1 << j.`,
    },
    {
      title: 'Ziarno z mieszaniem: numpy robi to za nas',
      code: `import numpy as np\n\nziarna = [int(np.random.SeedSequence(numer).generate_state(1)[0]) for numer in (1, 2, 3)]\nprint(ziarna)  # [${SEEDSEQ_OUT.join(', ')}]`,
      note: 'Wydruk w komentarzu (numpy w wersji 2). Sąsiednie numery dają odległe ziarna, bo SeedSequence miesza numer funkcją z mnożeniami.',
    },
  ],
  sql: [
    {
      title: 'Kontrola logu symulatora: odsetek botów w Arenie według zakresu ziaren',
      code: "SELECT\n  DIV(ziarno, 100) AS grupa,\n  COUNT(*) AS boty,\n  AVG(IF(strefa_startowa = 'arena', 1, 0)) AS odsetek_w_arenie\nFROM `projekt.stacja.boty`\nGROUP BY grupa\nORDER BY grupa;",
      note: 'W BigQuery nie ma generatora xorshift; sprawdzamy tylko log. Odsetek bliski 1,0 w grupach małych ziaren to objaw braku mieszania (spodziewane ok. 0,2).',
    },
    {
      title: 'Sąsiedzi: ta sama najwyższa lampka pierwszej liczby',
      code: 'SELECT\n  COUNTIF((a.pierwsza_liczba >> 31) = (b.pierwsza_liczba >> 31)) AS ta_sama_lampka,\n  COUNT(*) AS pary\nFROM `projekt.stacja.boty` AS a\nJOIN `projekt.stacja.boty` AS b ON b.numer = a.numer + 1;',
      note: `Kolumna pierwsza_liczba to liczba 32-bitowa zapisana w INT64 (0 do 4 294 967 295), numer to numer bota. W lekcji: ${n(STATS_FIVE.same)} z ${n(PAIRS)} po odrzuceniu pięciu liczb, ${n(STATS_SPLIT.same)} z ${n(PAIRS)} przy ziarnie przez SplitMix; przy niezależnych botach ok. połowy.`,
    },
  ],
  links: [
    { label: 'Bity od zera', lessonId: '4.7' },
    { label: 'Rodzina xoshiro i xoroshiro', lessonId: '4.9' },
    { label: 'Mersenne Twister', lessonId: '4.10' },
    { label: 'PCG i SplitMix', lessonId: '4.11' },
    { label: 'Generatory licznikowe i losowość z funkcji skrótu', lessonId: '4.12' },
    { label: 'Jak się bada generator', lessonId: '4.19' },
    { label: 'Losowość w praktyce', lessonId: '4.20' },
  ],
};

/**
 * Hasła słownika z lekcji 1.6 (scalane w src/content/glossary.ts): wykres pudełkowy, płotek, wąs,
 * reguła 1,5 × IQR, wynik z, odporny wynik z, maskowanie. Żadne z nich nie ma jeszcze hasła w innej lekcji
 * ani na liście bazowej.
 */
import { fmtFixed, fmtNum } from '../../engine/format';
import type { GlossaryEntry } from '../../engine/types';
import { FENCE_K, MAD_K, MAD_K_DIGITS } from './model';

const L = ['1.6'];
const K = fmtNum(FENCE_K, 1);
const C = fmtFixed(MAD_K, MAD_K_DIGITS);

const entries: GlossaryEntry[] = [
  {
    id: 'wykres pudełkowy',
    pl: 'wykres pudełkowy',
    en: 'box plot',
    definition: 'Pudełko od p25 do p75 z kreską mediany i wąsami do najdalszych pomiarów wewnątrz płotków; pomiary poza płotkami rysuje się osobno jako kropki.',
    lessons: L,
  },
  {
    id: 'płotek',
    pl: 'płotek',
    en: 'fence',
    definition: `Granica odmierzona ${K} × IQR od brzegu pudełka (p25 w dół, p75 w górę); pomiar za płotkiem to kandydat na wartość odstającą.`,
    lessons: L,
  },
  {
    id: 'wąs',
    pl: 'wąs',
    en: 'whisker',
    definition: 'Linia od brzegu pudełka do najdalszego pomiaru, który jeszcze mieści się wewnątrz płotków.',
    lessons: L,
  },
  {
    id: 'reguła 1,5 × IQR',
    pl: 'reguła 1,5 × IQR',
    en: 'Tukey’s fences',
    definition: `Za kandydatów na wartości odstające uznaje pomiary mniejsze niż p25 − ${K} × IQR albo większe niż p75 + ${K} × IQR.`,
    lessons: L,
  },
  {
    id: 'wynik z',
    pl: 'wynik z',
    en: 'z-score',
    definition: 'O ile odchyleń standardowych wartość leży od średniej: (wartość − średnia) / odchylenie.',
    lessons: L,
    symbol: { tex: 'z = \\frac{x - \\bar{x}}{s}', words: 'wynik z = (wartość − średnia) / odchylenie standardowe' },
  },
  {
    id: 'odporny wynik z',
    pl: 'odporny wynik z',
    en: 'robust z-score',
    definition: `To samo co wynik z, ale liczone od mediany w jednostkach ${C} × MAD, więc kilka skrajnych pomiarów go nie psuje.`,
    lessons: L,
    symbol: { tex: 'z^{\\mathrm{odp}} = \\frac{x - \\tilde{x}}{1{,}4826\\cdot\\mathrm{MAD}}', words: `odporny wynik z = (wartość − mediana) / (${C} × MAD)` },
  },
  {
    id: 'maskowanie',
    pl: 'maskowanie',
    en: 'masking',
    definition: 'Kilka wartości odstających podnosi średnią i odchylenie tak, że reguła na wyniku z przestaje je wskazywać.',
    lessons: L,
  },
];

export default entries;

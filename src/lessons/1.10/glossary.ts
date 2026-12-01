/**
 * Hasła słownika z lekcji 1.10 (scalane w src/content/glossary.ts): kowariancja, korelacja, wykres punktowy.
 * Żadne z nich nie ma jeszcze hasła w innej lekcji ani na liście bazowej.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['1.10'];

const entries: GlossaryEntry[] = [
  {
    id: 'kowariancja',
    pl: 'kowariancja',
    en: 'covariance',
    definition: 'Średni iloczyn odchyleń dwóch kolumn od ich średnich (średnie pole prostokąta od środka chmury); dodatnia, gdy kolumny rosną razem; ma jednostkę obu kolumn, więc jej wielkość nie mówi o sile związku.',
    lessons: L,
    symbol: { tex: '\\mathrm{cov}(x,y) = \\frac{1}{n}\\sum (x_i - \\bar{x})(y_i - \\bar{y})', words: 'kowariancja = suma iloczynów (x − średnia x) × (y − średnia y) podzielona przez liczbę par' },
  },
  {
    id: 'korelacja',
    pl: 'korelacja (Pearsona)',
    en: 'Pearson correlation coefficient',
    definition: 'Kowariancja przeliczona na wyniki z: liczba od −1 do 1 mówiąca, jak blisko jednej pochyłej prostej leżą punkty; znak mówi o kierunku, wartość bez znaku — o sile.',
    lessons: L,
    symbol: { tex: 'r = \\frac{\\mathrm{cov}(x,y)}{s_x\\, s_y}', words: 'korelacja = kowariancja / (odchylenie standardowe x × odchylenie standardowe y)' },
  },
  {
    id: 'wykres punktowy',
    pl: 'wykres punktowy',
    en: 'scatter plot',
    definition: 'Rysunek, na którym każdy wiersz danych to punkt o dwóch współrzędnych: w prawo wartość jednej kolumny, w górę — drugiej.',
    lessons: L,
  },
];

export default entries;

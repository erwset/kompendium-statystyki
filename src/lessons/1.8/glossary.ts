/**
 * Hasła słownika z lekcji 1.8 (scalane w src/content/glossary.ts): dystrybuanta empiryczna, wykres kwantyl–kwantyl,
 * krótki ogon. Żadne z nich nie ma jeszcze hasła w innej lekcji ani na liście bazowej.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['1.8'];

const entries: GlossaryEntry[] = [
  {
    id: 'dystrybuanta empiryczna',
    pl: 'dystrybuanta empiryczna',
    en: 'empirical cumulative distribution function, ECDF',
    definition: 'Schodki pokazujące dla każdej wartości x, jaki odsetek pomiarów jest od niej nie większy; każdy pomiar podnosi je o 1 / liczba pomiarów.',
    lessons: L,
    symbol: { tex: '\\hat{F}_n(x) = \\frac{1}{n}\\,\\#\\{i : x_i \\le x\\}', words: 'odsetek pomiarów nie większych od x; # znaczy „liczba”' },
  },
  {
    id: 'wykres kwantyl–kwantyl',
    pl: 'wykres kwantyl–kwantyl',
    en: 'quantile–quantile plot, QQ plot',
    definition: 'Punkty z par pomiarów o tym samym miejscu w szeregu dwóch zbiorów (albo zbioru i wzorca, np. dzwonu); gdy zbiory są podobne, punkty leżą na przekątnej.',
    lessons: L,
  },
  {
    id: 'krótki ogon',
    pl: 'krótki ogon',
    en: 'light tail',
    definition: 'Wartości skrajne leżą bliżej środka niż w dzwonie; na wykresie kwantyl–kwantyl względem dzwonu koniec chmury zagina się do środka.',
    lessons: L,
  },
];

export default entries;

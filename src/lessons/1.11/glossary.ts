/**
 * Hasła słownika z lekcji 1.11 (scalane w src/content/glossary.ts): ranga, korelacja Spearmana, korelacja Kendalla,
 * para zgodna, zależność monotoniczna. Żadne z nich nie ma hasła w innej lekcji ani na liście bazowej.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['1.11'];

const entries: GlossaryEntry[] = [
  {
    id: 'ranga',
    pl: 'ranga',
    en: 'rank',
    definition: 'Miejsce wartości w szeregu od najmniejszej (najmniejsza ma rangę 1); równe wartości dostają średnią z miejsc, które razem zajmują.',
    lessons: L,
    symbol: { tex: 'R(x_i)', words: 'ranga wartości x_i: jej miejsce w szeregu' },
  },
  {
    id: 'korelacja Spearmana',
    pl: 'korelacja Spearmana',
    en: 'Spearman’s rho',
    definition: 'Korelacja z lekcji 1.10 policzona na rangach zamiast na wartościach; mierzy, czy jedna kolumna stale rośnie (albo stale maleje) razem z drugą.',
    lessons: L,
    symbol: { tex: '\\rho_s = 1 - \\frac{6 \\sum d_i^2}{n(n^2-1)}', words: 'Spearman bez remisów: d — różnica rang wiersza i, n — liczba wierszy' },
  },
  {
    id: 'korelacja Kendalla',
    pl: 'korelacja Kendalla',
    en: 'Kendall’s tau',
    definition: 'O ile częściej para wierszy idzie w tę samą stronę niż w przeciwne: (pary zgodne − pary niezgodne) / liczba wszystkich par.',
    lessons: L,
    symbol: { tex: '\\tau = \\frac{C - D}{n(n-1)/2}', words: 'Kendall: C — pary zgodne, D — pary niezgodne, n — liczba wierszy' },
  },
  {
    id: 'para zgodna',
    pl: 'para zgodna',
    en: 'concordant pair',
    definition: 'Dwa wiersze, w których większe x idzie z większym y; gdy większe x idzie z mniejszym y, para jest niezgodna (discordant pair).',
    lessons: L,
  },
  {
    id: 'zależność monotoniczna',
    pl: 'zależność monotoniczna',
    en: 'monotonic relationship',
    definition: 'Gdy jedna kolumna rośnie, druga zawsze rośnie (albo zawsze maleje), choć niekoniecznie po prostej.',
    lessons: L,
  },
];

export default entries;

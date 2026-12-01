/**
 * Hasła słownika z lekcji 1.4 (scalane w src/content/glossary.ts): rozrzut, rozstęp, wariancja,
 * odchylenie standardowe, rozstęp międzykwartylowy, MAD, wartość bezwzględna. Żadne z nich nie ma jeszcze hasła
 * w innej lekcji ani na liście bazowej.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['1.4'];

const entries: GlossaryEntry[] = [
  { id: 'rozrzut', pl: 'rozrzut', en: 'spread, dispersion', definition: 'To, jak bardzo wartości różnią się między sobą; mierzy go np. rozstęp, odchylenie standardowe albo IQR.', lessons: L },
  { id: 'rozstęp', pl: 'rozstęp', en: 'range', definition: 'Różnica między największą a najmniejszą wartością; zależy tylko od dwóch skrajnych wartości.', lessons: L },
  {
    id: 'wariancja',
    pl: 'wariancja',
    en: 'variance',
    definition: 'Średni kwadrat odległości wartości od średniej, w jednostkach do kwadratu (np. ms²).',
    lessons: L,
    symbol: { tex: 's^2', words: 'wariancja (s do kwadratu)' },
  },
  {
    id: 'odchylenie standardowe',
    pl: 'odchylenie standardowe',
    en: 'standard deviation, SD',
    definition: 'Pierwiastek z wariancji: typowa odległość wartości od średniej, w jednostkach danych.',
    lessons: L,
    symbol: { tex: 's', words: 'odchylenie standardowe' },
  },
  {
    id: 'rozstęp międzykwartylowy',
    pl: 'rozstęp międzykwartylowy (IQR)',
    en: 'interquartile range, IQR',
    definition: 'Szerokość środkowej połowy danych: 75. percentyl minus 25. percentyl.',
    lessons: L,
    symbol: { tex: '\\mathrm{IQR} = Q_3 - Q_1', words: 'trzeci kwartyl minus pierwszy kwartyl' },
  },
  {
    id: 'mad',
    pl: 'MAD',
    en: 'median absolute deviation',
    definition: 'Mediana odległości wartości od mediany, liczonych bez znaku; jedna wartość odstająca prawie jej nie zmienia.',
    lessons: L,
    symbol: { tex: '\\mathrm{MAD} = \\mathrm{mediana}(|x_i - \\tilde{x}|)', words: 'mediana odległości od mediany bez znaku' },
  },
  {
    id: 'wartość bezwzględna',
    pl: 'wartość bezwzględna',
    en: 'absolute value',
    definition: 'Liczba bez znaku minus, czyli sama odległość od zera: wartość bezwzględna z −3 to 3.',
    lessons: L,
    symbol: { tex: '|x|', words: 'wartość bezwzględna z x' },
  },
];

export default entries;

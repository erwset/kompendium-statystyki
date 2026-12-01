/**
 * Hasła słownika z lekcji 1.3 (scalane w src/content/glossary.ts): miara odporna, średnia ucinana,
 * średnia winsoryzowana. Żadne z nich nie ma jeszcze hasła w innych lekcjach.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['1.3'];

const entries: GlossaryEntry[] = [
  {
    id: 'miara odporna',
    pl: 'miara odporna',
    en: 'robust statistic',
    definition: 'Miara, której kilka zepsutych wartości nie przesunie dowolnie daleko; mediana jest odporna, średnia nie.',
    lessons: L,
  },
  {
    id: 'średnia ucinana',
    pl: 'średnia ucinana',
    en: 'trimmed mean',
    definition: 'Średnia po odrzuceniu tej samej części najmniejszych i największych wartości.',
    lessons: L,
    symbol: { tex: '\\bar{x}_{\\alpha}', words: 'średnia ucinana z odcięciem α z każdej strony' },
  },
  {
    id: 'średnia winsoryzowana',
    pl: 'średnia winsoryzowana',
    en: 'winsorized mean',
    definition: 'Średnia po przyciągnięciu skrajnych wartości do najbliższych wartości, które zostałyby po odcięciu.',
    lessons: L,
  },
];

export default entries;

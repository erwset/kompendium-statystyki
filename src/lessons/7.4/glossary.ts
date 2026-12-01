/**
 * Hasła słownika z lekcji 7.4. „obszar odrzucenia” — nowe; test jednostronny/dwustronny — definicje z 7.1
 * (identyczne co do znaku), żeby 7.4 trafiła na listę lekcji hasła.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'obszar odrzucenia',
    pl: 'obszar odrzucenia',
    en: 'rejection region',
    definition: 'Zbiór wyników, przy których test ogłasza alarm: dwa skrajne kawałki rozkładu w teście dwustronnym, jeden w jednostronnym.',
    lessons: ['7.4'],
  },
  {
    id: 'test jednostronny',
    pl: 'test jednostronny',
    en: 'one-sided test',
    definition: 'Test pytający o zmianę w jedną, z góry wybraną stronę („czy jest lepiej”); liczy tylko wyniki skrajne po tej jednej stronie.',
    lessons: ['7.4'],
  },
  {
    id: 'test dwustronny',
    pl: 'test dwustronny',
    en: 'two-sided test',
    definition: 'Test pytający o zmianę w dowolną stronę („czy jest inaczej”); liczy wyniki skrajne po obu stronach.',
    lessons: ['7.4'],
  },
];
export default entries;

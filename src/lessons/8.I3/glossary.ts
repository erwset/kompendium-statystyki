import type { GlossaryEntry } from '../../engine/types';

// Hasła wprowadzane przez 8.I3.
const entries: GlossaryEntry[] = [
  {
    id: 'model Coxa',
    pl: 'model Coxa',
    en: 'Cox proportional hazards model',
    definition: 'Model opisujący ryzyko odejścia jako ryzyko bazowe pomnożone przez stały mnożnik za każdą cechę gracza.',
    lessons: ['8.I3'],
  },
  {
    id: 'iloraz ryzyk',
    pl: 'iloraz ryzyk',
    en: 'hazard ratio',
    definition: 'Mnożnik ryzyka chwilowego: ile razy większe jest ryzyko z daną cechą niż bez niej, przy pozostałych cechach takich samych.',
    lessons: ['8.I3'],
    symbol: { tex: 'HR = e^{\\beta}', words: 'iloraz ryzyk to e do potęgi współczynnika z tabeli modelu' },
  },
  {
    id: 'ryzyko bazowe',
    pl: 'ryzyko bazowe',
    en: 'baseline hazard',
    definition: 'Ryzyko chwilowe gracza bez żadnej z cech modelu, dowolnie zmienne w czasie.',
    lessons: ['8.I3'],
  },
];

export default entries;

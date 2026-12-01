import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'trend monotoniczny',
    pl: 'trend monotoniczny',
    en: 'monotonic trend',
    definition: 'Szereg, który w czasie stale rośnie albo stale maleje, niekoniecznie po prostej.',
    lessons: ['8.G4'],
  },
  {
    id: 'test manna–kendalla',
    pl: 'test Manna–Kendalla',
    en: 'Mann–Kendall trend test',
    definition: 'Test, czy w szeregu jest więcej par „później większe” niż „później mniejsze” (albo odwrotnie), niż dałaby losowa kolejność punktów.',
    lessons: ['8.G4'],
    symbol: { tex: 'S = \\sum_{i<j} \\operatorname{sgn}(x_j - x_i)', words: 'S — pary w górę minus pary w dół' },
  },
  {
    id: 'nachylenie sena',
    pl: 'nachylenie Sena',
    en: "Sen's slope",
    definition: 'Mediana nachyleń wszystkich par punktów szeregu: odporne tempo zmiany na krok czasu.',
    lessons: ['8.G4'],
  },
];

export default entries;

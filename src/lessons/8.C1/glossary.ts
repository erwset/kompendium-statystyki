import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test t dla par',
    pl: 'test t dla par',
    en: 'paired t-test',
    definition: 'Test t dla jednej próby policzony na różnicach „po − przed” tych samych jednostek, z wartością odniesienia 0.',
    lessons: ['8.C1'],
  },
  {
    id: 'd dla różnic',
    pl: 'd dla różnic',
    en: 'standardized mean change',
    definition: 'Średnia różnic podzielona przez odchylenie różnic; mówi, jak stała jest zmiana między jednostkami, a nie jak duża.',
    lessons: ['8.C1'],
  },
];

export default entries;

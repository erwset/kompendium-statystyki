// Hasła słownika z lekcji 10.2 (scalane w src/content/glossary.ts).
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'bezwładność',
    pl: 'bezwładność',
    en: 'persistence',
    definition: 'Źródło pamięci szeregu, w którym stan zmienia się płynnie (ta sama grupa graczy, ten sam serwer), więc każdy pomiar przypomina poprzedni, a korelogram gaśnie gładko.',
    lessons: ['10.2'],
  },
  {
    id: 'przerzedzanie',
    pl: 'przerzedzanie',
    en: 'thinning',
    definition: 'Zostawianie tylko co k-tego pomiaru szeregu; przy silnej pamięci traci mało informacji, bo pominięte pomiary w dużej części powtarzały sąsiednie.',
    lessons: ['10.2'],
  },
  {
    id: 'efekt schematu',
    pl: 'efekt schematu',
    en: 'design effect',
    definition: 'Ile razy wariancja szacunku przy danym schemacie jest większa (albo mniejsza) niż przy prostej próbie losowej tej samej liczebności; przy losowaniu grup zwykle większa.',
    lessons: ['10.2'],
    symbol: { tex: '\\mathrm{deff}', words: '„deff”' },
  },
  {
    id: 'efektywna liczebność',
    pl: 'efektywna liczebność',
    en: 'effective sample size',
    definition: 'Liczba niezależnych obserwacji, która dałaby taki sam błąd jak nasza próba.',
    lessons: ['10.2'],
    symbol: { tex: 'n_{\\mathrm{eff}}', words: '„n efektywne”' },
  },
];

export default entries;

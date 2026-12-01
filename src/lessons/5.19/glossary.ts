/** Hasła słownika wprowadzane przez lekcję 5.19 oraz hasła z 5.8, których lekcja używa (definicje co do znaku jak w 5.8). */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'autokorelacja przestrzenna',
    pl: 'autokorelacja przestrzenna',
    en: 'spatial autocorrelation',
    definition: 'Wartości mierzone w pobliskich miejscach są do siebie podobne, więc niosą częściowo tę samą informację.',
    lessons: ['5.19'],
  },
  {
    id: 'zasięg korelacji',
    pl: 'zasięg korelacji',
    en: 'correlation range',
    definition: 'Odległość, na której podobieństwo wartości w dwóch miejscach wyraźnie słabnie, a kilka takich odległości dalej miejsca są już prawie niezależne.',
    lessons: ['5.19'],
  },
  {
    id: 'korelacja wewnątrzgrupowa',
    pl: 'korelacja wewnątrzgrupowa',
    en: 'intraclass correlation',
    definition: 'Jaka część zmienności przypada na różnice między grupami — im wyższa, tym bardziej elementy jednej grupy mówią to samo.',
    lessons: ['5.19'],
  },
  {
    id: 'efekt schematu',
    pl: 'efekt schematu',
    en: 'design effect',
    definition: 'Ile razy wariancja szacunku przy danym schemacie jest większa (albo mniejsza) niż przy prostej próbie losowej tej samej liczebności; przy losowaniu grup zwykle większa.',
    lessons: ['5.19'],
  },
  {
    id: 'efektywna liczebność',
    pl: 'efektywna liczebność',
    en: 'effective sample size',
    definition: 'Liczba niezależnych obserwacji, która dałaby taki sam błąd jak nasza próba.',
    lessons: ['5.19'],
  },
];

export default entries;

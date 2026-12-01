/**
 * Hasła słownika wprowadzane przez lekcję 3.20 (scalane w src/content/glossary.ts).
 * Pozostałe używane terminy (średnia geometryczna, fps) mają hasła z wcześniejszych lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'przekształcenie monotoniczne',
    pl: 'przekształcenie monotoniczne',
    en: 'monotonic transformation',
    definition: 'Zamiana każdej wartości na nową, która zachowuje kolejność (rosnące: większa wartość zostaje większa, np. logarytm, pierwiastek, rangi) albo ją odwraca (malejące: większa wartość staje się mniejsza, np. czas klatki = 1 000 / FPS).',
    lessons: ['3.20'],
    symbol: { tex: 'g(x)', words: 'g: przekształcenie, które zachowuje albo odwraca kolejność wartości' },
  },
  {
    id: 'stabilizacja wariancji',
    pl: 'stabilizacja wariancji',
    en: 'variance stabilization',
    definition: 'Przekształcenie, po którym rozrzut przestaje zależeć od średniej (dla zliczeń Poissona jest nim pierwiastek).',
    lessons: ['3.20'],
  },
  // terminy używane (definicje identyczne jak w lekcjach, które je wprowadzają; scalanie dopisuje 3.20 do listy lekcji)
  {
    id: 'ranga',
    pl: 'ranga',
    en: 'rank',
    definition: 'Miejsce wartości w szeregu od najmniejszej (najmniejsza ma rangę 1); równe wartości dostają średnią z miejsc, które razem zajmują.',
    lessons: ['3.20'],
  },
  {
    id: 'zależność monotoniczna',
    pl: 'zależność monotoniczna',
    en: 'monotonic relationship',
    definition: 'Gdy jedna kolumna rośnie, druga zawsze rośnie (albo zawsze maleje), choć niekoniecznie po prostej.',
    lessons: ['3.20'],
  },
  {
    id: 'długi ogon',
    pl: 'długi ogon',
    en: 'long tail',
    definition: 'Nieliczne, bardzo duże wartości ciągnące się daleko od reszty, np. kilka sesji trwających godzinami wśród sesji kilkuminutowych.',
    lessons: ['3.20'],
  },
  {
    id: 'rozkład poissona',
    pl: 'rozkład Poissona',
    en: 'Poisson distribution',
    definition: 'Rozkład liczby zdarzeń w oknie czasu lub przestrzeni, gdy zdarzenia padają niezależnie i ze stałym tempem; jedyny parametr to średnia (tempo × długość okna), a wariancja jest jej równa.',
    lessons: ['3.20'],
  },
];

export default entries;

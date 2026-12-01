import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'sąsiedztwo',
    pl: 'sąsiedztwo',
    en: 'spatial weights',
    definition: 'Ustalona z góry reguła, które miejsca uznajemy za sąsiadów, na przykład woksele ze wspólną ścianą.',
    lessons: ['8.H4'],
  },
  {
    id: 'średnia sąsiadów',
    pl: 'średnia sąsiadów',
    en: 'spatial lag',
    definition: 'Średnia wartości w miejscach sąsiadujących z danym miejscem.',
    lessons: ['8.H4'],
  },
  {
    id: 'wykres morana',
    pl: 'wykres Morana',
    en: 'Moran scatterplot',
    definition: 'Każde miejsce jako kropka: w poziomie jego odchylenie od średniej, w pionie średnie odchylenie jego sąsiadów.',
    lessons: ['8.H4'],
  },
  {
    id: 'i morana',
    pl: 'I Morana',
    en: "Moran's I",
    definition: 'Nachylenie chmury na wykresie Morana: dodatnie, gdy sąsiedzi są do siebie podobni, ujemne, gdy są przeciwni.',
    lessons: ['8.H4'],
  },
  {
    id: 'autokorelacja przestrzenna',
    pl: 'autokorelacja przestrzenna',
    en: 'spatial autocorrelation',
    definition: 'Wartości mierzone w pobliskich miejscach są do siebie podobne, więc niosą częściowo tę samą informację.',
    lessons: ['8.H4'],
  },
  {
    id: 'efektywna liczebność',
    pl: 'efektywna liczebność',
    en: 'effective sample size',
    definition: 'Liczba niezależnych obserwacji, która dałaby taki sam błąd jak nasza próba.',
    lessons: ['8.H4'],
  },
];

export default entries;

import type { GlossaryEntry } from '../../engine/types';

/** Funkcja K Ripleya i koperta Monte Carlo mają te same definicje co w słowniku lekcji 12.7 (scalanie łączy listy lekcji). */
const entries: GlossaryEntry[] = [
  {
    id: 'funkcja k ripleya',
    pl: 'funkcja K Ripleya',
    en: "Ripley's K function",
    definition: 'Dla każdego promienia r: liczba sąsiadów przeciętnego zdarzenia w kuli o tym promieniu podzielona przez gęstość zdarzeń; przy czystym przypadku równa objętości kuli.',
    lessons: ['8.H3'],
  },
  {
    id: 'funkcja l',
    pl: 'funkcja L',
    en: 'L function',
    definition: 'Funkcja K przeliczona tak, że przy czystym przypadku równa się promieniowi r; różnica L(r) − r powyżej zera oznacza skupianie w tej skali, poniżej zera odstępy.',
    lessons: ['8.H3'],
    symbol: { tex: 'L(r) = \\left(\\dfrac{3K(r)}{4\\pi}\\right)^{1/3}', words: 'L(r) — pierwiastek sześcienny z (K(r) podzielone przez objętość kuli o promieniu 1)' },
  },
  {
    id: 'koperta monte carlo',
    pl: 'koperta Monte Carlo',
    en: 'simulation envelope',
    definition: 'Pas między najmniejszą a największą krzywą z wielu losowych rozsiań w tej samej bryle; krzywa danych poza pasem to sygnał, że dane różnią się od losowania.',
    lessons: ['8.H3'],
  },
  {
    id: 'poprawka brzegowa',
    pl: 'poprawka brzegowa',
    en: 'edge correction',
    definition: 'Większa waga par, które przez ściany rzadziej mieszczą się w obszarze (zwłaszcza par odległych od siebie), żeby ściany nie zaniżały liczby sąsiadów.',
    lessons: ['8.H3'],
  },
];

export default entries;

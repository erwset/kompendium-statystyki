import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'autokorelacja',
    pl: 'autokorelacja',
    en: 'autocorrelation',
    definition: 'Korelacja szeregu z nim samym przesuniętym o kilka kroków; mówi, jak bardzo pomiar przypomina pomiary sprzed chwili.',
    lessons: ['8.G2'],
    symbol: { tex: 'r_k', words: 'autokorelacja przy opóźnieniu k' },
  },
  {
    id: 'opóźnienie',
    pl: 'opóźnienie',
    en: 'lag',
    definition: 'O ile kroków (minut, dni) przesuwamy szereg względem samego siebie, porównując pomiary.',
    lessons: ['8.G2'],
  },
  {
    id: 'korelogram',
    pl: 'korelogram',
    en: 'correlogram',
    definition: 'Wykres autokorelacji dla kolejnych opóźnień z pasem, w którym mieszczą się autokorelacje szeregu bez pamięci.',
    lessons: ['8.G2'],
  },
  {
    id: 'test ljunga–boxa',
    pl: 'test Ljunga–Boxa',
    en: 'Ljung–Box test',
    definition: 'Test, czy autokorelacje dla kilku opóźnień naraz są większe, niż dałby szereg bez pamięci.',
    lessons: ['8.G2'],
    symbol: { tex: 'Q_{LB}', words: 'Q Ljunga–Boxa' },
  },
  {
    id: 'efektywna liczebność',
    pl: 'efektywna liczebność',
    en: 'effective sample size',
    definition: 'Liczba niezależnych obserwacji, która dałaby taki sam błąd jak nasza próba.',
    lessons: ['8.G2'],
  },
];

export default entries;

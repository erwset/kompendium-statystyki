import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'liczebność oczekiwana',
    pl: 'liczebność oczekiwana',
    en: 'expected count',
    definition: 'Liczba w kratce tabeli, jaka wyszłaby, gdyby wiersz nie miał wpływu na kolumnę: suma wiersza × suma kolumny / suma wszystkich.',
    lessons: ['8.B11'],
  },
  {
    id: 'test chi-kwadrat dla tabeli 2×2',
    pl: 'test chi-kwadrat dla tabeli 2×2',
    en: 'chi-squared test for a 2×2 table',
    definition: 'Test, czy odsetek „tak” w kolumnie jest taki sam w obu wierszach tabeli: sumuje „(zaobserwowane − oczekiwane)² / oczekiwane” i porównuje z rozkładem chi-kwadrat o 1 stopniu swobody; dla tabeli 2 × 2 równoważny testowi dwóch odsetków.',
    lessons: ['8.B11'],
  },
  {
    id: 'poprawka yatesa',
    pl: 'poprawka Yatesa',
    en: "Yates's continuity correction",
    definition: 'Poprawka na ciągłość w teście chi-kwadrat dla tabeli 2 × 2: każdą odległość „zaobserwowane − oczekiwane” zmniejsza się o pół przed podniesieniem do kwadratu, co czyni test ostrożniejszym.',
    lessons: ['8.B11'],
  },
];

export default entries;

/**
 * Hasła słownika wprowadzane przez lekcję 0.1 (scalane w src/content/glossary.ts; folder 0.1 sortuje się
 * przed 7.1, więc definicja „średniej” stąd wygrywa). „Ziarno” jest w liście bazowej — tu tylko dopisujemy lekcję.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { GlossaryEntry } from '../../engine/types';
import { Z3, total } from './model';

const entries: GlossaryEntry[] = [
  {
    id: 'wzór słowny',
    pl: 'wzór słowny',
    en: 'word formula',
    definition: `Przepis na wynik zapisany słowami, z podstawionymi liczbami, np. „średnia = suma wszystkich / liczba wszystkich = ${fmtFixed(total(Z3.x), 1)} / ${fmtInt(Z3.x.length)} = ${fmtNum(total(Z3.x) / Z3.x.length, 2)}”.`,
    lessons: ['0.1'],
  },
  {
    id: 'średnia',
    pl: 'średnia',
    en: 'mean',
    definition: 'Suma wszystkich wartości podzielona przez ich liczbę.',
    lessons: ['0.1'],
    symbol: { tex: '\\bar{x}', words: 'średnia z x (kreska nad literą = „średnia z”)' },
  },
  {
    id: 'suma',
    pl: 'suma',
    en: 'sum',
    definition: 'Wynik dodania wszystkich wartości z podanego zakresu.',
    lessons: ['0.1'],
    symbol: { tex: '\\sum_{i=1}^{n} x_i', words: 'dodaj wszystkie x od pierwszego do n-tego' },
  },
  {
    id: 'indeks',
    pl: 'indeks',
    en: 'index, subscript',
    definition: 'Mały numer przy literze mówiący, o którą z kolei wartość chodzi (numer w kolejności zapisu).',
    lessons: ['0.1'],
    symbol: { tex: 'x_i', words: 'wartość numer i' },
  },
  {
    id: 'liczebność',
    pl: 'liczebność',
    en: 'sample size, n',
    definition: 'Ile wartości bierze udział w rachunku.',
    lessons: ['0.1'],
    symbol: { tex: 'n', words: 'liczba wartości' },
  },
  {
    id: 'oszacowanie',
    pl: 'oszacowanie',
    en: 'estimate',
    definition: 'Liczba policzona z naszych danych, która ma przybliżyć nieznaną wartość dla całości; przy innych danych wyszłaby inna.',
    lessons: ['0.1'],
    symbol: { tex: '\\hat{\\mu}', words: 'oszacowanie średniej całości (daszek = „oszacowanie z naszych danych”)' },
  },
  {
    id: 'ziarno',
    pl: 'ziarno',
    en: 'seed',
    definition: 'Liczba startowa generatora losowego: to samo ziarno daje dokładnie ten sam ciąg „losowych” liczb.',
    lessons: ['0.1'],
  },
];

export default entries;

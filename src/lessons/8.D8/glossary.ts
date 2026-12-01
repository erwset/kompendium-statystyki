import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test chi-kwadrat niezależności',
    pl: 'test chi-kwadrat niezależności',
    en: 'chi-squared test of independence',
    definition: 'Test, czy dwie cechy kategoryczne są powiązane: porównuje tabelę zaobserwowaną z tabelą oczekiwaną przy braku związku, sumując „(zaobserwowane − oczekiwane)² / oczekiwane” po wszystkich komórkach.',
    lessons: ['8.D8'],
  },
  {
    id: 'tabela oczekiwana',
    pl: 'tabela oczekiwana',
    en: 'expected table',
    definition: 'Tabela liczebności, jakie byłyby przy tych samych sumach wierszy i kolumn, gdyby cechy nie były powiązane: w każdej komórce suma wiersza × suma kolumny / całość.',
    lessons: ['8.D8'],
  },
  {
    id: 'v craméra',
    pl: 'V Craméra',
    en: "Cramér's V",
    definition: 'Siła związku dwóch cech kategorycznych od 0 (brak) do 1 (jedna wyznacza drugą), niezależna od liczby danych: pierwiastek z chi-kwadrat / (całość × (mniejsza z liczb wierszy i kolumn − 1)).',
    lessons: ['8.D8'],
    symbol: { tex: 'V', words: 'V Craméra' },
  },
  {
    id: 'reszta skorygowana',
    pl: 'reszta skorygowana',
    en: 'adjusted standardized residual',
    definition: 'Odchylenie jednej komórki tabeli od oczekiwanej liczebności w jednostkach błędu standardowego; bez związku zachowuje się jak wynik z.',
    lessons: ['8.D8'],
  },
];

export default entries;

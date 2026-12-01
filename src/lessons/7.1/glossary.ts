/**
 * Lekcja 7.1 — hasła słownika. Scalane automatycznie w src/content/glossary.ts
 * (gdy hasło już istnieje, zostaje pierwsza definicja, a lekcja dopisuje się do pola `lessons`).
 */
import { fmtInt } from '../../engine/format';
import type { GlossaryEntry } from '../../engine/types';
import { PERCENTILE } from './model';

const entries: GlossaryEntry[] = [
  {
    id: 'próbka',
    pl: 'próbka',
    en: 'measurement (sample point)',
    definition: 'Jeden zapisany pomiar z jednej chwili, na przykład pozycja awatara zapisywana co kilka sekund albo czas jednej klatki; wiele próbek z jednej sesji to nadal jedna sesja, a nie wiele niezależnych obserwacji (nie mylić z próbą).',
    lessons: ['7.1'],
  },
  {
    id: 'test permutacyjny',
    pl: 'test permutacyjny',
    en: 'permutation test',
    definition: 'Sprawdzenie, czy różnica między grupami jest większa, niż daje sam przypadek: etykiety grup tasuje się wiele razy na ślepo i patrzy, jak często tasowanie daje różnicę co najmniej tak dużą jak prawdziwa.',
    lessons: ['7.1'],
  },
  {
    id: 'hipoteza zerowa',
    pl: 'hipoteza zerowa',
    en: 'null hypothesis',
    definition: 'Założenie „zmiana nic nie robi” — świat, z którym porównuje się dane; w teście permutacyjnym: etykiety grup są bez znaczenia.',
    lessons: ['7.1'],
    symbol: { tex: 'H_0', words: 'hipoteza zerowa' },
  },
  {
    id: 'istotność statystyczna',
    pl: 'istotność statystyczna',
    en: 'statistical significance',
    definition: 'Umowna nazwa wyniku z wartością p poniżej ustalonego progu (zwykle 0,05); mówi, że sam przypadek słabo tłumaczy dane, a nie że zmiana jest duża lub ważna.',
    lessons: ['7.1'],
  },
  {
    id: 'test jednostronny',
    pl: 'test jednostronny',
    en: 'one-sided test',
    definition: 'Test pytający o zmianę w jedną, z góry wybraną stronę („czy jest lepiej”); liczy tylko wyniki skrajne po tej jednej stronie.',
    lessons: ['7.1'],
  },
  {
    id: 'test dwustronny',
    pl: 'test dwustronny',
    en: 'two-sided test',
    definition: 'Test pytający o zmianę w dowolną stronę („czy jest inaczej”); liczy wyniki skrajne po obu stronach.',
    lessons: ['7.1'],
  },
  {
    id: 'wymienialność',
    pl: 'wymienialność',
    en: 'exchangeability',
    definition: 'Założenie testu permutacyjnego: gdyby zmiana nic nie robiła, obserwację z jednej grupy można by zamienić z obserwacją z drugiej bez śladu; trend, dzień tygodnia czy zmiana składu je łamią.',
    lessons: ['7.1'],
  },
  {
    id: 'zmienna zakłócająca',
    pl: 'zmienna zakłócająca',
    en: 'confounder',
    definition: 'Coś, co wpływa na wynik i jednocześnie na to, do której grupy trafia obserwacja (np. dzień tygodnia albo sprzęt), przez co udaje efekt badanej zmiany.',
    lessons: ['7.1'],
  },
  {
    id: 'średnia',
    pl: 'średnia',
    en: 'mean',
    definition: 'Suma wszystkich wartości podzielona przez ich liczbę.',
    lessons: ['7.1'],
    symbol: { tex: '\\bar{x}', words: 'średnia z wartości x' },
  },
  {
    id: 'mediana',
    pl: 'mediana',
    en: 'median',
    definition: 'Wartość środkowa: połowa wartości jest od niej mniejsza, połowa większa; mało wrażliwa na nieliczne bardzo duże wartości.',
    lessons: ['7.1'],
  },
  {
    id: 'percentyl',
    pl: 'percentyl',
    en: 'percentile',
    definition: `Wartość, poniżej której leży podany procent danych; ${fmtInt(PERCENTILE)}. percentyl czasu klatki to czas, którego nie przekracza ${fmtInt(PERCENTILE)}% sesji.`,
    lessons: ['7.1'],
  },
  {
    id: 'histogram',
    pl: 'histogram',
    en: 'histogram',
    definition: 'Wykres, w którym oś wartości jest pocięta na przedziały, a wysokość słupka mówi, ile wartości wpadło do przedziału.',
    lessons: ['7.1'],
  },
  {
    id: 'rozkład',
    pl: 'rozkład',
    en: 'distribution',
    definition: 'Jakie wartości występują w danych i jak często: gdzie na osi jest ich dużo, a gdzie mało (rozkład prawdopodobieństwa to osobne hasło).',
    lessons: ['7.1'],
  },
  {
    id: 'bootstrap',
    pl: 'bootstrap',
    en: 'bootstrap',
    definition: 'Losowanie ze zwracaniem z własnych danych, wiele razy, żeby zobaczyć, jak bardzo wynik (np. różnica średnich) zmieniałby się między powtórzeniami badania.',
    lessons: ['7.1'],
  },
  {
    id: 'przedział ufności',
    pl: 'przedział ufności',
    en: 'confidence interval',
    definition: 'Zakres wartości zgodnych z danymi, policzony metodą, która w powtarzanych badaniach obejmuje prawdziwą wartość w podanym odsetku przypadków (np. 95%).',
    lessons: ['7.1'],
  },
  {
    id: 'moc testu',
    pl: 'moc testu',
    en: 'statistical power',
    definition: 'Szansa, że test wykryje efekt danej wielkości przy danej liczbie obserwacji; zależy od wielkości efektu, rozrzutu i liczebności.',
    lessons: ['7.1'],
  },
  {
    id: 'ziarno',
    pl: 'ziarno',
    en: 'seed',
    definition: 'Liczba startowa generatora losowego: to samo ziarno daje dokładnie ten sam ciąg „losowych” liczb.',
    lessons: ['7.1'],
  },
];

export default entries;

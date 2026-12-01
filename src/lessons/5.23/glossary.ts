/**
 * Hasła słownika wprowadzane przez lekcję 5.23. Dystrybuanta empiryczna (1.8), waga (1.13, 5.9) i utrata logów
 * przy awarii (5.12) należą do wcześniejszych lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'reprezentatywność',
    pl: 'reprezentatywność',
    en: 'representativeness',
    definition: 'Próba odtwarza całość w cechach, które badamy, a zgodność na cechach znanych dla wszystkich jednostek jest tylko warunkiem koniecznym, nie dowodem.',
    lessons: ['5.23'],
  },
  {
    id: 'niezgodność proporcji próby',
    pl: 'niezgodność proporcji próby',
    en: 'sample ratio mismatch, SRM',
    definition: 'Liczebność albo podział próby odbiega od tego, co powinien dać mechanizm losowania, bardziej niż tłumaczy przypadek.',
    lessons: ['5.23'],
  },
  {
    id: 'statystyka chi-kwadrat zgodności',
    pl: 'statystyka chi-kwadrat zgodności',
    en: 'chi-squared goodness-of-fit statistic',
    definition: 'Suma po kategoriach „(obserwowane − oczekiwane)² / oczekiwane”; im większa, tym bardziej skład próby odbiega od udziałów w całości.',
    lessons: ['5.23'],
    symbol: { tex: '\\chi^2 = \\sum (O - E)^2 / E', words: 'suma po kategoriach: (obserwowane − oczekiwane) do kwadratu, podzielone przez oczekiwane' },
  },
  {
    id: 'statystyka kołmogorowa–smirnowa',
    pl: 'statystyka Kołmogorowa–Smirnowa',
    en: 'Kolmogorov–Smirnov statistic',
    definition: 'Największy pionowy odstęp między dwoma schodkami (dystrybuantami empirycznymi).',
    lessons: ['5.23'],
  },
  {
    id: 'wykres kontrolny',
    pl: 'wykres kontrolny',
    en: 'control chart',
    definition: 'Wykres miary w kolejnych dniach z pasem zwykłej zmienności, do wykrywania zmian w procesie (tu: w samplerze).',
    lessons: ['5.23'],
  },
];

export default entries;

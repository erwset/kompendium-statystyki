/**
 * Hasła słownika wprowadzane przez lekcję 3.16 (scalane w src/content/glossary.ts).
 * Używane terminy z wcześniejszych lekcji (stopnie swobody, wynik z, rozkład normalny, wariancja sumy, rozkład gamma, fałszywy alarm)
 * mają już swoje hasła.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'rozkład chi-kwadrat',
    pl: 'rozkład chi-kwadrat',
    en: 'chi-squared distribution',
    definition: 'Rozkład sumy kwadratów kilku niezależnych wyników z; jego średnia to liczba stopni swobody.',
    lessons: ['3.16'],
    symbol: { tex: '\\chi^2_k = Z_1^2 + \\dots + Z_k^2', words: 'chi-kwadrat o k stopniach swobody to suma kwadratów k niezależnych wyników z' },
  },
  {
    id: 'rozkład t',
    pl: 'rozkład t (Studenta)',
    en: "Student's t distribution",
    definition: 'Rozkład wyniku z średniej, gdy odchylenie bierzemy z tej samej małej próby; dzwon o grubszych ogonach, które cienieją wraz z liczbą stopni swobody.',
    lessons: ['3.16'],
    symbol: { tex: 'T = Z / \\sqrt{\\chi^2_k / k}', words: 'wynik z podzielony przez pierwiastek z (chi-kwadrat / stopnie swobody)' },
  },
  {
    id: 'rozkład F',
    pl: 'rozkład F',
    en: 'F distribution',
    definition: 'Rozkład ilorazu dwóch wariancji z niezależnych prób z tego samego rozkładu normalnego.',
    lessons: ['3.16'],
    symbol: { tex: 'F = (\\chi^2_{d_1} / d_1) / (\\chi^2_{d_2} / d_2)', words: 'iloraz dwóch chi-kwadrat, każdego podzielonego przez własne stopnie swobody' },
  },
];

export default entries;

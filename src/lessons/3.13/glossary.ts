/**
 * Hasła słownika wprowadzane przez lekcję 3.13 (scalane w src/content/glossary.ts): rozkład Pareto, prawo potęgowe, krzywa Lorenza.
 * „Wykładnik ogona” ma hasło z lekcji 2.14 — tu dopisujemy tylko lekcję do listy (definicja identyczna co do znaku).
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'rozkład Pareto',
    pl: 'rozkład Pareto',
    en: 'Pareto distribution',
    definition: 'Rozkład wartości nie mniejszych od pewnego minimum, w którym szansa przekroczenia x maleje jak potęga x, więc bardzo duże wartości zdarzają się zaskakująco często.',
    lessons: ['3.13'],
    symbol: { tex: 'P(X > x) = (x_m / x)^{\\alpha}', words: 'szansa przekroczenia x to minimum podzielone przez x, podniesione do potęgi wykładnik' },
  },
  {
    id: 'prawo potęgowe',
    pl: 'prawo potęgowe',
    en: 'power law',
    definition: 'Zależność, w której „ile razy dalej” przekłada się zawsze na to samo „ile razy rzadziej”; na wykresie log–log to prosta.',
    lessons: ['3.13'],
  },
  {
    id: 'krzywa Lorenza',
    pl: 'krzywa Lorenza',
    en: 'Lorenz curve',
    definition: 'Wykres pokazujący, jaką część całego ruchu robi dana część użytkowników, ułożonych według aktywności.',
    lessons: ['3.13'],
  },
  {
    id: 'wykładnik ogona',
    pl: 'wykładnik ogona',
    en: 'tail index',
    definition: 'Liczba opisująca, jak wolno maleje szansa bardzo dużych wartości; im mniejsza, tym cięższy ogon, a przy 1 lub mniej średnia nie istnieje.',
    lessons: ['3.13'],
    symbol: { tex: '\\alpha', words: 'alfa — wykładnik ogona' },
  },
];

export default entries;

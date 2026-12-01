/**
 * Hasła słownika z lekcji 1.2 (scalane w src/content/glossary.ts): mediana, percentyl, kwartyl, kwantyl.
 * „Mediana” i „percentyl” mają już hasła w lekcji 7.1 — tu ta sama treść co do znaku (przy scalaniu wygrywa
 * pierwsza definicja, a 1.2 stoi w spisie wcześniej). Liczba 95 w definicji percentyla to przykład z 7.1.
 */
import { fmtInt } from '../../engine/format';
import type { GlossaryEntry } from '../../engine/types';
import { P_HIGH } from './model';

const L = ['1.2'];

const entries: GlossaryEntry[] = [
  {
    id: 'mediana',
    pl: 'mediana',
    en: 'median',
    definition: 'Wartość środkowa: połowa wartości jest od niej mniejsza, połowa większa; mało wrażliwa na nieliczne bardzo duże wartości.',
    lessons: L,
    symbol: { tex: '\\tilde{x}', words: 'mediana z x' },
  },
  {
    id: 'percentyl',
    pl: 'percentyl',
    en: 'percentile',
    definition: `Wartość, poniżej której leży podany procent danych; ${fmtInt(P_HIGH)}. percentyl czasu klatki to czas, którego nie przekracza ${fmtInt(P_HIGH)}% sesji.`,
    lessons: L,
  },
  {
    id: 'kwartyl',
    pl: 'kwartyl',
    en: 'quartile',
    definition: 'Jeden z trzech percentyli 25, 50 i 75, które dzielą szereg wartości na cztery części o równej liczbie wartości; drugi kwartyl to mediana.',
    lessons: L,
    symbol: { tex: 'Q_1,\\ Q_2,\\ Q_3', words: 'pierwszy, drugi i trzeci kwartyl' },
  },
  {
    id: 'kwantyl',
    pl: 'kwantyl',
    en: 'quantile',
    definition: 'To samo co percentyl, ale zapisane ułamkiem zamiast procentem: kwantyl 0,9 to 90. percentyl (p90).',
    lessons: L,
    symbol: { tex: 'q_{0{,}9}', words: 'kwantyl 0,9, czyli p90' },
  },
];

export default entries;

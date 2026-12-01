/**
 * Hasła słownika z lekcji 6.5. „Przedział ufności” istnieje już w src/lessons/7.1/glossary.ts — definicja
 * przepisana co do znaku (przy scaleniu wygrywa pierwsza, więc inna treść zrobiłaby z kopii w 7.1 martwą,
 * sprzeczną definicję). Pozostałe trzy hasła wprowadza ta lekcja.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'przedział ufności',
    pl: 'przedział ufności',
    en: 'confidence interval',
    definition: 'Zakres wartości zgodnych z danymi, policzony metodą, która w powtarzanych badaniach obejmuje prawdziwą wartość w podanym odsetku przypadków (np. 95%).',
    lessons: ['6.5'],
    symbol: { tex: '\\bar{x} \\pm z_{\\alpha/2} \\cdot \\frac{s}{\\sqrt{n}}', words: 'średnia plus minus mnożnik razy błąd standardowy' },
  },
  {
    id: 'poziom ufności',
    pl: 'poziom ufności',
    en: 'confidence level',
    definition: 'Odsetek powtórzeń, w których metoda liczenia przedziału ma obejmować prawdziwą wartość (np. 95%), ustalony przed policzeniem przedziału.',
    lessons: ['6.5'],
  },
  {
    id: 'pokrycie',
    pl: 'pokrycie',
    en: 'coverage',
    definition: 'Jak często metoda liczenia przedziału naprawdę obejmuje prawdziwą wartość; sprawdza się je symulacją, w której prawda jest znana.',
    lessons: ['6.5'],
  },
  {
    id: 'mnożnik przedziału',
    pl: 'mnożnik przedziału',
    en: 'critical value',
    definition: 'Ile błędów standardowych odkładamy od oszacowania w każdą stronę, żeby dostać przedział o danym poziomie ufności (1,96 dla 95%).',
    lessons: ['6.5'],
  },
];

export default entries;

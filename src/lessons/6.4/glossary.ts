/**
 * Hasła słownika z lekcji 6.4: estymator, błąd łączny, zgodność (scalane w src/content/glossary.ts).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['6.4'];

const entries: GlossaryEntry[] = [
  {
    id: 'estymator',
    pl: 'estymator',
    en: 'estimator',
    definition: 'Przepis na liczenie oszacowania z próby, np. „mediana współrzędnych zdarzeń z dnia”; ocenia się go po tym, jak trafia w wielu próbach.',
    lessons: L,
    symbol: { tex: '\\hat{\\theta}', words: 'oszacowanie policzone przepisem z próby (daszek nad prawdą θ)' },
  },
  {
    id: 'błąd łączny',
    pl: 'błąd łączny',
    en: 'root mean squared error',
    definition: 'Typowa odległość oszacowania od prawdy: pierwiastek ze średniego kwadratu tej odległości (RMSE; bez pierwiastka to średni kwadrat błędu, MSE); składa się z obciążenia i rozrzutu: błąd łączny² = obciążenie² + rozrzut².',
    lessons: L,
    symbol: { tex: '\\operatorname{RMSE} = \\sqrt{\\operatorname{bias}^2 + \\operatorname{Var}(\\hat{\\theta})}', words: 'błąd łączny = pierwiastek z (obciążenie do kwadratu + rozrzut do kwadratu)' },
  },
  {
    id: 'zgodność',
    pl: 'zgodność',
    en: 'consistency',
    definition: 'Cecha przepisu, którego wyniki przy coraz większej próbie zbiegają do prawdy.',
    lessons: L,
  },
];

export default entries;

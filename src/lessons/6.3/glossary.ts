import type { GlossaryEntry } from '../../engine/types';

/** Hasło wprowadzane przez lekcję 6.3. */
const entries: GlossaryEntry[] = [
  {
    id: 'centralne twierdzenie graniczne',
    pl: 'centralne twierdzenie graniczne',
    en: 'central limit theorem',
    definition:
      'Średnia wielu niezależnych obserwacji ma rozkład z prób coraz bliższy dzwonowi, jakikolwiek kształt mają same dane, o ile ich rozrzut jest skończony; jak szybko to następuje, zależy od ogona danych.',
    lessons: ['6.3'],
    symbol: { tex: '\\bar{x} \\approx \\mathcal{N}\\!\\left(\\mu, \\frac{\\sigma^2}{n}\\right)', words: 'średnia z próby ma w przybliżeniu rozkład normalny o średniej μ i odchyleniu σ przez pierwiastek z n' },
  },
];

export default entries;

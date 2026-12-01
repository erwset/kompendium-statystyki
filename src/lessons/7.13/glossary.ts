/** Lekcja 7.13 — hasła słownika: szansa, że zmiana jest poprawą; czynnik Bayesa. */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'szansa, że zmiana jest poprawą',
    pl: 'szansa, że zmiana jest poprawą',
    en: 'posterior probability of improvement',
    definition: 'Szansa, liczona z przekonań zaktualizowanych, że prawdziwa wartość po zmianie jest lepsza niż przed; zależy od przekonania wstępnego i nie jest wartością p ani szansą przewagi.',
    lessons: ['7.13'],
    symbol: { tex: 'P(\\theta_{po} < \\theta_{przed} \\mid \\text{dane})', words: 'szansa, że odsetek po jest mniejszy niż odsetek przed, pod warunkiem danych' },
  },
  {
    id: 'czynnik Bayesa',
    pl: 'czynnik Bayesa',
    en: 'Bayes factor',
    definition: 'Ile razy lepiej dane pasują do jednej opowieści o świecie niż do drugiej, czyli stosunek szansy na takie dane w jednej opowieści do szansy na nie w drugiej.',
    lessons: ['7.13'],
    symbol: { tex: 'BF_{10} = \\frac{p(\\text{dane} \\mid H_1)}{p(\\text{dane} \\mid H_0)}', words: 'szansa danych w opowieści 1 przez szansę danych w opowieści 0' },
  },
];

export default entries;

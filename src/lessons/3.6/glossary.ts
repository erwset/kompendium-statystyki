/**
 * Hasła słownika wprowadzane przez lekcję 3.6 (scalane w src/content/glossary.ts).
 * Używane terminy z wcześniejszych lekcji (rozkład Poissona, wskaźnik rozproszenia, tempo, woksel, niezależność)
 * mają już swoje hasła.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'proces poissona',
    pl: 'proces Poissona',
    en: 'Poisson process',
    definition: 'Zdarzenia rozsiane w czasie lub przestrzeni całkiem losowo: niezależnie od siebie i z tą samą intensywnością wszędzie; liczba zdarzeń w obszarze ma rozkład Poissona ze średnią intensywność × wielkość obszaru.',
    lessons: ['3.6'],
    symbol: { tex: 'N(A) \\sim \\mathrm{Pois}(\\lambda |A|)', words: 'liczba zdarzeń w obszarze A ma rozkład Poissona ze średnią intensywność razy wielkość A' },
  },
  {
    id: 'intensywność',
    pl: 'intensywność',
    en: 'intensity',
    definition: 'Średnia liczba zdarzeń na jednostkę czasu lub objętości, na przykład kolizji na sekundę albo na metr sześcienny Areny.',
    lessons: ['3.6'],
    symbol: { tex: '\\lambda', words: 'lambda — średnia liczba zdarzeń na jednostkę czasu albo objętości' },
  },
  {
    id: 'pełna losowość przestrzenna',
    pl: 'pełna losowość przestrzenna',
    en: 'complete spatial randomness',
    definition: 'Układ punktów z procesu Poissona o stałej intensywności: wzorzec „czystego przypadku”, z którym porównuje się mapy zdarzeń.',
    lessons: ['3.6'],
  },
  {
    id: 'skupianie',
    pl: 'skupianie',
    en: 'clustering',
    definition: 'Punkty zbijają się w grupy częściej niż przy czystym przypadku; zliczenia w komórkach mają wskaźnik rozproszenia wyraźnie powyżej 1.',
    lessons: ['3.6'],
  },
  {
    id: 'regularność',
    pl: 'regularność',
    en: 'regularity',
    definition: 'Punkty trzymają odstępy i są rozłożone równiej niż przy czystym przypadku; zliczenia w komórkach mają wskaźnik rozproszenia poniżej 1.',
    lessons: ['3.6'],
  },
];

export default entries;

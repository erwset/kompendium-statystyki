import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'skala pewności', pl: 'skala pewności', en: 'strength-of-evidence scale',
    definition: 'Umowa kompendium: trzy szczeble sformułowań („zgodne z”, „sugeruje”, „wykazano”) dobierane do rodzaju dowodu, a nie do wartości p.',
    lessons: ['11.17'],
  },
  {
    id: 'kryteria bradforda hilla', pl: 'kryteria Bradforda Hilla', en: 'Bradford Hill criteria',
    definition: 'Dziewięć pytań pomocniczych przy ocenie, czy zależność jest przyczynowa: siła, spójność, swoistość, kolejność w czasie, gradient, mechanizm, zgodność, eksperyment i analogia.',
    lessons: ['11.17'],
  },
  {
    id: 'pełny wniosek', pl: 'pełny wniosek', en: 'complete conclusion statement',
    definition: 'Zdanie z efektem w jednostkach, przedziałem, metodą, założeniem i ograniczeniem, z którego czytelnik sam oceni, ile wiemy.',
    lessons: ['11.17'],
  },
];
export default entries;

import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'losowy przydział', pl: 'losowy przydział', en: 'random assignment',
    definition: 'O tym, kto dostaje zmianę, decyduje los (na przykład skrót identyfikatora), niezależnie od jakichkolwiek cech sesji czy gracza.',
    lessons: ['11.3'], symbol: { tex: 'T \\perp (Y(0), Y(1))', words: 'przydział niezależny od obu wyników: bez zmiany i ze zmianą' },
  },
  {
    id: 'eksperyment z losowym przydziałem', pl: 'eksperyment z losowym przydziałem', en: 'randomized experiment',
    definition: 'Porównanie grup utworzonych losowym przydziałem w tym samym czasie.',
    lessons: ['11.3'],
  },
  {
    id: 'równowaga grup', pl: 'równowaga grup', en: 'covariate balance',
    definition: 'Grupy mają podobne udziały i średnie cech, zarówno zmierzonych, jak i niezmierzonych.',
    lessons: ['11.3'],
  },
  {
    id: 'mechanizm przydziału', pl: 'mechanizm przydziału', en: 'assignment mechanism',
    definition: 'Reguła decydująca o tym, kto dostaje zmianę: los, kalendarz, decyzja gracza i tym podobne.',
    lessons: ['11.3'],
  },
];
export default entries;

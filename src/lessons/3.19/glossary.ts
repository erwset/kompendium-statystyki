/**
 * Hasła słownika wprowadzane przez lekcję 3.19. Używane terminy (dystrybuanta, wynik z, stopnie swobody,
 * parametr kształtu, fałszywy alarm, nazwy rozkładów) mają już hasła z wcześniejszych lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'poprawka na ciągłość',
    pl: 'poprawka na ciągłość',
    en: 'continuity correction',
    definition: 'Przesunięcie progu o pół jednostki (np. „co najmniej 6” liczone od 5,5), gdy liczby całkowite przybliżamy gładką krzywą.',
    lessons: ['3.19'],
  },
  {
    id: 'rozkład graniczny',
    pl: 'rozkład graniczny',
    en: 'limiting distribution',
    definition: 'Rozkład, do którego inny rozkład zbliża się coraz bardziej, gdy jego parametr dąży do skrajnej wartości (np. t przy rosnącej liczbie stopni swobody przechodzi w normalny).',
    lessons: ['3.19'],
  },
];

export default entries;

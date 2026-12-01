/**
 * Hasła słownika wprowadzane przez lekcję 3.1 (scalane w src/content/glossary.ts).
 * Używane terminy z wcześniejszych lekcji (częstość, wariancja, odchylenie standardowe) mają już swoje hasła.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'rozkład zero-jedynkowy',
    pl: 'rozkład zero-jedynkowy',
    en: 'Bernoulli distribution',
    definition: 'Rozkład wielkości, która przyjmuje tylko 1 („tak”) z szansą p albo 0 („nie”) z szansą 1 − p — na przykład awaria w sesji.',
    lessons: ['3.1'],
    symbol: { tex: 'X \\sim \\mathrm{Bernoulli}(p)', words: 'X ma rozkład zero-jedynkowy z parametrem p' },
  },
  {
    id: 'parametr',
    pl: 'parametr',
    en: 'parameter',
    definition: 'Liczba, która wybiera jeden rozkład z całej rodziny, na przykład szansa awarii p w rozkładzie zero-jedynkowym.',
    lessons: ['3.1'],
  },
  {
    id: 'sukces',
    pl: 'sukces',
    en: 'success',
    definition: 'Umowna nazwa wyniku 1 w kolumnie tak/nie — także wtedy, gdy tym wynikiem jest awaria.',
    lessons: ['3.1'],
  },
  {
    id: 'rozkład teoretyczny',
    pl: 'rozkład teoretyczny',
    en: 'theoretical distribution',
    definition: 'Rozkład policzony ze wzoru przy danym parametrze, z którym porównujemy dane.',
    lessons: ['3.1'],
  },
  {
    id: 'dopasowanie rozkładu',
    pl: 'dopasowanie rozkładu',
    en: 'distribution fitting',
    definition: 'Dobranie parametrów tak, żeby rozkład teoretyczny jak najlepiej pasował do danych; dla kolumny tak/nie to po prostu p = odsetek jedynek.',
    lessons: ['3.1'],
  },
];

export default entries;

/**
 * Hasła słownika wprowadzane przez lekcję 2.13 (scalane w src/content/glossary.ts).
 * „Niezależność", „prawdopodobieństwo warunkowe", „rozkład prawdopodobieństwa" i „histogram" mają już hasła
 * w innych lekcjach — tu ich nie powtarzamy.
 */
import type { GlossaryEntry } from '../../engine/types';
import { AVATARS, K } from './model';
import { avatarsText, avatarsWith, binText } from './scene';

const entries: GlossaryEntry[] = [
  {
    id: 'rozkład łączny',
    pl: 'rozkład łączny',
    en: 'joint distribution',
    definition: `Szanse wszystkich par wartości dwóch zmiennych naraz, na przykład jaka część klatek ma ${avatarsText(AVATARS[0])} w kadrze i trwa ${binText(0)}; wszystkie pola razem dają 1.`,
    lessons: ['2.13'],
    symbol: { tex: 'P(X = x,\\ Y = y)', words: 'szansa, że X = x i jednocześnie Y = y' },
  },
  {
    id: 'rozkład brzegowy',
    pl: 'rozkład brzegowy',
    en: 'marginal distribution',
    definition: 'Rozkład jednej zmiennej otrzymany przez zsumowanie rozkładu łącznego po drugiej zmiennej — zwykły histogram jednej cechy, bez informacji o drugiej.',
    lessons: ['2.13'],
    symbol: { tex: 'P(X = x) = \\sum_y P(X = x,\\ Y = y)', words: 'szansa X = x to suma szans łącznych po wszystkich y' },
  },
  {
    id: 'rozkład warunkowy',
    pl: 'rozkład warunkowy',
    en: 'conditional distribution',
    definition: 'Rozkład jednej zmiennej wśród przypadków, w których druga ma ustaloną wartość: przekrój tabeli przeskalowany tak, żeby dawał razem 1.',
    lessons: ['2.13'],
    symbol: { tex: 'P(Y = y \\mid X = x)', words: 'szansa Y = y pod warunkiem X = x' },
  },
  {
    id: 'średnia warunkowa',
    pl: 'średnia warunkowa',
    en: 'conditional mean',
    definition: `Średnia jednej zmiennej w przekroju przy ustalonej wartości drugiej, na przykład średni czas klatki wśród klatek z ${avatarsWith(AVATARS[K - 1])}.`,
    lessons: ['2.13'],
    symbol: { tex: 'E[Y \\mid X = x]', words: 'średnia Y wśród przypadków z X = x' },
  },
];

export default entries;

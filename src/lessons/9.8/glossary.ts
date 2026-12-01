/** Hasła słownika z lekcji 9.8 (scalane w src/content/glossary.ts); żadne nie istnieje w innej lekcji. */
import type { GlossaryEntry } from '../../engine/types';

const L = ['9.8'];

const entries: GlossaryEntry[] = [
  { id: 'regresja logistyczna', pl: 'regresja logistyczna', en: 'logistic regression', lessons: L,
    definition: 'Model dla wyniku tak albo nie, w którym logarytm kursu jest prostą od zmiennej objaśniającej, więc szansa leży na krzywej S.',
    symbol: { tex: '\\log\\frac{p}{1-p} = b_0 + b_1 x', words: 'logarytm kursu = przesunięcie + współczynnik × x' } },
  { id: 'logarytm kursu', pl: 'logarytm kursu', en: 'log-odds (logit)', lessons: L,
    definition: 'Logarytm naturalny kursu, który zamienia mnożenie kursu w dodawanie i może przyjąć każdą wartość od minus do plus nieskończoności.',
    symbol: { tex: '\\log\\frac{p}{1-p}', words: 'logarytm naturalny z (szansa / (1 − szansa))' } },
  { id: 'krzywa logistyczna', pl: 'krzywa logistyczna', en: 'logistic curve', lessons: L,
    definition: 'Krzywa S, która zbliża się do 0% i 100%, ale ich nie przekracza, i jest najbardziej stroma przy szansie 50%.',
    symbol: { tex: 'p = \\frac{1}{1+e^{-z}}', words: 'szansa = 1 / (1 + e^(−logarytm kursu))' } },
];

export default entries;

/**
 * Hasła słownika z lekcji 14.23 (scalane w src/content/glossary.ts).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.23'];

const entries: GlossaryEntry[] = [
  { id: 'ocena kroczącym oknem', pl: 'ocena kroczącym oknem', en: 'rolling-origin evaluation', definition: 'Ocena prognozy przez wielokrotne powtórzenie: ucz na przeszłości, prognozuj następny okres, odsłoń prawdę, przesuń chwilę dalej.', lessons: L },
  { id: 'średni błąd bezwzględny', pl: 'średni błąd bezwzględny', en: 'mean absolute error', definition: 'Średnia z wielkości pomyłek prognozy bez znaku, w jednostkach metryki.', lessons: L },
  { id: 'średni bezwzględny błąd procentowy', pl: 'średni bezwzględny błąd procentowy', en: 'mean absolute percentage error', definition: 'Średnia z pomyłek podzielonych przez prawdziwą wartość, w procentach; zawodzi przy małych wartościach i przy zerze.', lessons: L },
  { id: 'błąd względem prognozy naiwnej', pl: 'błąd względem prognozy naiwnej', en: 'relative MAE', definition: 'Średni błąd bezwzględny prognozy podzielony przez średni błąd bezwzględny prognozy naiwnej; poniżej 1 prognoza wnosi coś ponad „to samo co wczoraj”.', lessons: L },
  { id: 'test diebolda–mariano', pl: 'test Diebolda–Mariano', en: 'Diebold–Mariano test', definition: 'Test, który sprawdza, czy jedna prognoza myli się średnio mniej niż druga, porównując ich błędy z tych samych chwil.', lessons: L },
  { id: 'pokrycie pasa', pl: 'pokrycie pasa', en: 'interval coverage', definition: 'Jaka część prawdziwych wartości wpadła do pasa prognozy; dla pasa 95% powinno wynosić około 95%.', lessons: L },
];

export default entries;

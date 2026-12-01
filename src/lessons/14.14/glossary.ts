/**
 * Hasła słownika z lekcji 14.14 (scalane w src/content/glossary.ts).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.14'];

const entries: GlossaryEntry[] = [
  { id: 'regularyzacja', pl: 'regularyzacja', en: 'regularization', definition: 'Dopisanie do błędu dopasowania kary za duże współczynniki, żeby model nie dopasowywał się do szumu.', lessons: L },
  { id: 'lasso', pl: 'lasso', en: 'lasso', definition: 'Kara proporcjonalna do sumy wartości bezwzględnych współczynników, która ustawia część z nich dokładnie na zero, czyli wybiera cechy.', lessons: L },
  { id: 'kara grzbietowa', pl: 'kara grzbietowa', en: 'ridge', definition: 'Kara proporcjonalna do sumy kwadratów współczynników, która zmniejsza wszystkie, żadnego nie zeruje, a podobne cechy dzielą wpływ.', lessons: L },
  { id: 'cecha', pl: 'cecha', en: 'feature', definition: 'Jedna liczba opisująca gracza, na przykład minuty w Arenie na sesję.', lessons: L },
  { id: 'współliniowość', pl: 'współliniowość', en: 'collinearity', definition: 'Dwie lub więcej kolumn modelu niosą prawie tę samą informację, więc ich współczynniki są bardzo niepewne.', lessons: L },
  { id: 'przeuczenie', pl: 'przeuczenie', en: 'overfitting', definition: 'Model dopasował się do przypadkowego szumu danych uczących, więc na nowych danych przewiduje gorzej niż prostszy model.', lessons: L },
  { id: 'walidacja krzyżowa', pl: 'walidacja krzyżowa', en: 'cross-validation', definition: 'Podział danych na części, z których każda po kolei udaje nowe dane dla modelu dopasowanego na pozostałych.', lessons: L },
  { id: 'ścieżka współczynników', pl: 'ścieżka współczynników', en: 'coefficient path', definition: 'Wykres pokazujący, jak każdy współczynnik zmienia się przy zmianie siły kary.', lessons: L },
];

export default entries;

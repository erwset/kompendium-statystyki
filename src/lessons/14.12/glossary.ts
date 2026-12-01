/**
 * Hasła słownika z lekcji 14.12 (scalane w src/content/glossary.ts).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.12'];

const entries: GlossaryEntry[] = [
  { id: 'krzywa roc', pl: 'krzywa ROC', en: 'ROC curve', definition: 'Wykres czułości względem odsetka fałszywych alarmów dla wszystkich możliwych progów naraz.', lessons: L },
  {
    id: 'auc', pl: 'AUC', en: 'area under the ROC curve', definition: 'Pole pod krzywą ROC, równe szansie, że losowy przypadek ze zdarzeniem dostanie wyższy wynik niż losowy bez zdarzenia.', lessons: L,
    symbol: { tex: 'P(S_1 > S_0)', words: 'szansa, że wynik losowego przypadku ze zdarzeniem przewyższa wynik losowego bez zdarzenia' },
  },
  { id: 'krzywa precyzja–czułość', pl: 'krzywa precyzja–czułość', en: 'precision–recall curve', definition: 'Wykres precyzji względem czułości dla wszystkich progów; przy rzadkich zdarzeniach pokazuje koszt fałszywych alarmów.', lessons: L },
  { id: 'średnia precyzja', pl: 'średnia precyzja', en: 'average precision', definition: 'Pole pod krzywą precyzja–czułość; model zgadujący ma ją równą częstości zdarzenia.', lessons: L },
  { id: 'szansa przewagi', pl: 'szansa przewagi', en: 'probability of superiority', definition: 'Szansa, że losowa obserwacja z jednej grupy wypadnie lepiej (np. będzie mniejsza) od losowej obserwacji z drugiej grupy.', lessons: L },
];

export default entries;

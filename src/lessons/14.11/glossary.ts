/**
 * Hasła słownika z lekcji 14.11 (scalane w src/content/glossary.ts).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.11'];

const entries: GlossaryEntry[] = [
  { id: 'odejście gracza', pl: 'odejście gracza', en: 'churn', definition: 'Gracz przestaje grać w ustalonym okresie, na przykład nie ma żadnej sesji przez następny miesiąc.', lessons: L },
  { id: 'próg decyzyjny', pl: 'próg decyzyjny', en: 'decision threshold', definition: 'Szansa z modelu, od której model „wskazuje” gracza, na przykład dostaje on bonus.', lessons: L },
  { id: 'tabela pomyłek', pl: 'tabela pomyłek', en: 'confusion matrix', definition: 'Tabela 2 × 2: co model wskazał kontra co się stało — trafienia, fałszywe alarmy, przeoczenia i spokojnie zostawieni.', lessons: L },
  {
    id: 'precyzja', pl: 'precyzja', en: 'precision', definition: 'Jaka część wskazanych przez model naprawdę ma daną cechę (tu: odeszła); to samo co wartość predykcyjna dodatnia.', lessons: L,
    symbol: { tex: 'TP / (TP + FP)', words: 'trafione / (trafione + fałszywe alarmy)' },
  },
  {
    id: 'trafność', pl: 'trafność', en: 'accuracy', definition: 'Jaka część wszystkich decyzji modelu okazała się dobra, bez względu na to, ile kosztuje każda pomyłka.', lessons: L,
    symbol: { tex: '(TP + TN) / n', words: '(trafione + spokojnie zostawieni) / wszyscy' },
  },
  { id: 'koszt pomyłki', pl: 'koszt pomyłki', en: 'misclassification cost', definition: 'Ile kosztuje każde pole tabeli pomyłek; z tych kosztów wynika najtańszy próg decyzyjny.', lessons: L },
];

export default entries;

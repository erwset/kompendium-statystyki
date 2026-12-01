/** Lekcja 13.S1 — studium nie wprowadza haseł; dopisuje się do list lekcji haseł, których używa (definicje jak u właścicieli). */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'zagrożenie porównania przed/po', pl: 'zagrożenie porównania przed/po', en: 'threat to validity',
    definition: 'Zjawisko inne niż badana zmiana, które przesuwa wynik porównania przed/po albo zmienia jego wielkość.',
    lessons: ['13.S1'],
  },
  {
    id: 'zdarzenie współbieżne', pl: 'zdarzenie współbieżne', en: 'concurrent event',
    definition: 'Inna zmiana w tym samym czasie co badana (aktualizacja sterowników, święto, kampania), której skutek miesza się ze skutkiem badanej zmiany.',
    lessons: ['13.S1'],
  },
  {
    id: 'przerwany szereg czasowy', pl: 'przerwany szereg czasowy', en: 'interrupted time series',
    definition: 'Metoda, w której linię z okresu „przed” przedłuża się w okres „po” jako świat bez zmiany, a efekt to odchylenie obserwacji od tej linii.',
    lessons: ['13.S1'],
  },
  {
    id: 'błędy neweya–westa', pl: 'błędy Neweya–Westa', en: 'Newey–West (HAC) standard errors',
    definition: 'Gotowa w programach wersja poprawki na autokorelację, która uwzględnia podobieństwo reszt na kilka dni wstecz.',
    lessons: ['13.S1'],
  },
  {
    id: 'test fałszywej daty', pl: 'test fałszywej daty', en: 'placebo-in-time test',
    definition: 'Ta sama metoda zastosowana do okresu „przed” z udawanymi datami zmiany; prawdziwy wynik powinien wyróżniać się spośród fałszywych.',
    lessons: ['13.S1'],
  },
  {
    id: 'różnica w różnicach', pl: 'różnica w różnicach', en: 'difference-in-differences',
    definition: 'Efekt policzony jako zmiana w grupie ze zmianą minus zmiana w grupie bez zmiany w tych samych dniach.',
    lessons: ['13.S1'],
  },
  {
    id: 'założenie równoległych trendów', pl: 'założenie równoległych trendów', en: 'parallel trends assumption',
    definition: 'Przyjęcie, że bez zmiany luka między grupami zostałaby po wdrożeniu taka sama jak przed; dane z okresu przed mogą mu tylko nie przeczyć, nie mogą go udowodnić.',
    lessons: ['13.S1'],
  },
  {
    id: 'pełny tydzień', pl: 'pełny tydzień', en: 'full week',
    definition: 'Okno porównania złożone z całych tygodni, w którym każdy dzień tygodnia występuje tyle samo razy.',
    lessons: ['13.S1'],
  },
];
export default entries;

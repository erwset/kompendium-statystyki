/**
 * Hasła słownika wprowadzane przez lekcję 0.2 (scalane w src/content/glossary.ts).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['0.2'];

const entries: GlossaryEntry[] = [
  { id: 'zmienna', pl: 'zmienna', en: 'variable', definition: 'Kolumna danych, która w każdym wierszu ma jakąś wartość, np. czas klatki albo strefa startu sesji.', lessons: L },
  { id: 'zmienna ciągła', pl: 'zmienna ciągła', en: 'continuous', definition: 'Liczba, która może przyjąć dowolną wartość z przedziału, np. czas klatki w milisekundach.', lessons: L },
  { id: 'zliczenie', pl: 'zliczenie', en: 'count', definition: 'Liczba całkowita mówiąca, ile razy coś się zdarzyło, np. liczba przycięć w sesji.', lessons: L },
  { id: 'zmienna tak/nie', pl: 'zmienna tak/nie', en: 'binary', definition: 'Kolumna z dwiema wartościami zapisanymi jako 1 („tak”) i 0 („nie”), np. czy w sesji była awaria.', lessons: L },
  {
    id: 'odsetek',
    pl: 'odsetek',
    en: 'proportion',
    definition: 'Jaka część wierszy ma daną cechę — czyli średnia z zer i jedynek, np. odsetek sesji z awarią.',
    lessons: L,
    symbol: { tex: '\\hat{p}', words: 'odsetek policzony z danych (p z daszkiem)' },
  },
  { id: 'zmienna kategoryczna', pl: 'zmienna kategoryczna', en: 'categorical, nominal', definition: 'Nazwy grup bez kolejności, nawet gdy zapisano je numerami, np. strefa startu albo identyfikator gracza.', lessons: L },
  { id: 'zmienna porządkowa', pl: 'zmienna porządkowa', en: 'ordinal', definition: 'Grupy z kolejnością, ale bez znanych odstępów między nimi, np. klasa sprzętu słaby < średni < mocny.', lessons: L },
  { id: 'znacznik czasu', pl: 'znacznik czasu', en: 'timestamp', definition: 'Chwila na osi czasu, której zero (strefa czasowa, początek liczenia) jest umowne; różnica dwóch znaczników to czas trwania.', lessons: L },
  { id: 'dane kołowe', pl: 'dane kołowe', en: 'circular data', definition: 'Wartości na kole, gdzie po największej wraca najmniejsza: kąt kierunku (po 359° jest 0°) albo pora doby.', lessons: L },
  { id: 'dominanta', pl: 'dominanta', en: 'mode', definition: 'Wartość, która występuje w danych najczęściej, np. strefa, w której startuje najwięcej sesji.', lessons: L },
  {
    id: 'sprawdzian przekodowania',
    pl: 'sprawdzian przekodowania',
    en: 'invariance check',
    definition: 'Test, czy wynik działania przeżywa inny, równie poprawny zapis danych (inne numery, inna jednostka, inne zero); jeśli nie przeżywa, działanie jest niedozwolone.',
    lessons: L,
  },
];

export default entries;

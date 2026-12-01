/**
 * Hasła słownika z lekcji 12.10. Wprowadza: lejek, retencja, kohorta, czas do powrotu, dojrzałość kohorty.
 * Narażeni, krzywa Kaplana–Meiera i cenzurowanie — definicje słowo w słowo z wcześniejszych lekcji (scalanie list lekcji).
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  { id: 'lejek', pl: 'lejek', en: 'funnel', definition: 'Ciąg kroków, które gracz robi w ustalonej kolejności; każdy odsetek liczymy wśród tych, którzy zrobili krok poprzedni.', lessons: ['12.10'] },
  { id: 'retencja', pl: 'retencja', en: 'retention', definition: 'Odsetek graczy, którzy wrócili w ustalonym czasie od pierwszej sesji, zawsze z definicją: „w ciągu N dni” albo „dokładnie w dniu N”.', lessons: ['12.10'] },
  { id: 'kohorta', pl: 'kohorta', en: 'cohort', definition: 'Gracze, którzy zaczęli w tym samym okresie albo na tym samym buildzie i są obserwowani razem.', lessons: ['12.10'] },
  { id: 'czas do powrotu', pl: 'czas do powrotu', en: 'time to return', definition: 'Liczba dni od pierwszej sesji do następnej; u graczy, którzy jeszcze nie wrócili, znamy tylko jej dolną granicę.', lessons: ['12.10'] },
  { id: 'dojrzałość kohorty', pl: 'dojrzałość kohorty', en: 'cohort maturity', definition: 'Czy gracze byli obserwowani co najmniej tyle dni, ile mierzy wskaźnik.', lessons: ['12.10'] },
  { id: 'narażeni', pl: 'narażeni', en: 'risk set', definition: 'W danej chwili gracze, o których wiemy, że jeszcze trwają (ich obserwacja sięga tej chwili).', lessons: ['12.10'] },
  { id: 'krzywa Kaplana–Meiera', pl: 'krzywa Kaplana–Meiera', en: 'Kaplan–Meier estimator', definition: 'Krzywa przetrwania liczona z danych z urwanymi obserwacjami jako iloczyn szans przetrwania kolejnych chwil z odejściem.', lessons: ['12.10'] },
  { id: 'cenzurowanie', pl: 'cenzurowanie', en: 'censoring', definition: 'Jednostka jest w danych, ale wiemy o niej tylko „co najmniej tyle”, bo obserwacja urwała się wcześniej.', lessons: ['12.10'] },
];
export default entries;

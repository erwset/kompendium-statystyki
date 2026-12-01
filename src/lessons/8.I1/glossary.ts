import type { GlossaryEntry } from '../../engine/types';

// Hasła wprowadzane przez 8.I1 (definicje co do znaku jak w pozostałych lekcjach — scalanie łączy listy lekcji).
const entries: GlossaryEntry[] = [
  { id: 'narażeni', pl: 'narażeni', en: 'risk set', definition: 'W danej chwili gracze, o których wiemy, że jeszcze trwają (ich obserwacja sięga tej chwili).', lessons: ['8.I1'] },
  { id: 'krzywa Kaplana–Meiera', pl: 'krzywa Kaplana–Meiera', en: 'Kaplan–Meier estimator', definition: 'Krzywa przetrwania liczona z danych z urwanymi obserwacjami jako iloczyn szans przetrwania kolejnych chwil z odejściem.', lessons: ['8.I1'] },
  { id: 'mediana przetrwania', pl: 'mediana przetrwania', en: 'median survival time', definition: 'Pierwsza chwila, w której krzywa spada do połowy lub niżej.', lessons: ['8.I1'] },
];

export default entries;

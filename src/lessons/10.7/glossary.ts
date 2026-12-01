/** Hasła słownika z lekcji 10.7. Punkt zmiany i suma skumulowana należą do 8.G6. */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'koszt podziału',
    pl: 'koszt podziału',
    en: 'segmentation cost',
    definition: 'Rozrzut, który zostaje, gdy szereg podzielimy w danym dniu na „przed” i „po” i każdą część opiszemy jej własną średnią: suma kwadratów odchyleń w obu częściach.',
    lessons: ['10.7'],
  },
  {
    id: 'przedział daty zmiany',
    pl: 'przedział daty zmiany',
    en: 'change-point date interval',
    definition: 'Zakres dni, w którym z podaną szansą (np. 95%) nastąpiła zmiana poziomu, liczony z tego, jak bardzo koszt podziału rośnie z dala od najlepszego dnia.',
    lessons: ['10.7'],
  },
  {
    id: 'podział binarny',
    pl: 'podział binarny',
    en: 'binary segmentation',
    definition: 'Szukanie wielu zmian przez dzielenie szeregu w najlepszym miejscu i powtarzanie tego w każdym kawałku, dopóki podział jest wart kary.',
    lessons: ['10.7'],
  },
  {
    id: 'kara',
    pl: 'kara',
    en: 'penalty',
    definition: 'Najmniejszy spadek kosztu podziału, za który przyjmujemy kolejną zmianę; chroni przed cięciem samego szumu.',
    lessons: ['10.7'],
  },
];
export default entries;

/** Hasła słownika z lekcji 10.6. Test CUSUM i suma skumulowana należą do 8.G6, odporny wynik z do 1.6. */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'anomalia',
    pl: 'anomalia',
    en: 'anomaly',
    definition: 'Pomiar, który odbiega od tego, czego spodziewamy się w danej chwili, bardziej niż zwykły szum.',
    lessons: ['10.6'],
  },
  {
    id: 'karta kontrolna',
    pl: 'karta kontrolna',
    en: 'control chart',
    definition: 'Wykres pomiarów z linią środka i granicami policzonymi z okresu bazowego, na którym punkt poza granicami to alarm.',
    lessons: ['10.6'],
  },
  {
    id: 'okres bazowy',
    pl: 'okres bazowy',
    en: 'baseline period',
    definition: 'Okres „normalnej pracy”, z którego liczymy środek i rozrzut granic alarmu.',
    lessons: ['10.6'],
  },
  {
    id: 'próg sezonowy',
    pl: 'próg sezonowy',
    en: 'seasonal threshold',
    definition: 'Granica alarmu liczona osobno dla każdej pozycji w rytmie, na przykład dla każdej godziny doby.',
    lessons: ['10.6'],
  },
  {
    id: 'karta cusum',
    pl: 'karta CUSUM',
    en: 'CUSUM chart',
    definition: 'Alarm na żywo z narastającej sumy nadwyżek ponad dopuszczalny luz, czuły na małe trwałe przesunięcia.',
    lessons: ['10.6'],
  },
  {
    id: 'średni czas do alarmu',
    pl: 'średni czas do alarmu',
    en: 'average run length',
    definition: 'Ile sprawdzeń mija średnio do alarmu: bez zmiany mierzy fałszywe alarmy, po zmianie szybkość wykrycia.',
    lessons: ['10.6'],
  },
];
export default entries;

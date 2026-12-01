/**
 * Hasła słownika z lekcji 1.16 (scalane w src/content/glossary.ts). Terminy używane, a wprowadzone gdzie indziej
 * (średnia ważona, szum, mediana, miara odporna, wartość odstająca), są w słownikach swoich lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';
import { HOURS, WEEK } from './model';

const entries: GlossaryEntry[] = [
  {
    id: 'szereg czasowy',
    pl: 'szereg czasowy',
    en: 'time series',
    definition: 'Pomiary ułożone w kolejności czasu, zwykle w równych odstępach — na przykład średni czas klatki dzień po dniu.',
    lessons: ['1.16'],
  },
  {
    id: 'rytm tygodniowy',
    pl: 'rytm tygodniowy',
    en: 'weekly seasonality',
    definition: `Wzór, który powtarza się co ${WEEK} dni — na przykład dłuższe klatki w każdy weekend.`,
    lessons: ['1.16'],
  },
  {
    id: 'rytm dobowy',
    pl: 'rytm dobowy',
    en: 'daily seasonality',
    definition: `Wzór, który powtarza się co ${HOURS} godziny — na przykład mało sesji nad ranem i najwięcej wieczorem.`,
    lessons: ['1.16'],
  },
  {
    id: 'profil dobowy',
    pl: 'profil dobowy',
    en: 'daily profile',
    definition: 'Średnia dla każdej godziny doby z wielu dni: osobno ze wszystkich pomiarów o północy, osobno o pierwszej w nocy i tak dalej.',
    lessons: ['1.16'],
  },
  {
    id: 'średnia krocząca',
    pl: 'średnia krocząca',
    en: 'moving average',
    definition: 'Średnia z ostatnich k punktów, liczona od nowa dla każdego punktu szeregu.',
    lessons: ['1.16'],
    symbol: { tex: '\\bar{x}_t^{(k)} = \\frac{1}{k}\\sum_{j=0}^{k-1} x_{t-j}', words: 'średnia krocząca w chwili t z k ostatnich punktów' },
  },
  {
    id: 'okno',
    pl: 'okno',
    en: 'window',
    definition: 'Zakres kolejnych punktów, z których liczymy średnią kroczącą; jego długość to liczba tych punktów.',
    lessons: ['1.16'],
  },
  {
    id: 'wygładzanie wykładnicze',
    pl: 'wygładzanie wykładnicze',
    en: 'exponential smoothing',
    definition: 'Średnia ważona wszystkich dotychczasowych punktów z wagami malejącymi wstecz, liczona jednym prostym wzorem: współczynnik × pomiar dziś + (1 − współczynnik) × wynik wczoraj.',
    lessons: ['1.16'],
    symbol: { tex: 's_t = \\alpha x_t + (1-\\alpha)\\, s_{t-1}', words: 'wartość wygładzona teraz z pomiaru teraz i wartości wygładzonej poprzednio; α — współczynnik wygładzania' },
  },
];

export default entries;

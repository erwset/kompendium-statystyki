/** Hasła słownika wprowadzane przez lekcję 5.13 (scalane w src/content/glossary.ts). */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'częstotliwość',
    pl: 'częstotliwość',
    en: 'frequency',
    definition: 'Ile pełnych cykli (obrotów, powtórzeń rytmu) przypada na sekundę; jednostka to herc (Hz).',
    lessons: ['5.13'],
    symbol: { tex: 'f', words: 'częstotliwość w hercach' },
  },
  {
    id: 'częstość próbkowania',
    pl: 'częstość próbkowania',
    en: 'sampling rate',
    definition: 'Ile próbek zapisujemy na sekundę, czyli 1 / odstęp zapisu.',
    lessons: ['5.13'],
    symbol: { tex: 'f_s', words: 'częstość próbkowania' },
  },
  {
    id: 'aliasing',
    pl: 'aliasing',
    en: 'aliasing',
    definition: 'Szybka zmiana zapisana za rzadko wygląda w danych jak wolniejsza albo przeciwna.',
    lessons: ['5.13'],
  },
  {
    id: 'reguła nyquista',
    pl: 'reguła Nyquista',
    en: 'Nyquist criterion',
    definition: 'Żeby odtworzyć zmianę, trzeba próbkować ponad dwa razy częściej, niż ona się powtarza.',
    lessons: ['5.13'],
    symbol: { tex: 'f_s > 2f', words: 'częstość próbkowania > 2 × częstotliwość' },
  },
  {
    id: 'zapis zagregowany',
    pl: 'zapis zagregowany',
    en: 'aggregated logging',
    definition: 'Zamiast pojedynczej próbki zapisujemy podsumowanie całego okna czasu: średnią, maksimum, liczbę.',
    lessons: ['5.13'],
  },
];

export default entries;

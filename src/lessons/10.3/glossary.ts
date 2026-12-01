// Hasła słownika z lekcji 10.3 (scalane w src/content/glossary.ts).
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'opóźnienie wygładzenia',
    pl: 'opóźnienie wygładzenia',
    en: 'smoothing lag',
    definition: 'O ile średnio linia wygładzona spóźnia się za danymi, czyli średni wiek pomiarów, z których się składa (dla średniej kroczącej (okno − 1) / 2 kroków).',
    lessons: ['10.3'],
    symbol: { tex: '\\bar L', words: '„L z kreską”' },
  },
  {
    id: 'odpowiedź na skok',
    pl: 'odpowiedź na skok',
    en: 'step response',
    definition: 'Jak linia wygładzona dochodzi do nowego poziomu po nagłej zmianie: jaką część zmiany pokazuje po 1, 2, 3… krokach.',
    lessons: ['10.3'],
  },
];

export default entries;

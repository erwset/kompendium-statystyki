/**
 * Hasła słownika z lekcji 4.11 (scalane w src/content/glossary.ts). Terminy z lekcji 4.1–4.9 (stan generatora,
 * LCG, niskie bity, XOR, mieszanie wyjścia…) są w ich słownikach.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'pcg',
    pl: 'PCG',
    en: 'permuted congruential generator',
    definition: 'Generator, w którym generator liniowy kongruencyjny prowadzi stan, a liczba na wyjściu powstaje z wymieszanego kawałka stanu.',
    lessons: ['4.11'],
  },
  {
    id: 'obrót zależny od stanu',
    pl: 'obrót zależny od stanu',
    en: 'random rotation',
    definition: 'Obrót lampek wyniku o liczbę pozycji odczytaną z najwyższych lampek stanu, więc zmieniającą się od wyniku do wyniku.',
    lessons: ['4.11'],
  },
  {
    id: 'strumień generatora',
    pl: 'strumień generatora',
    en: 'generator stream',
    definition: 'Osobny ciąg liczb tego samego generatora, wybrany dodatkowym parametrem obok ziarna (w PCG: przyrostem).',
    lessons: ['4.11'],
  },
  {
    id: 'splitmix',
    pl: 'SplitMix',
    en: 'SplitMix64',
    definition: 'Generator, którego stan to zwykły licznik, a cała losowość pochodzi z mocnego mieszania wyjścia; służy też do siania innych generatorów.',
    lessons: ['4.11'],
  },
];

export default entries;

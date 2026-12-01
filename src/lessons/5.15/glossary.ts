/** Hasła słownika z lekcji 5.15 (scalane w src/content/glossary.ts). „czas klatki” i „fps” są używane, nie wprowadzane — brakowało ich w słowniku. */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'zapis co klatkę',
    pl: 'zapis co klatkę',
    en: 'per-frame logging',
    definition: 'Wiersz telemetrii powstaje przy każdej klatce, więc szybkie miejsca i maszyny dają więcej wierszy na sekundę.',
    lessons: ['5.15'],
  },
  {
    id: 'średnia ważona czasem',
    pl: 'średnia ważona czasem',
    en: 'time-weighted average',
    definition: 'Średnia, w której każdy wiersz liczy się proporcjonalnie do tego, jak długo trwał stan, który opisuje.',
    lessons: ['5.15'],
    symbol: { tex: '\\bar{x}_{czas} = \\sum x_i \\Delta t_i / \\sum \\Delta t_i', words: 'suma (wartość × czas trwania) / suma czasów trwania' },
  },
  {
    id: 'czas klatki',
    pl: 'czas klatki',
    en: 'frame time',
    definition: 'Ile milisekund trwa narysowanie jednej klatki obrazu; im dłużej, tym mniej klatek na sekundę.',
    lessons: ['5.15'],
  },
  {
    id: 'fps',
    pl: 'liczba klatek na sekundę (FPS)',
    en: 'frames per second',
    definition: 'Ile klatek obrazu powstaje w ciągu sekundy, czyli 1 000 / czas klatki w milisekundach.',
    lessons: ['5.15'],
  },
];

export default entries;

/** Hasła słownika wprowadzane przez lekcję 5.16. */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'próbkowanie okresowe',
    pl: 'próbkowanie okresowe',
    en: 'periodic sampling',
    definition: 'Zapis wartości co stały odstęp czasu, niezależnie od tego, co się dzieje.',
    lessons: ['5.16'],
  },
  {
    id: 'zapis przy zmianie',
    pl: 'zapis przy zmianie',
    en: 'event-driven logging',
    definition: 'Wiersz powstaje tylko wtedy, gdy wartość zmieni się co najmniej o próg zapisu od ostatnio zapisanej.',
    lessons: ['5.16'],
  },
  {
    id: 'próg zapisu',
    pl: 'próg zapisu',
    en: 'deadband',
    definition: 'Najmniejsza zmiana, która uruchamia zapis, na przykład 0,5 m ruchu.',
    lessons: ['5.16'],
  },
  {
    id: 'bicie serca',
    pl: 'bicie serca',
    en: 'heartbeat',
    definition: 'Wiersz zapisywany co pewien czas nawet bez zmian, żeby odróżnić „bez zmian” od „brak danych”.',
    lessons: ['5.16'],
  },
  {
    id: 'drżenie zegara',
    pl: 'drżenie zegara',
    en: 'clock jitter',
    definition: 'Drobne, losowe przesunięcia chwil zapisu względem planu.',
    lessons: ['5.16'],
  },
  {
    id: 'zapis zdarzeń',
    pl: 'zapis zdarzeń',
    en: 'event logging',
    definition: 'Każde zdarzenie dostaje własny wiersz z czasem i miejscem, bez próbkowania stanu między zdarzeniami.',
    lessons: ['5.16'],
  },
];

export default entries;

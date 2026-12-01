import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'związek przyczynowy', pl: 'związek przyczynowy', en: 'causal relationship',
    definition: 'Zmiana jednej cechy, przy wszystkim innym bez zmian, zmienia drugą cechę.',
    lessons: ['11.1'], symbol: { tex: 'X \\to Y', words: 'strzałka od przyczyny do skutku' },
  },
  {
    id: 'odwrócona przyczyna', pl: 'odwrócona przyczyna', en: 'reverse causation',
    definition: 'To, co wygląda na skutek, jest w rzeczywistości przyczyną, na przykład utknięcie w zadaniu wywołuje otwarcie mapy, a nie odwrotnie.',
    lessons: ['11.1'],
  },
  {
    id: 'wspólna przyczyna', pl: 'wspólna przyczyna', en: 'common cause',
    definition: 'Trzecia cecha, która wpływa na obie badane cechy i sama tworzy zależność między nimi.',
    lessons: ['11.1'],
  },
];
export default entries;

/** Hasła słownika lekcji 12.3. „Mapa ostrożna” to nazwa robocza w tekstach, nie hasło. */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'mapa niepewności',
    pl: 'mapa niepewności',
    en: 'uncertainty map',
    definition: 'Druga mapa obok mapy wartości, która dla każdej komórki podaje błąd albo przedział z bootstrapu po sesjach.',
    lessons: ['12.3'],
  },
  {
    id: 'powtarzalność gorącego punktu',
    pl: 'powtarzalność gorącego punktu',
    en: 'hotspot reproducibility',
    definition: 'Odsetek map bootstrapowych, w których komórka nadal jest gorąca, czyli miara stabilności przy losowaniu innych zestawów sesji z naszych danych, a nie szansa powtórzenia na nowych danych (dla komórki wybranej jako najjaśniejsza ją zawyża).',
    lessons: ['12.3'],
  },
];

export default entries;

/** Hasła słownika lekcji 5.6. „Jednostkę losowania” wprowadza 5.5 — tu ta sama definicja co do znaku, z 5.6 na liście lekcji. */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'poziom losowania',
    pl: 'poziom losowania',
    en: 'sampling level',
    definition: 'Piętro danych, na którym zapada decyzja o próbie — zdarzenia, sesje albo użytkownicy; metryka liczona „na sesję” czy „na użytkownika” przeżywa tylko losowanie na swoim poziomie albo wyższym.',
    lessons: ['5.6'],
  },
  {
    id: 'jednostka losowania',
    pl: 'jednostka losowania',
    en: 'sampling unit',
    definition: 'To, co losujemy w całości — na przykład sesja, użytkownik albo zdarzenie.',
    lessons: ['5.6'],
  },
];

export default entries;

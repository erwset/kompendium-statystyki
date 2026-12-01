/** Hasła słownika wprowadzane przez lekcję 5.20 (scalane w src/content/glossary.ts). */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'dokładność oszacowania',
    pl: 'dokładność oszacowania',
    en: 'margin of error',
    definition: 'O ile oszacowanie z próby może się pomylić w jedną stronę w 19 próbach z 20; w tym kompendium to dwa błędy standardowe, np. odsetek awarii 15% ± 1,2 punktu procentowego.',
    lessons: ['5.20'],
    symbol: { tex: 'E = 2 \\cdot SE', words: 'dokładność = 2 × błąd standardowy' },
  },
];

export default entries;

import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test dokładny fishera',
    pl: 'test dokładny Fishera',
    en: "Fisher's exact test",
    definition: 'Test dla tabeli 2 × 2, który przy ustalonych sumach wierszy i kolumn wylicza szansę każdej możliwej tabeli z liczby podziałów jednostek na grupy i sumuje szanse tabel nie bardziej prawdopodobnych niż zaobserwowana; to test permutacyjny policzony dokładnie, ostrożny, gdy sumy nie są naprawdę ustalone.',
    lessons: ['8.B12'],
  },
];

export default entries;

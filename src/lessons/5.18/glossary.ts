/** Hasła słownika wprowadzane przez lekcję 5.18. */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'gorący punkt',
    pl: 'gorący punkt',
    en: 'hotspot',
    definition: 'Miejsce, w którym zdarzeń jest wyraźnie więcej, niż dałby sam przypadek.',
    lessons: ['5.18'],
  },
  {
    id: 'problem zmiennej jednostki',
    pl: 'problem zmiennej jednostki',
    en: 'modifiable areal unit problem, MAUP',
    definition: 'Obraz mapy zależy od wybranego rozmiaru i położenia komórek, choć dane są te same.',
    lessons: ['5.18'],
  },
  {
    id: 'efekt brzegu',
    pl: 'efekt brzegu',
    en: 'edge effect',
    definition: 'Komórki przy granicy obszaru są częściowo puste z definicji, więc bez poprawki zaniżają gęstość.',
    lessons: ['5.18'],
  },
];

export default entries;

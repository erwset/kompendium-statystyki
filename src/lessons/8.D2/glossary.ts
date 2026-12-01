import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'analiza wariancji Welcha',
    pl: 'analiza wariancji Welcha',
    en: "Welch's ANOVA",
    definition: 'Wersja analizy wariancji bez założenia równych rozrzutów: każda średnia grupy ma wagę „liczebność / wariancja”, a stopnie swobody liczy się z wariancji i liczebności grup.',
    lessons: ['8.D2'],
  },
];

export default entries;

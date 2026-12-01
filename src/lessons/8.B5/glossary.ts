import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test Manna–Whitneya',
    pl: 'test Manna–Whitneya',
    en: 'Mann–Whitney U test',
    definition: 'Test dla dwóch niezależnych grup sprawdzający, czy wartości z jednej grupy są zwykle mniejsze niż z drugiej: liczy wygrane w parach „jedna wartość z każdej grupy” i porównuje je z wynikami przy losowo przetasowanych etykietach; nie jest testem median.',
    lessons: ['8.B5'],
  },
  {
    id: 'statystyka U',
    pl: 'statystyka U',
    en: 'U statistic',
    definition: 'Liczba par „jedna wartość z każdej grupy”, w których wygrywa wybrana grupa, przy czym remis liczy się za pół pary.',
    lessons: ['8.B5'],
  },
];

export default entries;

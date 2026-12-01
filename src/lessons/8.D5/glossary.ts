import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'czynnik',
    pl: 'czynnik',
    en: 'factor',
    definition: 'Cecha kategoryczna dzieląca dane na grupy w analizie wariancji, na przykład build, klasa sprzętu albo strefa.',
    lessons: ['8.D5'],
  },
  {
    id: 'analiza wariancji dwuczynnikowa',
    pl: 'analiza wariancji dwuczynnikowa',
    en: 'two-way ANOVA',
    definition: 'Analiza wariancji dla dwóch czynników naraz, która rozcina rozrzut na efekt każdego czynnika, ich interakcję i szum wewnątrz komórek.',
    lessons: ['8.D5'],
  },
  {
    id: 'efekt główny',
    pl: 'efekt główny',
    en: 'main effect',
    definition: 'Różnica średnich jednego czynnika uśredniona po poziomach drugiego czynnika.',
    lessons: ['8.D5'],
  },
  {
    id: 'interakcja czynników',
    pl: 'interakcja czynników',
    en: 'interaction effect',
    definition: 'Sytuacja, w której efekt jednego czynnika zależy od poziomu drugiego; na wykresie średnich linie nie są równoległe.',
    lessons: ['8.D5'],
  },
];

export default entries;

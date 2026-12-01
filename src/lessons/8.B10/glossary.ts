import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test dwóch odsetków',
    pl: 'test dwóch odsetków',
    en: 'two-proportion z-test',
    definition: 'Test, czy odsetek zdarzeń (na przykład sesji z awarią) jest taki sam w dwóch niezależnych grupach: różnicę odsetków dzieli przez błąd standardowy liczony ze wspólnego odsetka i porównuje z dzwonem.',
    lessons: ['8.B10'],
  },
  {
    id: 'wspólny odsetek',
    pl: 'wspólny odsetek',
    en: 'pooled proportion',
    definition: 'Odsetek policzony z obu grup razem (wszystkie zdarzenia przez wszystkie sesje); najlepszy szacunek wspólnej szansy w świecie bez efektu.',
    lessons: ['8.B10'],
  },
];

export default entries;

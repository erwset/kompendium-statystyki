import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test dla percentyli',
    pl: 'test dla percentyli',
    en: 'quantile difference test',
    definition: 'Porównanie dwóch grup przez różnicę wybranego percentyla (np. p95), z przedziałem z bootstrapu dwóch prób i wartością p z tasowania etykiet.',
    lessons: ['8.B9'],
  },
  {
    id: 'regresja kwantylowa',
    pl: 'regresja kwantylowa',
    en: 'quantile regression',
    definition: 'Model, który zamiast średniej opisuje wybrany percentyl i pozwala porównać percentyle grup przy tym samym składzie innych cech.',
    lessons: ['8.B9'],
  },
];

export default entries;

import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'różnica w różnicach', pl: 'różnica w różnicach', en: 'difference-in-differences',
    definition: 'Efekt policzony jako zmiana w grupie ze zmianą minus zmiana w grupie bez zmiany w tych samych dniach.',
    lessons: ['11.8'], symbol: { tex: '\\hat\\tau = (\\bar y_{T,po} - \\bar y_{T,przed}) - (\\bar y_{C,po} - \\bar y_{C,przed})', words: 'zmiana grupy ze zmianą minus zmiana grupy bez zmiany' },
  },
  {
    id: 'założenie równoległych trendów', pl: 'założenie równoległych trendów', en: 'parallel trends assumption',
    definition: 'Przyjęcie, że bez zmiany luka między grupami zostałaby po wdrożeniu taka sama jak przed; dane z okresu przed mogą mu tylko nie przeczyć, nie mogą go udowodnić.',
    lessons: ['11.8'],
  },
];
export default entries;

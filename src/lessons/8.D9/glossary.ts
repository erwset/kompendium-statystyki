import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test trendu cochrana–armitage’a',
    pl: 'test trendu Cochrana–Armitage’a',
    en: 'Cochran–Armitage test for trend',
    definition: 'Test, czy odsetek zdarzeń rośnie albo maleje wraz z uporządkowanym poziomem: sumuje nadwyżki zdarzeń ważone punktacją poziomów i dzieli sumę przez szum.',
    lessons: ['8.D9'],
    symbol: { tex: 'z = T / \\sqrt{\\mathrm{Var}(T)}', words: 'z = suma (punktacja × nadwyżka zdarzeń) / pierwiastek z wariancji tej sumy' },
  },
  {
    id: 'punktacja poziomów',
    pl: 'punktacja poziomów',
    en: 'scores',
    definition: 'Liczby przypisane uporządkowanym kategoriom, które mówią, jak daleko od siebie leżą.',
    lessons: ['8.D9'],
  },
];

export default entries;

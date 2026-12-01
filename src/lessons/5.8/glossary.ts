/** Hasła słownika wprowadzane przez lekcję 5.8. */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'próbkowanie grupowe',
    pl: 'próbkowanie grupowe',
    en: 'cluster sampling',
    definition: 'Losowanie całych grup (na przykład sesji) zamiast pojedynczych elementów.',
    lessons: ['5.8'],
  },
  {
    id: 'próbkowanie wielostopniowe',
    pl: 'próbkowanie wielostopniowe',
    en: 'multistage sampling',
    definition: 'Losowanie najpierw grup, a dopiero z nich elementów (najpierw sesje, potem próbki pozycji z każdej sesji).',
    lessons: ['5.8'],
  },
  {
    id: 'korelacja wewnątrzgrupowa',
    pl: 'korelacja wewnątrzgrupowa',
    en: 'intraclass correlation',
    definition: 'Jaka część zmienności przypada na różnice między grupami — im wyższa, tym bardziej elementy jednej grupy mówią to samo.',
    lessons: ['5.8'],
    symbol: { tex: '\\rho', words: '„rho”' },
  },
  {
    id: 'efekt schematu',
    pl: 'efekt schematu',
    en: 'design effect',
    definition: 'Ile razy wariancja szacunku przy danym schemacie jest większa (albo mniejsza) niż przy prostej próbie losowej tej samej liczebności; przy losowaniu grup zwykle większa.',
    lessons: ['5.8'],
    symbol: { tex: '\\mathrm{deff}', words: '„deff”' },
  },
  {
    id: 'efektywna liczebność',
    pl: 'efektywna liczebność',
    en: 'effective sample size',
    definition: 'Liczba niezależnych obserwacji, która dałaby taki sam błąd jak nasza próba.',
    lessons: ['5.8'],
    symbol: { tex: 'n_{\\mathrm{eff}}', words: '„n efektywne”' },
  },
];

export default entries;

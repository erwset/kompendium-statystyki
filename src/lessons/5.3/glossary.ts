/**
 * Hasła słownika wprowadzane przez lekcję 5.3 (scalane w src/content/glossary.ts).
 * „Losowanie ze zwracaniem” i „bez zwracania” mają już hasła z lekcji 3.4 — tu ich definicje co do znaku
 * (scalenie dopisuje tylko 5.3 do listy lekcji). Populacja (5.1) i błąd losowy (5.2) należą do swoich lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'prosta próba losowa',
    pl: 'prosta próba losowa',
    en: 'simple random sample',
    definition: 'Próba, w której każdy zestaw jednostek o danej liczebności ma tę samą szansę zostać wylosowany — na przykład początek przetasowanej listy sesji.',
    lessons: ['5.3'],
  },
  {
    id: 'losowanie ze zwracaniem',
    pl: 'losowanie ze zwracaniem',
    en: 'sampling with replacement',
    definition: 'Losowanie, w którym wylosowany element wraca do puli i może trafić do próby drugi raz.',
    lessons: ['5.3'],
  },
  {
    id: 'losowanie bez zwracania',
    pl: 'losowanie bez zwracania',
    en: 'sampling without replacement',
    definition: 'Losowanie, w którym każdy element puli może trafić do próby najwyżej raz — wylosowany nie wraca do puli.',
    lessons: ['5.3'],
  },
  {
    id: 'frakcja próbkowania',
    pl: 'frakcja próbkowania',
    en: 'sampling fraction',
    definition: 'Jaka część populacji trafia do próby: liczebność próby podzielona przez liczebność populacji, np. 100 z 400 to 0,25.',
    lessons: ['5.3'],
    symbol: { tex: 'f = n / N', words: 'frakcja = liczebność próby / liczebność populacji' },
  },
  {
    id: 'poprawka na skończoną populację',
    pl: 'poprawka na skończoną populację',
    en: 'finite population correction',
    definition: 'Mnożnik pierwiastek z (1 − frakcja próbkowania), który zmniejsza błąd standardowy, gdy próba to spora część populacji; przy próbie z całej populacji błąd spada do zera.',
    lessons: ['5.3'],
    symbol: { tex: '\\sqrt{1 - n / N}', words: 'pierwiastek z (1 − liczebność próby / liczebność populacji)' },
  },
];

export default entries;

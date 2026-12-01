/**
 * Hasła słownika z lekcji 2.7 (scalane w src/content/glossary.ts). Klucz `id` to tekst w znakowaniu [[termin]].
 * „Prawdopodobieństwo warunkowe" jest już w liście bazowej razem z lekcją 2.7 — tu go nie powtarzamy.
 */
import { fmtInt } from '../../engine/format';
import type { GlossaryEntry } from '../../engine/types';
import { RATE, SESSIONS, blocksTheory } from './model';

/** Przykład z lekcji: alarmy na klockach. */
const NF = blocksTheory(SESSIONS, RATE);

const entries: GlossaryEntry[] = [
  {
    id: 'częstości naturalne',
    pl: 'częstości naturalne',
    en: 'natural frequencies',
    definition: `Liczenie szans na liczbach całych przypadków zamiast na ułamkach, na przykład „${fmtInt(NF.truePositives)} z ${fmtInt(NF.alarms)} alarmów” zamiast małych ułamków.`,
    lessons: ['2.7'],
  },
  {
    id: 'częstość bazowa',
    pl: 'częstość bazowa',
    en: 'base rate',
    definition: 'Jaka część wszystkich przypadków ma daną cechę, zanim spojrzymy na jakikolwiek test lub alarm — na przykład jaka część sesji ma problem z wydajnością.',
    lessons: ['2.7'],
  },
  {
    id: 'czułość',
    pl: 'czułość',
    en: 'sensitivity',
    definition: 'Jaka część przypadków z prawdziwym problemem dostaje alarm; to szansa alarmu pod warunkiem problemu.',
    lessons: ['2.7'],
    symbol: { tex: 'P(\\text{alarm} \\mid \\text{problem})', words: 'szansa alarmu pod warunkiem problemu' },
  },
  {
    id: 'odsetek fałszywych alarmów',
    pl: 'odsetek fałszywych alarmów',
    en: 'false positive rate',
    definition: 'Jaka część przypadków bez problemu mimo to dostaje alarm; to szansa alarmu pod warunkiem braku problemu.',
    lessons: ['2.7'],
    symbol: { tex: 'P(\\text{alarm} \\mid \\text{brak problemu})', words: 'szansa alarmu pod warunkiem braku problemu' },
  },
  {
    id: 'prawdziwy alarm',
    pl: 'prawdziwy alarm',
    en: 'true positive',
    definition: 'Alarm przy przypadku, który naprawdę ma problem.',
    lessons: ['2.7'],
  },
  {
    id: 'fałszywy alarm',
    pl: 'fałszywy alarm',
    en: 'false positive',
    definition: 'Alarm przy przypadku, który problemu nie ma.',
    lessons: ['2.7'],
  },
  {
    id: 'wartość predykcyjna dodatnia',
    pl: 'wartość predykcyjna dodatnia',
    en: 'positive predictive value',
    definition: 'Jaka część alarmów to prawdziwe alarmy, czyli szansa problemu pod warunkiem alarmu; zależy od częstości bazowej, a nie tylko od jakości detektora.',
    lessons: ['2.7'],
    symbol: { tex: 'P(\\text{problem} \\mid \\text{alarm})', words: 'szansa problemu pod warunkiem alarmu' },
  },
  {
    id: 'wzór Bayesa',
    pl: 'wzór Bayesa',
    en: "Bayes' theorem",
    definition: 'Przepis na odwrócenie warunku: z szansy alarmu pod warunkiem problemu i częstości problemu liczy szansę problemu pod warunkiem alarmu.',
    lessons: ['2.7'],
    symbol: { tex: 'P(A \\mid B) = \\frac{P(B \\mid A)\\,P(A)}{P(B)}', words: 'szansa A pod warunkiem B = szansa B pod warunkiem A × szansa A / szansa B' },
  },
  {
    id: 'aktualizacja przekonania',
    pl: 'aktualizacja przekonania',
    en: 'belief update',
    definition: 'Przeliczenie szansy po nowej informacji: wynik poprzedniego rachunku staje się punktem wyjścia (częstością bazową) następnego.',
    lessons: ['2.7'],
  },
];

export default entries;

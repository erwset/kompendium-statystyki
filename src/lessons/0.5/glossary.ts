/**
 * Hasła słownika wprowadzane przez lekcję 0.5 (scalane w src/content/glossary.ts).
 * „Skala logarytmiczna” jest w liście bazowej (z lekcją 2.1) — tu tylko dopisujemy lekcję 0.5.
 */
import { fmtNum } from '../../engine/format';
import type { GlossaryEntry } from '../../engine/types';
import { SPAN, geoMid } from './model';

const L = ['0.5'];

const entries: GlossaryEntry[] = [
  {
    id: 'skala liniowa',
    pl: 'skala liniowa',
    en: 'linear scale',
    definition: 'Oś, na której równe odstępy oznaczają równe różnice: od 10 do 20 jest tak samo daleko jak od 100 do 110.',
    lessons: L,
  },
  {
    id: 'skala logarytmiczna',
    pl: 'skala logarytmiczna',
    en: 'logarithmic scale',
    definition: 'Oś, na której równe odstępy oznaczają równe krotności (1, 10, 100, 1 000), a nie równe różnice; mieści na jednym wykresie wartości małe i bardzo duże.',
    lessons: L,
  },
  {
    id: 'logarytm dziesiętny',
    pl: 'logarytm dziesiętny',
    en: 'base-10 logarithm',
    definition: 'Ile razy trzeba pomnożyć 1 przez 10, żeby dostać daną liczbę; log₁₀ 100 = 2, a dla liczb pomiędzy wychodzi ułamek.',
    lessons: L,
    symbol: { tex: '\\log_{10} x', words: 'logarytm dziesiętny z x' },
  },
  {
    id: 'rząd wielkości',
    pl: 'rząd wielkości',
    en: 'order of magnitude',
    definition: 'Wielkość liczby liczona w krokach „razy 10”: 30 i 70 to ten sam rząd wielkości, 30 i 3 000 różnią się o dwa.',
    lessons: L,
  },
  {
    id: 'długi ogon',
    pl: 'długi ogon',
    en: 'long tail',
    definition: 'Nieliczne, bardzo duże wartości ciągnące się daleko od reszty, np. kilka sesji trwających godzinami wśród sesji kilkuminutowych.',
    lessons: L,
  },
  {
    id: 'średnia geometryczna',
    pl: 'średnia geometryczna',
    en: 'geometric mean',
    definition: `Średnia liczona „w krotnościach”; dla dwóch liczb to pierwiastek z ich iloczynu, czyli środek między nimi na osi logarytmicznej (np. ${fmtNum(SPAN.lo)} i ${fmtNum(SPAN.hi)} → ${fmtNum(geoMid(SPAN.lo, SPAN.hi), 1)}).`,
    lessons: L,
    symbol: { tex: '\\sqrt{a\\,b}', words: 'pierwiastek z iloczynu a i b' },
  },
];

export default entries;

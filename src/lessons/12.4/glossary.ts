/**
 * Hasła słownika lekcji 12.4. „Próg obecności” (12.2) — ta sama definicja co do znaku, tylko dopisanie lekcji 12.4.
 * Hasła z 8.H6 (mapa udziałów, poprawka maksimum, poprawka skupiskowa, masa skupiska, przesunięty ruch) jeszcze nie istnieją —
 * tekst lekcji odsyła do 8.H6 bez odnośników.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'mapa różnic',
    pl: 'mapa różnic',
    en: 'difference map',
    definition: 'Mapa, w której każda komórka ma udział czasu „po” minus udział „przed” w punktach procentowych; cała mapa sumuje się do zera.',
    lessons: ['12.4'],
    symbol: { tex: 'd_v = \\bar{u}_v^{po} - \\bar{u}_v^{przed}', words: 'różnica w wokselu v: średni udział po minus średni udział przed' },
  },
  {
    id: 'iloraz map',
    pl: 'iloraz map',
    en: 'ratio map',
    definition: 'Mapa, w której każda komórka ma udział czasu „po” podzielony przez udział „przed”; pokazuje zmianę względną, ale wybucha tam, gdzie „przed” było prawie zerem.',
    lessons: ['12.4'],
  },
  {
    id: 'próg obecności',
    pl: 'próg obecności',
    en: 'minimum exposure',
    definition: 'Najmniejszy czas obecności w komórce, od którego pokazujemy liczony z niego wskaźnik (tempo, iloraz), bo przy krótszym wynik jest szumem.',
    lessons: ['12.4'],
  },
];

export default entries;

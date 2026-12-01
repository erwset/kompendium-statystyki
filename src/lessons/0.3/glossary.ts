/** Hasła słownika wprowadzane przez lekcję 0.3. „Próbka” — definicja zgodna z hasłem lekcji 7.1. */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'jednostka analizy',
    pl: 'jednostka analizy',
    en: 'unit of analysis',
    definition: 'To, czego dotyczy pytanie i co liczymy jako jedną obserwację — gracz, sesja, wejście do Tunelu, dzień; n to liczba takich jednostek, a nie wierszy tabeli.',
    lessons: ['0.3'],
  },
  {
    id: 'próbka',
    pl: 'próbka',
    en: 'sample point, record',
    definition: 'Jeden zapisany pomiar z jednej chwili, na przykład pozycja awatara zapisywana co kilka sekund albo czas jednej klatki; wiele próbek z jednej sesji to nadal jedna sesja, a nie wiele niezależnych obserwacji (nie mylić z próbą).',
    lessons: ['0.3', '7.1'],
  },
  {
    id: 'poziom szczegółowości tabeli',
    pl: 'poziom szczegółowości tabeli',
    en: 'grain',
    definition: 'Co oznacza jeden wiersz danej tabeli: jedna próbka, jedno zdarzenie z logu, jedna sesja, jeden gracz albo jeden dzień.',
    lessons: ['0.3'],
  },
  {
    id: 'agregacja',
    pl: 'agregacja',
    en: 'aggregation',
    definition: 'Zwinięcie wielu wierszy w jeden wiersz na jednostkę według reguły dla każdej kolumny (zlicz, zsumuj, „czy któryś”); w SQL — GROUP BY.',
    lessons: ['0.3'],
  },
];

export default entries;

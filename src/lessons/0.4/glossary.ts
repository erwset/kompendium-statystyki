/**
 * Hasła słownika wprowadzane przez lekcję 0.4. „Histogram" i „rozkład" są też w 7.1 (ta sama treść);
 * pliki części 0 sortują się wcześniej, więc te definicje wygrywają.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'histogram',
    pl: 'histogram',
    en: 'histogram',
    definition: 'Wykres, w którym oś wartości jest pocięta na przedziały, a wysokość słupka mówi, ile wartości wpadło do przedziału.',
    lessons: ['0.4', '7.1'],
  },
  {
    id: 'koszyk',
    pl: 'koszyk',
    en: 'bin',
    definition: 'Jeden przedział histogramu: obejmuje swoją lewą krawędź, a prawej już nie.',
    lessons: ['0.4'],
  },
  {
    id: 'szerokość koszyka',
    pl: 'szerokość koszyka',
    en: 'bin width',
    definition: 'Długość jednego koszyka na osi; za mała daje szum, za duża zaciera kształt.',
    lessons: ['0.4'],
  },
  {
    id: 'rozkład',
    pl: 'rozkład',
    en: 'distribution',
    definition: 'Jakie wartości występują w danych i jak często: gdzie na osi jest ich dużo, a gdzie mało (rozkład prawdopodobieństwa to osobne hasło).',
    lessons: ['0.4', '7.1'],
  },
  {
    id: 'garb',
    pl: 'garb',
    en: 'peak, hump',
    definition: 'Miejsce, gdzie słupki histogramu wyraźnie wystają ponad sąsiadów; rozkład z dwoma garbami to rozkład dwugarbny (bimodal).',
    lessons: ['0.4'],
  },
  {
    id: 'szum',
    pl: 'szum',
    en: 'noise',
    definition: 'Przypadkowe skoki w danych, które przy innych danych wypadłyby gdzie indziej.',
    lessons: ['0.4'],
  },
];

export default entries;

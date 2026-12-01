import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  { id: 'podglądanie wyników', pl: 'podglądanie wyników', en: 'peeking, optional stopping', definition: 'Liczenie testu w trakcie zbierania danych i zatrzymanie, gdy wynik „wyjdzie”, co podnosi odsetek fałszywych alarmów ponad poziom istotności.', lessons: ['7.10'] },
  { id: 'test sekwencyjny', pl: 'test sekwencyjny', en: 'sequential test', definition: 'Test zaplanowany do wielokrotnego sprawdzania, z surowszym progiem przy każdym spojrzeniu, dobranym z góry tak, żeby łączna szansa fałszywego alarmu została na zadanym poziomie.', lessons: ['7.10'] },
];
export default entries;

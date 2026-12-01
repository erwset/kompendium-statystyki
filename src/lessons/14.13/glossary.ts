/**
 * Hasła słownika z lekcji 14.13 (scalane w src/content/glossary.ts).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.13'];

const entries: GlossaryEntry[] = [
  { id: 'kalibracja', pl: 'kalibracja', en: 'calibration', definition: 'Zgodność szans z modelu z tym, co się dzieje: wśród graczy z szansą 70% odchodzi około 70%.', lessons: L },
  { id: 'wykres kalibracji', pl: 'wykres kalibracji', en: 'calibration plot, reliability diagram', definition: 'Wykres zaobserwowanych odsetków w koszykach względem przewidywanych szans; idealny leży na przekątnej.', lessons: L },
  { id: 'model zbyt pewny', pl: 'model zbyt pewny', en: 'overconfident model', definition: 'Model, który daje szanse bardziej skrajne niż prawdziwe, na przykład 90% tam, gdzie jest 75%.', lessons: L },
  { id: 'model zbyt ostrożny', pl: 'model zbyt ostrożny', en: 'underconfident model', definition: 'Model, który daje szanse bardziej środkowe niż prawdziwe, na przykład 75% tam, gdzie jest 90%.', lessons: L },
  {
    id: 'średni błąd kalibracji', pl: 'średni błąd kalibracji', en: 'expected calibration error', definition: 'Średnia różnica między przewidywaną szansą a zaobserwowanym odsetkiem w koszykach, ważona liczbą graczy w koszyku.', lessons: L,
    symbol: { tex: '\\sum_b \\frac{n_b}{n}|\\bar p_b - \\bar y_b|', words: 'suma po koszykach (udział graczy w koszyku × |przewidywane − zaobserwowane|)' },
  },
  {
    id: 'wynik briera', pl: 'wynik Briera', en: 'Brier score', definition: 'Średni kwadrat różnicy między szansą a tym, co się stało (1 albo 0); im mniej, tym lepiej.', lessons: L,
    symbol: { tex: '\\frac{1}{n}\\sum_i (p_i - y_i)^2', words: 'średnia z (szansa − wynik)²' },
  },
  { id: 'skalowanie platta', pl: 'skalowanie Platta', en: 'Platt scaling', definition: 'Poprawianie szans modelu krzywą S dopasowaną do logarytmu kursu szansy na odłożonych danych.', lessons: L },
];

export default entries;

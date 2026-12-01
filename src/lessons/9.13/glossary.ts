/** Hasła słownika z lekcji 9.13 (scalane w src/content/glossary.ts). */
import type { GlossaryEntry } from '../../engine/types';

const L = ['9.13'];

const entries: GlossaryEntry[] = [
  {
    id: 'przeuczenie', pl: 'przeuczenie', en: 'overfitting', lessons: L,
    definition: 'Model dopasował się do przypadkowego szumu danych uczących, więc na nowych danych przewiduje gorzej niż prostszy model.',
  },
  {
    id: 'dane uczące', pl: 'dane uczące', en: 'training data', lessons: L,
    definition: 'Dane, na których dopasowujemy model.',
  },
  {
    id: 'dane testowe', pl: 'dane testowe', en: 'test data', lessons: L,
    definition: 'Dane odłożone, których model nie widział ani przy dopasowaniu, ani przy wyborze; służą do uczciwej oceny.',
  },
  {
    id: 'walidacja krzyżowa', pl: 'walidacja krzyżowa', en: 'cross-validation', lessons: L,
    definition: 'Podział danych na części, z których każda po kolei udaje nowe dane dla modelu dopasowanego na pozostałych.',
  },
];

export default entries;

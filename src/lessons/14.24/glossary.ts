/**
 * Hasła słownika z lekcji 14.24 (scalane w src/content/glossary.ts).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.24'];

const entries: GlossaryEntry[] = [
  { id: 'wykorzystanie serwera', pl: 'wykorzystanie serwera', en: 'utilization', definition: 'Jaką część czasu serwery są zajęte: napływ razy czas obsługi, podzielone przez liczbę serwerów, a przy 100% kolejka rośnie bez końca.', lessons: L },
  { id: 'kolejka m/m/c', pl: 'kolejka M/M/c', en: 'M/M/c queue', definition: 'Model kolejki z losowym (poissonowskim) napływem, losowym (wykładniczym) czasem obsługi i c serwerami.', lessons: L },
  { id: 'szansa czekania', pl: 'szansa czekania', en: 'probability of waiting', definition: 'Szansa, że przychodzący gracz zastanie wszystkie serwery zajęte i będzie musiał czekać.', lessons: L },
  { id: 'tempo projektowe', pl: 'tempo projektowe', en: 'design arrival rate', definition: 'Tempo napływu, na które dobiera się liczbę serwerów: wysoki percentyl historii szczytów albo górny koniec pasa prognozy.', lessons: L },
];

export default entries;

import type { GlossaryEntry } from '../../engine/types';

const L = ['11.12'];
const entries: GlossaryEntry[] = [
  { id: 'rozkład zmiany średniej', pl: 'rozkład zmiany średniej', en: 'Kitagawa decomposition', definition: 'Podział zmiany średniej na część skład (zmieniły się udziały grup) i część wewnątrz grup (zmieniły się średnie w grupach), które razem dają dokładnie całą zmianę.', lessons: L },
  { id: 'część skład', pl: 'część skład', en: 'composition effect', definition: 'Ta część zmiany średniej, którą dałaby sama zmiana udziałów grup: suma (zmiana udziału × przeciętna średnia grupy z obu okresów).', lessons: L },
  { id: 'część wewnątrz grup', pl: 'część wewnątrz grup', en: 'within-group effect', definition: 'Ta część zmiany średniej, którą dałyby same zmiany średnich w grupach: suma (zmiana średniej grupy × przeciętny udział grupy z obu okresów).', lessons: L },
];
export default entries;

/**
 * Hasła lekcji 5.17. Specyfikacja: nazwy rozmieszczeń ma wprowadzić 4.18; dopóki jej nie ma, właścicielem jest ta lekcja.
 * Definicje według słownika ze specyfikacji 4.18 (żeby przyszła lekcja 4.18 mogła dodać wpis co do znaku).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['5.17'];
const entries: GlossaryEntry[] = [
  { id: 'warstwowo z drganiem', pl: 'warstwowo z drganiem', en: 'jittered (stratified) sampling', definition: 'Po jednym losowym punkcie w każdej kratce regularnej siatki.', lessons: L },
  { id: 'dysk poissona', pl: 'dysk Poissona', en: 'Poisson disk sampling', definition: 'Losowe punkty, z których żadne dwa nie leżą bliżej niż zadany promień.', lessons: L },
  { id: 'ciąg haltona', pl: 'ciąg Haltona', en: 'Halton sequence', definition: 'Ciąg punktów stawianych według stałej reguły tak, żeby kolejne wypełniały puste miejsca, a całość pokrywała przestrzeń równo, bez skupisk i dziur.', lessons: L },   // hasło dzielone z 4.18 (co do znaku); nowe brzmienie odłożone do zmiany w obu plikach
];

export default entries;

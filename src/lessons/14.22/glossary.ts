/**
 * Hasła słownika z lekcji 14.22 (scalane w src/content/glossary.ts).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.22'];

const entries: GlossaryEntry[] = [
  { id: 'mnożnik dnia tygodnia', pl: 'mnożnik dnia tygodnia', en: 'seasonal index', definition: 'Ile razy dany dzień tygodnia ma więcej (albo mniej) ruchu niż przeciętny dzień tego samego tygodnia.', lessons: L },
  { id: 'prognoza hierarchiczna', pl: 'prognoza hierarchiczna', en: 'hierarchical forecasting', definition: 'Prognozy dla części (serwery) i dla całości (Stacja) zrobione tak, żeby się sumowały, z pasami liczonymi osobno dla każdego poziomu.', lessons: L },
];

export default entries;

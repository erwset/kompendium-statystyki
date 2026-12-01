/**
 * Hasła słownika z lekcji 14.10 (scalane w src/content/glossary.ts). Hasła „efekt schematu” i „błąd standardowy
 * grupowy” mają definicje identyczne z wcześniejszymi lekcjami (5.19, 9.11). „Efekt bezpośredni” z 11.5 znaczy co innego
 * (mediacja), więc ta lekcja ma osobne hasło „efekt bezpośredni przy interferencji”.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.10'];

const entries: GlossaryEntry[] = [
  { id: 'interferencja', pl: 'interferencja', en: 'interference', definition: 'Sytuacja, w której zmiana przydzielona jednym jednostkom zmienia wyniki innych, więc grupa „bez zmiany” nie pokazuje świata bez zmiany.', lessons: L },
  { id: 'efekt przelewający się', pl: 'efekt przelewający się', en: 'spillover effect', definition: 'O ile zmienia się wynik gracza przez zmiany u innych, na przykład u rywali, w drużynie albo na rynku.', lessons: L,
    symbol: { tex: '\\tau_S', words: 'efekt przelewający się' } },
  { id: 'losowanie całych grup', pl: 'losowanie całych grup', en: 'cluster randomization', definition: 'Przydział zmiany całym meczom, drużynom albo serwerom zamiast pojedynczym graczom.', lessons: L },
  { id: 'efekt bezpośredni przy interferencji', pl: 'efekt bezpośredni (przy interferencji)', en: 'direct effect (under interference)', definition: 'O ile zmienia się wynik gracza przez jego własną zmianę, gdy zmiany u innych graczy zostają takie same.', lessons: L },
  { id: 'efekt schematu', pl: 'efekt schematu', en: 'design effect', definition: 'Ile razy wariancja szacunku przy danym schemacie jest większa (albo mniejsza) niż przy prostej próbie losowej tej samej liczebności; przy losowaniu grup zwykle większa.', lessons: L },
  { id: 'błąd standardowy grupowy', pl: 'błąd standardowy grupowy', en: 'cluster-robust standard error', definition: 'Błąd standardowy współczynnika liczony z sum reszt całych grup, a nie pojedynczych wierszy, więc nie zaniża niepewności, gdy wiersze jednej grupy są podobne.', lessons: L },
];

export default entries;

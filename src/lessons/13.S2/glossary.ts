/** Lekcja 13.S2 — studium nie wprowadza haseł; dopisuje się do list lekcji haseł, których używa (definicje jak u właścicieli). */
import type { GlossaryEntry } from '../../engine/types';

const L = ['13.S2'];
const entries: GlossaryEntry[] = [
  { id: 'dokładność oszacowania', pl: 'dokładność oszacowania', en: 'margin of error', definition: 'O ile oszacowanie z próby może się pomylić w jedną stronę w 19 próbach z 20; w tym kompendium to dwa błędy standardowe, np. odsetek awarii 15% ± 1,2 punktu procentowego.', lessons: L },
  { id: 'poziom losowania', pl: 'poziom losowania', en: 'sampling level', definition: 'Piętro danych, na którym zapada decyzja o próbie — zdarzenia, sesje albo użytkownicy; metryka liczona „na sesję” czy „na użytkownika” przeżywa tylko losowanie na swoim poziomie albo wyższym.', lessons: L },
  { id: 'efekt schematu', pl: 'efekt schematu', en: 'design effect', definition: 'Ile razy wariancja szacunku przy danym schemacie jest większa (albo mniejsza) niż przy prostej próbie losowej tej samej liczebności; przy losowaniu grup zwykle większa.', lessons: L },
  { id: 'nadpróbkowanie', pl: 'nadpróbkowanie', en: 'oversampling', definition: 'Celowe branie do próby rzadkich przypadków z większą szansą (często wszystkich), z późniejszą korektą wagami.', lessons: L },
  { id: 'szansa wylosowania', pl: 'szansa wylosowania', en: 'inclusion probability', definition: 'Szansa, z jaką dany wiersz trafił do próby; zapisana przy wierszu pozwala odwrócić próbkowanie.', lessons: L },
  { id: 'niezgodność proporcji próby', pl: 'niezgodność proporcji próby', en: 'sample ratio mismatch, SRM', definition: 'Liczebność albo podział próby odbiega od tego, co powinien dać mechanizm losowania, bardziej niż tłumaczy przypadek.', lessons: L },
  { id: 'reprezentatywność', pl: 'reprezentatywność', en: 'representativeness', definition: 'Próba odtwarza całość w cechach, które badamy, a zgodność na cechach znanych dla wszystkich jednostek jest tylko warunkiem koniecznym, nie dowodem.', lessons: L },
];
export default entries;

import type { GlossaryEntry } from '../../engine/types';

const L = ['11.11'];
const entries: GlossaryEntry[] = [
  { id: 'wyrównanie składu', pl: 'wyrównanie składu', en: 'covariate adjustment', definition: 'Porównanie „przed” i „po” (albo dwóch grup) przy tym samym składzie cech sprzed zmiany, na przykład klas sprzętu.', lessons: L },
  { id: 'warstwowanie', pl: 'warstwowanie', en: 'stratification', definition: 'Wyrównanie składu przez porównanie grup w każdej warstwie osobno i złożenie różnic średnią ważoną udziałami warstw.', lessons: L },
  { id: 'przeliczenie na wspólny skład', pl: 'przeliczenie na wspólny skład', en: 'direct standardization', definition: 'Średnia jednej grupy policzona tak, jakby miała udziały warstw drugiej grupy: suma (udział warstwy w drugiej grupie × średnia warstwy w pierwszej).', lessons: L },
  { id: 'dopasowywanie par', pl: 'dopasowywanie par', en: 'matching', definition: 'Każdej jednostce ze zmianą dobiera się najbardziej podobną jednostkę bez zmiany i porównuje się wyniki w parach.', lessons: L },
  { id: 'szansa przynależności', pl: 'szansa przynależności', en: 'propensity score', definition: 'Szansa, że jednostka o danych cechach należy do grupy ze zmianą, na przykład odsetek sesji „po” w jej klasie sprzętu.', lessons: L },
  { id: 'ważenie odwrotnością szansy przynależności', pl: 'ważenie odwrotnością szansy przynależności', en: 'inverse probability weighting', definition: 'Każda jednostka liczy się z wagą 1 / szansa trafienia do swojej grupy, więc obie grupy dostają ten sam skład cech.', lessons: L },
  { id: 'skład odniesienia', pl: 'skład odniesienia', en: 'reference population', definition: 'Skład grup (przed, po albo obie razem), dla którego podajemy wyrównany efekt.', lessons: L },
  { id: 'nakładanie się grup', pl: 'nakładanie się grup', en: 'overlap', definition: 'Każda kombinacja cech występuje w obu porównywanych grupach; bez tego wyrównanie składu jest niemożliwe.', lessons: L },
];
export default entries;

/**
 * Hasła słownika z lekcji 4.18. „warstwowo z drganiem”, „dysk poissona” i „ciąg haltona” mają definicje co do znaku
 * jak w lekcji 5.17 (która tymczasowo je wprowadzała); po scaleniu kolejność spisu zostawia jedną definicję.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['4.18'];
const entries: GlossaryEntry[] = [
  {
    id: 'ciąg o niskiej rozbieżności', pl: 'ciąg o niskiej rozbieżności', en: 'low-discrepancy sequence',
    definition: 'Ciąg punktów rozmieszczanych celowo tak, żeby każdy fragment przestrzeni dostał tyle punktów, ile wynosi jego część objętości.', lessons: L,
  },
  {
    id: 'rozbieżność', pl: 'rozbieżność', en: 'discrepancy',
    definition: 'Miara nierówności rozmieszczenia punktów: największa różnica między odsetkiem punktów w pudełku przy rogu a częścią objętości tego pudełka.', lessons: L,
  },
  { id: 'ciąg haltona', pl: 'ciąg Haltona', en: 'Halton sequence', definition: 'Ciąg punktów stawianych według stałej reguły tak, żeby kolejne wypełniały puste miejsca, a całość pokrywała przestrzeń równo, bez skupisk i dziur.', lessons: L },
  {
    id: 'odwrotność rodnikowa', pl: 'odwrotność rodnikowa', en: 'radical inverse',
    definition: 'Liczba z przedziału od 0 do 1 powstała z numeru zapisanego w danej bazie przez odbicie jego cyfr za przecinek.', lessons: L,
  },
  {
    id: 'ciąg sobola', pl: 'ciąg Sobola', en: 'Sobol sequence',
    definition: 'Ciąg o niskiej rozbieżności budowany XOR-em z tabeli „liczb kierunkowych”, najlepszy dla liczby punktów będącej potęgą dwójki.', lessons: L,
  },
  { id: 'warstwowo z drganiem', pl: 'warstwowo z drganiem', en: 'jittered (stratified) sampling', definition: 'Po jednym losowym punkcie w każdej kratce regularnej siatki.', lessons: L },
  { id: 'dysk poissona', pl: 'dysk Poissona', en: 'Poisson disk sampling', definition: 'Losowe punkty, z których żadne dwa nie leżą bliżej niż zadany promień.', lessons: L },
  {
    id: 'szum niebieski', pl: 'szum niebieski', en: 'blue noise',
    definition: 'Rozmieszczenie bez skupisk i bez regularnego wzoru, jak w dysku Poissona.', lessons: L,
  },
  {
    id: 'przemieszanie', pl: 'przemieszanie', en: 'scrambling',
    definition: 'Losowa zmiana ciągu o niskiej rozbieżności (np. przesunięcie wszystkich punktów z zawinięciem albo pomieszanie cyfr), która zachowuje jego równomierność, a pozwala powtarzać oszacowanie z innym wynikiem.', lessons: L,
  },
];

export default entries;

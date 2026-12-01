/** Lekcja 13.S4 — studium nie wprowadza haseł; dopisuje się do list lekcji haseł, których używa (definicje jak u właścicieli). */
import type { GlossaryEntry } from '../../engine/types';

const L = ['13.S4'];
const entries: GlossaryEntry[] = [
  { id: 'retencja', pl: 'retencja', en: 'retention', definition: 'Odsetek graczy, którzy wrócili w ustalonym czasie od pierwszej sesji, zawsze z definicją: „w ciągu N dni” albo „dokładnie w dniu N”.', lessons: L },
  { id: 'kohorta', pl: 'kohorta', en: 'cohort', definition: 'Gracze, którzy zaczęli w tym samym okresie albo na tym samym buildzie i są obserwowani razem.', lessons: L },
  { id: 'czas do powrotu', pl: 'czas do powrotu', en: 'time to return', definition: 'Liczba dni od pierwszej sesji do następnej; u graczy, którzy jeszcze nie wrócili, znamy tylko jej dolną granicę.', lessons: L },
  { id: 'dojrzałość kohorty', pl: 'dojrzałość kohorty', en: 'cohort maturity', definition: 'Czy gracze byli obserwowani co najmniej tyle dni, ile mierzy wskaźnik.', lessons: L },
  { id: 'cenzurowanie', pl: 'cenzurowanie', en: 'censoring', definition: 'Jednostka jest w danych, ale wiemy o niej tylko „co najmniej tyle”, bo obserwacja urwała się wcześniej.', lessons: L },
  { id: 'krzywa Kaplana–Meiera', pl: 'krzywa Kaplana–Meiera', en: 'Kaplan–Meier estimator', definition: 'Krzywa przetrwania liczona z danych z urwanymi obserwacjami jako iloczyn szans przetrwania kolejnych chwil z odejściem.', lessons: L },
  { id: 'różnica w różnicach', pl: 'różnica w różnicach', en: 'difference-in-differences', definition: 'Efekt policzony jako zmiana w grupie ze zmianą minus zmiana w grupie bez zmiany w tych samych dniach.', lessons: L },
  { id: 'założenie równoległych trendów', pl: 'założenie równoległych trendów', en: 'parallel trends assumption', definition: 'Przyjęcie, że bez zmiany luka między grupami zostałaby po wdrożeniu taka sama jak przed; dane z okresu przed mogą mu tylko nie przeczyć, nie mogą go udowodnić.', lessons: L },
  { id: 'zdarzenie współbieżne', pl: 'zdarzenie współbieżne', en: 'concurrent event', definition: 'Inna zmiana w tym samym czasie co badana (aktualizacja sterowników, święto, kampania), której skutek miesza się ze skutkiem badanej zmiany.', lessons: L },
  { id: 'test fałszywej daty', pl: 'test fałszywej daty', en: 'placebo-in-time test', definition: 'Ta sama metoda zastosowana do okresu „przed” z udawanymi datami zmiany; prawdziwy wynik powinien wyróżniać się spośród fałszywych.', lessons: L },
  { id: 'sprawdzian wiarygodności', pl: 'sprawdzian wiarygodności', en: 'validity check', definition: 'Zapisany z góry test, który przy poprawnie działającym porównaniu powinien wypaść w określony sposób, a jego porażka unieważnia albo wstrzymuje wniosek.', lessons: L },
  { id: 'wyrównanie składu', pl: 'wyrównanie składu', en: 'covariate adjustment', definition: 'Porównanie „przed” i „po” (albo dwóch grup) przy tym samym składzie cech sprzed zmiany, na przykład klas sprzętu.', lessons: L },
  { id: 'test dwóch odsetków', pl: 'test dwóch odsetków', en: 'two-proportion z-test', definition: 'Test, czy odsetek zdarzeń (na przykład sesji z awarią) jest taki sam w dwóch niezależnych grupach: różnicę odsetków dzieli przez błąd standardowy liczony ze wspólnego odsetka i porównuje z dzwonem.', lessons: L },
];
export default entries;

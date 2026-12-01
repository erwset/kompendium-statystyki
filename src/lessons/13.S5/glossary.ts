/** Lekcja 13.S5 — studium nie wprowadza haseł; dopisuje się do list lekcji haseł, których używa (definicje jak u właścicieli). */
import type { GlossaryEntry } from '../../engine/types';

const L = ['13.S5'];
const entries: GlossaryEntry[] = [
  { id: 'metryka placebo', pl: 'metryka placebo', en: 'placebo metric', definition: 'Liczba, na którą badana zmiana nie może wpływać, więc jej „efekt” powinien wyjść bliski zera; wyraźny efekt zdradza błąd w porównaniu.', lessons: L },
  { id: 'ścinanie zakrętów', pl: 'ścinanie zakrętów', en: 'corner cutting', definition: 'Odcinek prosty między dwiema próbkami położenia jest krótszy od prawdziwej, zakrzywionej drogi, więc droga policzona z próbek wychodzi za krótka.', lessons: L },
  { id: 'przepróbkowanie', pl: 'przepróbkowanie', en: 'resampling to a common step', definition: 'Wyznaczenie położeń w równych odstępach czasu z istniejącego zapisu (interpolacją liniową), żeby zapisy o różnym kroku dało się porównać.', lessons: L },
  { id: 'aliasing', pl: 'aliasing', en: 'aliasing', definition: 'Szybka zmiana zapisana za rzadko wygląda w danych jak wolniejsza albo przeciwna.', lessons: L },
  { id: 'reguła nyquista', pl: 'reguła Nyquista', en: 'Nyquist criterion', definition: 'Żeby odtworzyć zmianę, trzeba próbkować ponad dwa razy częściej, niż ona się powtarza.', lessons: L },
  { id: 'zapis zagregowany', pl: 'zapis zagregowany', en: 'aggregated logging', definition: 'Zamiast pojedynczej próbki zapisujemy podsumowanie całego okna czasu: średnią, maksimum, liczbę.', lessons: L },
  { id: 'interpolacja liniowa', pl: 'interpolacja liniowa', en: 'linear interpolation', definition: 'Zgadywanie położenia między dwiema próbkami przez połączenie ich odcinkiem prostym.', lessons: L },
  { id: 'zagrożenie porównania przed/po', pl: 'zagrożenie porównania przed/po', en: 'threat to validity', definition: 'Zjawisko inne niż badana zmiana, które przesuwa wynik porównania przed/po albo zmienia jego wielkość.', lessons: L },
  { id: 'pseudoreplikacja', pl: 'pseudoreplikacja', en: 'pseudoreplication', definition: 'Liczenie wielu pomiarów tej samej jednostki (próbek jednej sesji, sesji jednego gracza) jak niezależnych powtórzeń, co daje za małe błędy i fałszywe alarmy.', lessons: L },
];
export default entries;

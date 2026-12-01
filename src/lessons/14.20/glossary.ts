/**
 * Hasła słownika z lekcji 14.20 (scalane w src/content/glossary.ts). Cztery nowe hasła na początku; dalej hasła z wcześniejszych
 * lekcji przepisane co do znaku, żeby 14.20 trafiła na ich listy.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.20'];

const entries: GlossaryEntry[] = [
  { id: "efekt w segmencie", pl: "efekt w segmencie", en: "conditional average treatment effect", definition: "Różnica B − A policzona tylko wśród graczy jednej grupy, na przykład tych ze słabym sprzętem albo nowych.", lessons: L },
  { id: "efekt zróżnicowany", pl: "efekt zróżnicowany", en: "heterogeneous treatment effect", definition: "Sytuacja, w której zmiana daje różnym grupom graczy naprawdę różne efekty.", lessons: L },
  { id: "przekrój po fakcie", pl: "przekrój po fakcie", en: "post-hoc subgroup analysis", definition: "Segment wybrany dopiero po obejrzeniu wyników, spośród wielu sprawdzonych.", lessons: L },
  { id: "klątwa zwycięzcy", pl: "klątwa zwycięzcy", en: "winner's curse", definition: "Wynik wybrany dlatego, że był najlepszy z wielu, jest średnio zawyżony względem prawdy.", lessons: L },
  { id: "kolumna interakcji", pl: "kolumna interakcji", en: "interaction term", definition: "Iloczyn dwóch kolumn w modelu; jej współczynnik mówi, o ile wpływ jednej kolumny zmienia się z drugą, na przykład o różnicę nachyleń grup.", lessons: L },
  { id: "ściąganie do średniej", pl: "ściąganie do średniej", en: "shrinkage", definition: "Przesunięcie wyniku grupy w stronę średniej wszystkich, tym mocniejsze, im mniej danych ma grupa.", lessons: L },
  { id: "empiryczny Bayes", pl: "empiryczny Bayes", en: "empirical Bayes", definition: "Przekonanie wstępne odczytane z wyników wszystkich grup, a potem użyte do poprawienia wyniku każdej z nich.", lessons: L },
  { id: "procedura benjaminiego–hochberga", pl: "procedura Benjaminiego–Hochberga", en: "Benjamini–Hochberg procedure", definition: "Przepis pilnujący odsetka fałszywych odkryć: k-tą najmniejszą wartość p porównujemy z k / liczba testów × poziom istotności i ogłaszamy wszystko do największego k, które przechodzi.", lessons: L },
  { id: "odsetek fałszywych odkryć", pl: "odsetek fałszywych odkryć", en: "false discovery rate", definition: "Jaka część ogłoszonych odkryć jest średnio fałszywa.", lessons: L },
  { id: "błąd standardowy różnicy", pl: "błąd standardowy różnicy", en: "standard error of the difference", definition: "Typowa odległość różnicy dwóch oszacowań od prawdziwej różnicy; dla niezależnych grup to pierwiastek z sumy kwadratów ich błędów standardowych.", lessons: L },
  { id: "przedział ufności", pl: "przedział ufności", en: "confidence interval", definition: "Zakres wartości zgodnych z danymi, policzony metodą, która w powtarzanych badaniach obejmuje prawdziwą wartość w podanym odsetku przypadków (np. 95%).", lessons: L },
  { id: "eksperyment a/b", pl: "eksperyment A/B", en: "A/B test", definition: "Porównanie dwóch wersji, do których gracze są przydzielani losowo w tym samym czasie, z planem ustalonym przed startem.", lessons: L },
];

export default entries;

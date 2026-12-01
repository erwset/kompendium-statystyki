/**
 * Hasła słownika wprowadzane przez lekcję 5.9. „Waga” i „średnia ważona” mają hasła z 1.13 — tu ich definicje
 * co do znaku (scalenie dopisuje 5.9 do listy lekcji); znaczenie „waga = 1 / szansa wylosowania” daje sama lekcja.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['5.9'];
const entries: GlossaryEntry[] = [
  {
    id: 'szansa wylosowania',
    pl: 'szansa wylosowania',
    en: 'inclusion probability',
    definition: 'Szansa, z jaką dany wiersz trafił do próby; zapisana przy wierszu pozwala odwrócić próbkowanie.',
    lessons: L,
    symbol: { tex: '\\pi_i', words: 'szansa wylosowania wiersza numer i' },
  },
  {
    id: 'oszacowanie horvitza–thompsona',
    pl: 'oszacowanie Horvitza–Thompsona',
    en: 'Horvitz–Thompson estimator',
    definition: 'Oszacowanie sumy dla całości: każdą wartość z próby dzielimy przez jej szansę wylosowania i dodajemy.',
    lessons: L,
    symbol: { tex: '\\hat{Y}_{HT} = \\sum_i y_i / \\pi_i', words: 'suma wartości podzielonych przez ich szanse wylosowania' },
  },
  {
    id: 'efektywna liczebność kisha',
    pl: 'efektywna liczebność Kisha',
    en: 'Kish effective sample size',
    definition: 'Ilu wierszom o równych wagach odpowiada próba z nierównymi wagami, gdy liczymy średnie dla całości wielkości niezwiązanej z tym, od czego zależy waga: (suma wag)² / suma kwadratów wag.',
    lessons: L,
    symbol: { tex: 'n_{eff} = (\\sum_i w_i)^2 / \\sum_i w_i^2', words: 'kwadrat sumy wag przez sumę kwadratów wag' },
  },
  {
    id: 'waga',
    pl: 'waga',
    en: 'weight',
    definition: 'Liczba mówiąca, jak mocno wartość wpływa na średnią, np. liczba próbek sesji.',
    lessons: L,
    symbol: { tex: 'w_i', words: 'waga wartości numer i' },
  },
  {
    id: 'średnia ważona',
    pl: 'średnia ważona',
    en: 'weighted mean',
    definition: 'Średnia, w której każda wartość liczy się tyle razy, ile wynosi jej waga: suma (waga × wartość) / suma wag.',
    lessons: L,
    symbol: { tex: '\\bar{x}_w = \\frac{\\sum w_i x_i}{\\sum w_i}', words: 'suma wag razy wartości przez sumę wag' },
  },
];

export default entries;

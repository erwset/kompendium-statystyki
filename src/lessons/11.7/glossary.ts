import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'przerwany szereg czasowy', pl: 'przerwany szereg czasowy', en: 'interrupted time series',
    definition: 'Metoda, w której linię z okresu „przed” przedłuża się w okres „po” jako świat bez zmiany, a efekt to odchylenie obserwacji od tej linii.',
    lessons: ['11.7'], symbol: { tex: 'y_t = \\beta_0 + \\beta_1 t + \\beta_2 D_t + \\beta_3 (t - t_0) D_t + \\varepsilon_t', words: 'linia + skok od wdrożenia + zmiana nachylenia od wdrożenia + szum' },
  },
  {
    id: 'skok poziomu', pl: 'skok poziomu', en: 'level change',
    definition: 'Natychmiastowa zmiana metryki w dniu wdrożenia względem przedłużonej linii z okresu „przed”.',
    lessons: ['11.7'], symbol: { tex: '\\beta_2', words: 'współczynnik przy „po wdrożeniu” (0 przed, 1 po)' },
  },
  {
    id: 'zmiana nachylenia', pl: 'zmiana nachylenia', en: 'slope change',
    definition: 'O ile szybciej albo wolniej metryka zmienia się z dnia na dzień po wdrożeniu niż przed nim.',
    lessons: ['11.7'], symbol: { tex: '\\beta_3', words: 'współczynnik przy liczbie dni od wdrożenia' },
  },
  {
    id: 'poprawka na autokorelację', pl: 'poprawka na autokorelację', en: 'autocorrelation adjustment',
    definition: 'Poszerzenie przedziału, bo sąsiednie dni są do siebie podobne i niosą mniej informacji niż tyle samo dni niezależnych.',
    lessons: ['11.7'], symbol: { tex: '\\mathrm{SE} \\sqrt{\\tfrac{1 + r}{1 - r}}', words: 'błąd zwykły razy pierwiastek z (1 + r) / (1 − r)' },
  },
  {
    id: 'błędy neweya–westa', pl: 'błędy Neweya–Westa', en: 'Newey–West (HAC) standard errors',
    definition: 'Gotowa w programach wersja poprawki na autokorelację, która uwzględnia podobieństwo reszt na kilka dni wstecz.',
    lessons: ['11.7'],
  },
  {
    id: 'test fałszywej daty', pl: 'test fałszywej daty', en: 'placebo-in-time test',
    definition: 'Ta sama metoda zastosowana do okresu „przed” z udawanymi datami zmiany; prawdziwy wynik powinien wyróżniać się spośród fałszywych.',
    lessons: ['11.7'],
  },
];
export default entries;

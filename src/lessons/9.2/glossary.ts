/**
 * Hasła słownika z lekcji 9.2: reszta, suma kwadratów reszt, R², wykres reszt, odchylenie reszt.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['9.2'];

const entries: GlossaryEntry[] = [
  {
    id: 'reszta', pl: 'reszta', en: 'residual', lessons: L,
    definition: 'Odstęp pomiaru od przewidywania modelu (pomiar minus przewidywanie): to, czego model nie wytłumaczył.',
    symbol: { tex: 'e_i = y_i - \\hat y_i', words: 'reszta = wartość − przewidywanie' },
  },
  {
    id: 'suma kwadratów reszt', pl: 'suma kwadratów reszt', en: 'residual sum of squares', lessons: L,
    definition: 'Suma kwadratów wszystkich reszt: ile rozrzutu zostało po dopasowaniu modelu; prosta regresji ma ją najmniejszą ze wszystkich prostych.',
  },
  {
    id: 'r²', pl: 'R²', en: 'coefficient of determination', lessons: L,
    definition: 'Jaka część rozrzutu y wokół średniej znika po dopasowaniu modelu: 1 − suma kwadratów reszt / suma kwadratów od średniej; od 0 do 1 na danych, na których dopasowano prostą z przesunięciem; na nowych danych może spaść poniżej 0, gdy model przewiduje gorzej niż sama średnia.',
    symbol: { tex: 'R^2 = 1 - \\frac{\\sum e_i^2}{\\sum (y_i-\\bar y)^2}', words: 'R² = 1 − suma kwadratów reszt / suma kwadratów odstępów od średniej' },
  },
  {
    id: 'wykres reszt', pl: 'wykres reszt', en: 'residual plot', lessons: L,
    definition: 'Reszty narysowane względem x (albo przewidywania lub czasu); dobry model zostawia bezładną poziomą wstęgę wokół zera.',
  },
  {
    id: 'odchylenie reszt', pl: 'odchylenie reszt', en: 'residual standard deviation', lessons: L,
    definition: 'Typowy rozmiar reszty, czyli typowy błąd przewidywania pojedynczego pomiaru: odchylenie y × √(1 − R²).',
  },
];

export default entries;

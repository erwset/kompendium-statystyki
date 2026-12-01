/** Hasła słownika wprowadzane przez lekcję 12.5. */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  { id: 'krętość', pl: 'krętość', en: 'tortuosity', definition: 'Ile razy droga przebyta w oknie czasu jest dłuższa od odległości w linii prostej między jego początkiem a końcem; 1 znaczy, że gracz szedł prosto.', lessons: ['12.5'] },
  { id: 'przemieszczenie', pl: 'przemieszczenie', en: 'net displacement', definition: 'Odległość w linii prostej od początku do końca trasy albo okna czasu, bez względu na drogę pomiędzy.', lessons: ['12.5'] },
  { id: 'czas postoju', pl: 'czas postoju', en: 'stop time', definition: 'Łączny czas, w którym gracz poruszał się wolniej niż próg postoju, liczony z odcinków między próbkami położenia.', lessons: ['12.5'] },
  { id: 'próg postoju', pl: 'próg postoju', en: 'stop speed threshold', definition: 'Prędkość, poniżej której uznajemy, że gracz stoi.', lessons: ['12.5'] },
  { id: 'przepróbkowanie', pl: 'przepróbkowanie', en: 'resampling to a common step', definition: 'Wyznaczenie położeń w równych odstępach czasu z istniejącego zapisu (interpolacją liniową), żeby zapisy o różnym kroku dało się porównać.', lessons: ['12.5'] },
  { id: 'odległość Frécheta', pl: 'odległość Frécheta', en: 'Fréchet distance', definition: 'Najkrótsza „smycz”, która pozwala przejść dwie trasy od początku do końca bez cofania się; mierzy najgorszy moment.', lessons: ['12.5'] },
  { id: 'dopasowanie DTW', pl: 'dopasowanie DTW', en: 'dynamic time warping', definition: 'Łączenie punktów dwóch tras w pary z możliwością „czekania” jednej z nich, tak by suma odległości par była najmniejsza; mierzy, jak blisko są trasy średnio.', lessons: ['12.5'] },
];
export default entries;

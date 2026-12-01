/**
 * Hasła słownika z lekcji 12.7. Wprowadza: punkty kontrolne, intensywność odniesienia.
 * Funkcja K Ripleya i koperta Monte Carlo należą do 8.H3 (definicje według specyfikacji 8.H3),
 * dopisane tu, bo 8.H3 jeszcze nie ma pliku słownika.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  { id: 'punkty kontrolne', pl: 'punkty kontrolne', en: 'control points', definition: 'Punkty losowane z miejsc i chwil, w których byli gracze; pokazują, jak wyglądałyby zdarzenia padające tam, gdzie jest ruch, ale bez żadnego skupiania.', lessons: ['12.7'] },
  { id: 'intensywność odniesienia', pl: 'intensywność odniesienia', en: 'reference intensity', definition: 'Liczba zdarzeń oczekiwana w danym miejscu, gdy zdarzenia idą za ruchem: wszystkie zdarzenia razy udział czasu obecności graczy w tym miejscu.', lessons: ['12.7'] },
  { id: 'funkcja k ripleya', pl: 'funkcja K Ripleya', en: "Ripley's K function", definition: 'Dla każdego promienia r: liczba sąsiadów przeciętnego zdarzenia w kuli o tym promieniu podzielona przez gęstość zdarzeń; przy czystym przypadku równa objętości kuli.', lessons: ['8.H3', '12.7'] },
  { id: 'koperta monte carlo', pl: 'koperta Monte Carlo', en: 'simulation envelope', definition: 'Pas między najmniejszą a największą krzywą z wielu losowych rozsiań w tej samej bryle; krzywa danych poza pasem to sygnał, że dane różnią się od losowania.', lessons: ['8.H3', '12.7'] },
];
export default entries;

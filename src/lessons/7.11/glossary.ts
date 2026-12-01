/**
 * Lekcja 7.11 — hasła słownika. „Rzeczywisty odsetek fałszywych alarmów” buduje na haśle „odsetek fałszywych alarmów” z 2.7.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'założenie testu',
    pl: 'założenie testu',
    en: 'test assumption',
    definition: 'Warunek, przy którym test dotrzymuje obiecanego odsetka fałszywych alarmów, na przykład niezależność obserwacji.',
    lessons: ['7.11'],
  },
  {
    id: 'rzeczywisty odsetek fałszywych alarmów',
    pl: 'rzeczywisty odsetek fałszywych alarmów',
    en: 'actual type I error rate',
    definition: 'Jak często test naprawdę alarmuje, gdy efektu nie ma, w danych takich, jakie naprawdę mamy; sprawdza się go symulacją.',
    lessons: ['7.11'],
    symbol: { tex: '\\alpha_{\\text{rzecz}}', words: 'szansa alarmu przy braku efektu, gdy założenie jest złamane' },
  },
  {
    id: 'odporność testu',
    pl: 'odporność testu',
    en: 'robustness',
    definition: 'Jak niewiele test traci, gdy jego założenie jest trochę złamane.',
    lessons: ['7.11'],
  },
  {
    id: 'równość rozrzutów',
    pl: 'równość rozrzutów',
    en: 'homogeneity of variance',
    definition: 'Założenie, że porównywane grupy różnią się co najwyżej średnią, a nie rozrzutem.',
    lessons: ['7.11'],
  },
];
export default entries;

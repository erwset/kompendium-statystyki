/**
 * Hasła słownika z lekcji 10.5. Przedział predykcji należy do 6.14, wygładzanie wykładnicze i rytm tygodniowy do 1.16.
 * „Świat bez zmiany” to nie hasło (kontrfakt wprowadza 11.2).
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'prognoza',
    pl: 'prognoza',
    en: 'forecast',
    definition: 'Oczekiwana przyszła wartość szeregu czasowego policzona wyłącznie z historii, która przy porównaniu przed i po zmianie pełni rolę „świata bez zmiany”.',
    lessons: ['10.5'],
  },
  {
    id: 'pas prognozy',
    pl: 'pas prognozy',
    en: 'prediction band',
    definition: 'Przedziały predykcji dla kolejnych dni horyzontu narysowane jako pas wokół prognozy.',
    lessons: ['10.5'],
  },
  {
    id: 'horyzont prognozy',
    pl: 'horyzont prognozy',
    en: 'forecast horizon',
    definition: 'O ile kroków (na przykład dni) naprzód prognozujemy.',
    lessons: ['10.5'],
  },
  {
    id: 'prognoza naiwna sezonowa',
    pl: 'prognoza naiwna sezonowa',
    en: 'seasonal naive forecast',
    definition: 'Prognoza, w której każdy przyszły dzień ma wartość tego samego dnia tygodnia z ostatniego tygodnia historii.',
    lessons: ['10.5'],
  },
  {
    id: 'wygładzanie wykładnicze z rytmem',
    pl: 'wygładzanie wykładnicze z rytmem',
    en: 'Holt–Winters, exponential smoothing with seasonality',
    definition: 'Prognoza z wygładzonego poziomu i wygładzonego rytmu, które poprawia się po każdym kolejnym dniu historii.',
    lessons: ['10.5'],
  },
  {
    id: 'model autoregresyjny',
    pl: 'model autoregresyjny',
    en: 'autoregressive model',
    definition: 'Model, w którym jutrzejsze odchylenie od średniej to ułamek dzisiejszego odchylenia plus szum.',
    lessons: ['10.5'],
  },
];
export default entries;

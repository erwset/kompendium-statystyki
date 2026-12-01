import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  { id: 'przeżywalność', pl: 'przeżywalność', en: 'survivorship bias', definition: 'W danych są tylko jednostki, które „przetrwały” do chwili pomiaru, jak sesje dość długie, by dotrzeć do Areny.', lessons: ['5.12'] },
  { id: 'samodobór', pl: 'samodobór', en: 'self-selection', definition: 'Jednostka sama decyduje, czy trafi do danych, a jej decyzja zależy od mierzonej cechy.', lessons: ['5.12'] },
  { id: 'utrata logów przy awarii', pl: 'utrata logów przy awarii', en: 'crash log loss', definition: 'Rekordy sesji z awarią giną częściej niż pozostałe, bo klient pada, zanim wyśle log.', lessons: ['5.12'] },
  { id: 'obcięcie', pl: 'obcięcie', en: 'truncation', definition: 'Jednostek z wartością poza oknem obserwacji w ogóle nie ma w danych.', lessons: ['5.12'] },
  { id: 'cenzurowanie', pl: 'cenzurowanie', en: 'censoring', definition: 'Jednostka jest w danych, ale wiemy o niej tylko „co najmniej tyle”, bo obserwacja urwała się wcześniej.', lessons: ['5.12'] },
  { id: 'próba wygodna', pl: 'próba wygodna', en: 'convenience sample', definition: 'Dane wzięte stamtąd, skąd najłatwiej, zamiast wylosowane.', lessons: ['5.12'] },
];
export default entries;

import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test a/a', pl: 'test A/A', en: 'A/A test',
    definition: 'Porównanie dwóch „wersji”, które w rzeczywistości są takie same, w którym odsetek „istotnych” wyników pokazuje, jak często metoda daje fałszywe alarmy; w czasie: udawana data zmiany na danych, w których nic się nie zmieniło.',
    lessons: ['11.6'],
  },
  {
    id: 'autokorelacja', pl: 'autokorelacja', en: 'autocorrelation',
    definition: 'Korelacja szeregu z nim samym przesuniętym o kilka kroków; mówi, jak bardzo pomiar przypomina pomiary sprzed chwili.',
    lessons: ['11.6'],
  },
  { id: 'fałszywy alarm', pl: 'fałszywy alarm', en: 'false positive', definition: 'Alarm przy przypadku, który problemu nie ma.', lessons: ['11.6'] },
  { id: 'efektywna liczebność', pl: 'efektywna liczebność', en: 'effective sample size', definition: 'Liczba niezależnych obserwacji, która dałaby taki sam błąd jak nasza próba.', lessons: ['11.6'], symbol: { tex: 'n_{\\mathrm{eff}}', words: '„n efektywne”' } },
];
export default entries;

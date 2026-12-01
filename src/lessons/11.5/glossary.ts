import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'diagram przyczynowy', pl: 'diagram przyczynowy', en: 'causal diagram',
    definition: 'Rysunek zmiennych połączonych strzałkami, w którym strzałka od A do B znaczy „A wpływa na B”, a brak strzałki znaczy brak bezpośredniego wpływu (A może nadal działać na B przez inne zmienne).',
    lessons: ['11.5'],
  },
  {
    id: 'kontrolowanie zmiennej', pl: 'kontrolowanie zmiennej', en: 'adjusting for a variable',
    definition: 'Porównanie przy ustalonej wartości trzeciej zmiennej, w warstwach, w przekroju albo w modelu.',
    lessons: ['11.5'], symbol: { tex: 'E[Y \\mid X, Z]', words: 'średni wynik przy ustalonym Z' },
  },
  {
    id: 'zmienna zakłócająca', pl: 'zmienna zakłócająca', en: 'confounder',
    definition: 'Coś, co wpływa na wynik i jednocześnie na to, do której grupy trafia obserwacja (np. dzień tygodnia albo sprzęt), przez co udaje efekt badanej zmiany.',
    lessons: ['11.5'],
  },
  {
    id: 'pośrednik', pl: 'pośrednik', en: 'mediator',
    definition: 'Zmienna, przez którą przyczyna działa na wynik, na przykład pamięć GPU między buildem a czasem klatki.',
    lessons: ['11.5'], symbol: { tex: 'X \\to M \\to Y', words: 'X działa na Y przez M' },
  },
  {
    id: 'zderzak', pl: 'zderzak', en: 'collider',
    definition: 'Zmienna, na którą wpływają obie badane zmienne; kontrola albo filtr po niej może stworzyć fałszywy związek między nimi.',
    lessons: ['11.5'], symbol: { tex: 'X \\to C \\leftarrow Y', words: 'X i Y wpływają na C' },
  },
  {
    id: 'efekt całkowity', pl: 'efekt całkowity', en: 'total effect',
    definition: 'Cała zmiana wyniku wywołana zmianą przyczyny, wszystkimi drogami naraz.',
    lessons: ['11.5'],
  },
  {
    id: 'efekt bezpośredni', pl: 'efekt bezpośredni', en: 'direct effect',
    definition: 'Część efektu, która nie idzie przez wskazanego pośrednika.',
    lessons: ['11.5'],
  },
];
export default entries;

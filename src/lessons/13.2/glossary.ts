import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'reguła decyzji', pl: 'reguła decyzji', en: 'decision rule',
    definition: 'Zapisane przed testem przyporządkowanie: gdzie leży przedział względem zera i progu ważności → jakie działanie podejmujemy.',
    lessons: ['13.2'],
  },
  {
    id: 'wynik nierozstrzygnięty', pl: 'wynik nierozstrzygnięty', en: 'inconclusive result',
    definition: 'Przedział zawiera zarówno brak zmiany, jak i zmianę ważną, więc dane nie wystarczają do decyzji; co wtedy robimy, zapisuje plan.',
    lessons: ['13.2'],
  },
  {
    id: 'metryka główna', pl: 'metryka główna', en: 'primary metric',
    definition: 'Jedna liczba wybrana przed testem, od której zależy decyzja o wdrożeniu zmiany.',
    lessons: ['13.2'],
  },
  {
    id: 'metryka zabezpieczająca', pl: 'metryka zabezpieczająca', en: 'guardrail metric',
    definition: 'Liczba, której zmiana nie może pogorszyć ponad ustalony margines, nawet jeśli metryka główna się poprawi — na przykład czas ładowania.',
    lessons: ['13.2'],
  },
  {
    id: 'grupa wstrzymana', pl: 'grupa wstrzymana', en: 'holdout group',
    definition: 'Losowo wybrana część użytkowników, która w tym samym czasie zostaje bez zmiany i służy za porównanie dla tych, którzy ją dostali.',
    lessons: ['13.2'],
  },
  {
    id: 'sprawdzian wiarygodności', pl: 'sprawdzian wiarygodności', en: 'validity check',
    definition: 'Zapisany z góry test, który przy poprawnie działającym porównaniu powinien wypaść w określony sposób, a jego porażka unieważnia albo wstrzymuje wniosek.',
    lessons: ['13.2'],
  },
  {
    id: 'metryka placebo', pl: 'metryka placebo', en: 'placebo metric',
    definition: 'Liczba, na którą badana zmiana nie może wpływać, więc jej „efekt” powinien wyjść bliski zera; wyraźny efekt zdradza błąd w porównaniu.',
    lessons: ['13.2'],
  },
];
export default entries;

import type { GlossaryEntry } from '../../engine/types';

// „grupa wstrzymana”, „metryka główna” i „metryka zabezpieczająca” mają już hasła w 13.2: definicje przepisane co do znaku (scalanie list lekcji).
const entries: GlossaryEntry[] = [
  {
    id: 'grupa wstrzymana', pl: 'grupa wstrzymana', en: 'holdout group',
    definition: 'Losowo wybrana część użytkowników, która w tym samym czasie zostaje bez zmiany i służy za porównanie dla tych, którzy ją dostali.',
    lessons: ['11.15'],
  },
  {
    id: 'metryka główna', pl: 'metryka główna', en: 'primary metric',
    definition: 'Jedna liczba wybrana przed testem, od której zależy decyzja o wdrożeniu zmiany.',
    lessons: ['11.15'],
  },
  {
    id: 'metryka zabezpieczająca', pl: 'metryka zabezpieczająca', en: 'guardrail metric',
    definition: 'Liczba, której zmiana nie może pogorszyć ponad ustalony margines, nawet jeśli metryka główna się poprawi — na przykład czas ładowania.',
    lessons: ['11.15'],
  },
  {
    id: 'wdrożenie stopniowe', pl: 'wdrożenie stopniowe', en: 'staged rollout',
    definition: 'Zmiana obejmuje kolejno coraz większy, losowo wybrany odsetek graczy albo sesji, a każdy etap porównuje się z resztą w tych samych dniach.',
    lessons: ['11.15'],
  },
  {
    id: 'wdrożenie schodkowe', pl: 'wdrożenie schodkowe', en: 'stepped rollout',
    definition: 'Jednostki, na przykład serwery, strefy albo regiony, dostają zmianę w różnych, losowo ustalonych terminach.',
    lessons: ['11.15'],
  },
  {
    id: 'przełączanie', pl: 'przełączanie', en: 'switchback',
    definition: 'Cała grupa na przemian ze zmianą i bez niej, w losowo wybranych okresach, na przykład dniach; jednostką porównania jest okres.',
    lessons: ['11.15'],
  },
  {
    id: 'przeniesienie', pl: 'przeniesienie', en: 'carryover',
    definition: 'Skutek zmiany, który trwa jeszcze po jej wyłączeniu i przez to przesuwa wyniki okresów bez zmiany.',
    lessons: ['11.15'],
  },
];
export default entries;

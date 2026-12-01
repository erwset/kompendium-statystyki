/**
 * Hasła słownika z lekcji 6.14: przedział predykcji, przedział tolerancji, przedział jednostronny, granica tolerancji z pozycji
 * (wszystkie nowe — nie ma ich w innych słownikach).
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'przedział predykcji',
    pl: 'przedział predykcji',
    en: 'prediction interval',
    definition: 'Zakres, w który z podaną szansą wpadnie następna pojedyncza obserwacja (np. następna sesja); szerszy od przedziału ufności, bo dolicza rozrzut samej sesji.',
    lessons: ['6.14'],
    symbol: { tex: '\\bar{x} + t \\cdot s \\cdot \\sqrt{1 + 1/n}', words: 'średnia plus mnożnik t razy odchylenie razy pierwiastek z (1 + 1 / liczebność)' },
  },
  {
    id: 'przedział tolerancji',
    pl: 'przedział tolerancji',
    en: 'tolerance interval',
    definition: 'Zakres, w którym z podaną ufnością leży co najmniej podany odsetek wszystkich obserwacji (np. 95% sesji z ufnością 95%).',
    lessons: ['6.14'],
    symbol: { tex: '\\bar{x} + k \\cdot s', words: 'średnia plus mnożnik k razy odchylenie' },
  },
  {
    id: 'przedział jednostronny',
    pl: 'przedział jednostronny',
    en: 'one-sided interval',
    definition: 'Przedział z jedną granicą („poniżej X”), w którym całe ryzyko pomyłki leży po jednej stronie.',
    lessons: ['6.14'],
  },
  {
    id: 'granica tolerancji z pozycji',
    pl: 'granica tolerancji z pozycji',
    en: 'distribution-free tolerance bound',
    definition: 'Granica tolerancji wzięta jako pomiar o odpowiednim numerze w szeregu (np. największy z 59), bez założenia o kształcie danych.',
    lessons: ['6.14'],
    symbol: { tex: 'x_{(n)}', words: 'największy pomiar w próbie' },
  },
];

export default entries;

import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'test z dla odsetka',
    pl: 'test z dla odsetka',
    en: 'one-proportion z-test',
    definition: 'Test odsetka, w którym rozkład liczby zdarzeń zastępujemy dzwonem: miara to różnica od wartości odniesienia podzielona przez błąd standardowy liczony z wartości odniesienia, a skrót wolno stosować, gdy zdarzeń i „nie-zdarzeń” oczekujemy co najmniej po dziesięć.',
    lessons: ['8.A6'],
    symbol: { tex: 'z = \\frac{\\hat{p} - p_0}{\\sqrt{p_0 (1 - p_0) / n}}', words: 'odsetek z próby minus wartość odniesienia, podzielone przez błąd standardowy liczony z wartości odniesienia' },
  },
];

export default entries;

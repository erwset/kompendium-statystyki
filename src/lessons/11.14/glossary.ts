import type { GlossaryEntry } from '../../engine/types';

// „sprawdzian wiarygodności” i „metryka placebo” mają już hasła w 13.2: definicje przepisane co do znaku (scalanie list lekcji).
const entries: GlossaryEntry[] = [
  {
    id: 'sprawdzian wiarygodności', pl: 'sprawdzian wiarygodności', en: 'validity check',
    definition: 'Zapisany z góry test, który przy poprawnie działającym porównaniu powinien wypaść w określony sposób, a jego porażka unieważnia albo wstrzymuje wniosek.',
    lessons: ['11.14'],
  },
  {
    id: 'metryka placebo', pl: 'metryka placebo', en: 'placebo metric',
    definition: 'Liczba, na którą badana zmiana nie może wpływać, więc jej „efekt” powinien wyjść bliski zera; wyraźny efekt zdradza błąd w porównaniu.',
    lessons: ['11.14'],
  },
  {
    id: 'grupa placebo', pl: 'grupa placebo', en: 'placebo group',
    definition: 'Grupa, której badana zmiana nie dotyczy, ale którą dotykają te same inne zdarzenia; jej skok pokazuje, ile zrobiłyby same te zdarzenia.',
    lessons: ['11.14'],
  },
  {
    id: 'analiza wrażliwości', pl: 'analiza wrażliwości', en: 'sensitivity analysis',
    definition: 'Powtórzenie analizy przy innych rozsądnych wyborach (okno, model) albo rachunek, jak silne musiałoby być ukryte zakłócenie, żeby wniosek upadł.',
    lessons: ['11.14'], symbol: { tex: 'b = \\gamma \\cdot \\delta', words: 'obciążenie = siła ukrytej cechy × zmiana jej udziału' },
  },
  {
    id: 'zależność dawka–efekt', pl: 'zależność dawka–efekt', en: 'dose–response relationship',
    definition: 'Efekt rośnie razem z „ilością przyczyny”, na przykład z odsetkiem sesji z nowym buildem.',
    lessons: ['11.14'], symbol: { tex: '\\Delta(d) = a + \\beta d', words: 'efekt przy dawce d = wartość przy zerowej dawce + nachylenie × dawka' },
  },
];
export default entries;

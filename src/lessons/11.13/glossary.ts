import type { GlossaryEntry } from '../../engine/types';

const L = ['11.13'];
const entries: GlossaryEntry[] = [
  {
    id: 'korekta pomiarem sprzed zmiany', pl: 'korekta pomiarem sprzed zmiany (CUPED)', en: 'CUPED, regression adjustment',
    definition: 'Od wyniku każdej jednostki odejmujemy tę część, którą przewiduje jej wynik sprzed zmiany; przy losowym przydziale średnie grup prawie się nie zmieniają, a rozrzut maleje.',
    lessons: L, symbol: { tex: 'Y - \\theta (X - \\bar X)', words: 'wynik − θ × (pomiar sprzed − średnia pomiaru sprzed)' },
  },
  {
    id: 'współczynnik korekty', pl: 'współczynnik korekty (θ)', en: 'adjustment coefficient, theta',
    definition: 'Ile milisekund wyniku „po” przypada na milisekundę wyniku „przed”: kowariancja wyniku z pomiarem sprzed zmiany podzielona przez wariancję tego pomiaru.',
    lessons: L, symbol: { tex: '\\theta = \\mathrm{Cov}(X, Y) / \\mathrm{Var}(X)', words: 'θ = kowariancja / wariancja pomiaru sprzed' },
  },
];
export default entries;

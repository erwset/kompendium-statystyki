/**
 * Hasła słownika wprowadzane przez lekcję 5.7. „Warstwa” ma już hasło z lekcji 1.14 — tu jej definicja co do znaku
 * (scalenie dopisuje tylko 5.7 do listy lekcji).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['5.7'];
const entries: GlossaryEntry[] = [
  {
    id: 'warstwa',
    pl: 'warstwa',
    en: 'stratum',
    definition: 'Grupa przypadków, w której porównanie robimy osobno, np. sesje na jednej klasie sprzętu.',
    lessons: L,
  },
  {
    id: 'próbkowanie warstwowe',
    pl: 'próbkowanie warstwowe',
    en: 'stratified sampling',
    definition: 'Osobna prosta próba w każdej warstwie (np. klasie sprzętu) i połączenie wyników średnią ważoną udziałami warstw w populacji.',
    lessons: L,
  },
  {
    id: 'przydział proporcjonalny',
    pl: 'przydział proporcjonalny',
    en: 'proportional allocation',
    definition: 'Podział próby między warstwy według ich udziału w populacji: warstwa z 25% sesji dostaje 25% miejsc w próbie.',
    lessons: L,
  },
  {
    id: 'przydział optymalny',
    pl: 'przydział optymalny',
    en: 'optimal (Neyman) allocation',
    definition: 'Podział próby między warstwy proporcjonalnie do udział × odchylenie: więcej miejsc tam, gdzie warstwa jest duża i zmienna, tak by błąd standardowy był najmniejszy przy danym budżecie.',
    lessons: L,
    symbol: { tex: 'n_h = n \\cdot W_h S_h / \\sum_k W_k S_k', words: 'liczba w warstwie = liczebność próby × udział × odchylenie / suma (udział × odchylenie)' },
  },
];

export default entries;

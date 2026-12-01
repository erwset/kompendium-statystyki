/**
 * Hasła słownika wprowadzane przez lekcję 14.21 (scalane w src/content/glossary.ts).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.21'];

const entries: GlossaryEntry[] = [
  { id: 'bandyta', pl: 'bandyta', en: 'multi-armed bandit', definition: 'Sposób testowania, w którym przydział graczy do wariantów zmienia się w trakcie, zależnie od dotychczasowych wyników.', lessons: L },
  { id: 'losowanie thompsona', pl: 'losowanie Thompsona', en: 'Thompson sampling', definition: 'Reguła bandyty: dla każdego gracza losujemy po jednym możliwym odsetku z przekonania o każdym wariancie i pokazujemy wariant z najwyższym.', lessons: L },
  { id: 'strata z eksploracji', pl: 'strata z eksploracji', en: 'regret', definition: 'Ile kliknięć (sukcesów) straciliśmy przez pokazywanie wariantów gorszych od najlepszego.', lessons: L,
    symbol: { tex: 'R(T) = \\sum_{t=1}^{T} (p^{*} - p_{a_t})', words: 'strata po T graczach to suma różnic między najlepszym prawdziwym odsetkiem a odsetkiem wariantu pokazanego każdemu graczowi' } },
  { id: 'epsilon-zachłanny', pl: 'epsilon-zachłanny', en: 'epsilon-greedy', definition: 'Prosta strategia przydziału: z niewielką szansą ε pokazujemy losowy wariant, a w pozostałych przypadkach ten, który ma dotąd najwyższy odsetek kliknięć.', lessons: L },
];

export default entries;

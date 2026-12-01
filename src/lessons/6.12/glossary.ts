/**
 * Hasła słownika z lekcji 6.12: przekonanie wstępne, przekonanie zaktualizowane, przedział wiarygodności
 * (scalane w src/content/glossary.ts).
 */
import { fmtPct } from '../../engine/format';
import type { GlossaryEntry } from '../../engine/types';
import { LEVEL, OLD, STRONG_V } from './model';

const L = ['6.12'];

const entries: GlossaryEntry[] = [
  {
    id: 'przekonanie wstępne',
    pl: 'przekonanie wstępne',
    en: 'prior',
    definition:
      `Rozkład opisujący, co sądzimy o nieznanej wielkości przed zobaczeniem nowych danych, np. „odsetek awarii około ${fmtPct(OLD)}, pewność jak po ${STRONG_V} sesjach” — dla odsetka krzywa beta(a, b), czyli a + b wirtualnych sesji, z czego a z awarią.`,
    lessons: L,
    symbol: { tex: 'p \\sim \\mathrm{Beta}(a, b)', words: 'przekonanie wstępne o odsetku p: krzywa beta z wirtualnymi awariami a i wirtualnymi sesjami bez awarii b' },
  },
  {
    id: 'przekonanie zaktualizowane',
    pl: 'przekonanie zaktualizowane',
    en: 'posterior',
    definition: 'Przekonanie wstępne po uwzględnieniu danych; dla odsetka: beta(a + awarie, b + sesje bez awarii), a jego średnia to średnia ważona przekonania i danych.',
    lessons: L,
    symbol: { tex: 'p \\mid \\text{dane} \\sim \\mathrm{Beta}(a + k,\\; b + n - k)', words: 'przekonanie o p po k awariach w n sesjach' },
  },
  {
    id: 'przedział wiarygodności',
    pl: 'przedział wiarygodności',
    en: 'credible interval',
    definition:
      `Zakres, w którym przy przyjętym przekonaniu wstępnym nieznana wielkość leży z podaną szansą (np. ${fmtPct(LEVEL)}) — środkowa część pola pod przekonaniem zaktualizowanym; nie mylić z wiarygodnością z lekcji 6.10 ani z przedziałem ufności, który opisuje metodę.`,
    lessons: L,
  },
];

export default entries;

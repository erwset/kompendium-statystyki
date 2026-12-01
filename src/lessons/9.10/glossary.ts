/** Hasła słownika z lekcji 9.10 (scalane w src/content/glossary.ts). „Regresja kwantylowa” ma właściciela w 8.B9 — tu tylko dopisanie lekcji do listy (ta sama definicja). */
import type { GlossaryEntry } from '../../engine/types';

const L = ['9.10'];

const entries: GlossaryEntry[] = [
  {
    id: 'strata kwantylowa', pl: 'strata kwantylowa', en: 'quantile loss', lessons: L,
    definition: 'Miara dopasowania linii, w której odstęp sesji nad linią kosztuje tyle, ile wynosi rząd kwantyla (0,95 dla p95), a pod linią jeden minus tyle (0,05); linia o najmniejszej stracie ma pod sobą odsetek sesji równy rzędowi kwantyla.',
    symbol: { tex: '\\rho_\\tau(u) = u\\,(\\tau - \\mathbb{1}[u<0])', words: 'strata dla jednego odstępu u: τ × u nad linią i (τ − 1) × u pod linią; τ (tau) to rząd kwantyla, np. 0,95' },
  },
  {
    id: 'regresja kwantylowa', pl: 'regresja kwantylowa', en: 'quantile regression', lessons: L,
    definition: 'Model, który zamiast średniej opisuje wybrany percentyl i pozwala porównać percentyle grup przy tym samym składzie innych cech.',
  },
];

export default entries;

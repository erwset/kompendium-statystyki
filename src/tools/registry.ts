/**
 * Spis narzędzi przekrojowych (rozdz. 6 planu). Moduły ładują się dopiero przy otwarciu narzędzia.
 * Słownik ma własną stronę (#/slownik, src/shell/glossaryPage.ts) i nie jest tu wpisany.
 */
import type { Tool, ToolId } from './types';

export interface ToolEntry {
  id: ToolId;
  title: string;
  summary: string;
}

export const TOOLS: ToolEntry[] = [
  { id: 'drzewo-testow', title: 'Drzewo wyboru testu', summary: 'Od opisu sytuacji do właściwej karty testu.' },
  { id: 'sciaga-wzorow', title: 'Ściąga wzorów', summary: 'Wszystkie wzory z kompendium na jednej stronie, słowami albo symbolami.' },
  { id: 'piaskownica-rozkladow', title: 'Piaskownica rozkładów', summary: 'Dowolny rozkład z suwakami i losowaniem prób.' },
  { id: 'kalkulator-liczebnosci', title: 'Kalkulator liczebności', summary: 'Ile sesji potrzeba — z symulacją, która to sprawdza.' },
  { id: 'laboratorium-samplera', title: 'Laboratorium samplera', summary: 'Schematy próbkowania na danych ze Stacji w porównaniu z prawdą.' },
  { id: 'laboratorium-generatorow', title: 'Laboratorium generatorów', summary: 'Generatory liczb pseudolosowych: stan, sześcian 3D i bateria testów.' },
  { id: 'powtorki', title: 'Powtórki', summary: 'Zadania, w których padła błędna odpowiedź.' },
  { id: 'wlasne-dane', title: 'Własne dane', summary: 'Wklej CSV i policz opis, bootstrap albo test permutacyjny — wszystko w przeglądarce.' },
];

const modules = import.meta.glob<{ default: Tool }>('./*/tool.ts');

function pathOf(id: string): string {
  return `./${id}/tool.ts`;
}

export function getTool(id: string): ToolEntry | undefined {
  return TOOLS.find((t) => t.id === id);
}

/** Czy narzędzie jest w spisie i ma już moduł. */
export function hasTool(id: string): boolean {
  return getTool(id) !== undefined && pathOf(id) in modules;
}

export async function loadTool(id: string): Promise<Tool | null> {
  const load = modules[pathOf(id)];
  if (!load || !getTool(id)) return null;
  return (await load()).default;
}

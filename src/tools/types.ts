/**
 * Kontrakt narzędzi przekrojowych (rozdz. 6 planu): każde narzędzie leży w src/tools/<id>/tool.ts
 * i domyślnie eksportuje obiekt Tool. Powłoka otwiera je pod adresem #/narzedzie/<id>[/<arg>].
 */
import type { ProgressStore } from '../engine/types';

/** Identyfikatory narzędzi — muszą się zgadzać z nazwami folderów w src/tools/. */
export type ToolId =
  | 'drzewo-testow'
  | 'sciaga-wzorow'
  | 'piaskownica-rozkladow'
  | 'kalkulator-liczebnosci'
  | 'laboratorium-samplera'
  | 'laboratorium-generatorow'
  | 'powtorki'
  | 'wlasne-dane';

/** To, co powłoka daje narzędziu przy otwarciu. */
export interface ToolContext {
  /** Przejście pod inny adres aplikacji, np. '#/lekcja/8.B3'. */
  navigate(hash: string): void;
  /** Czy lekcja o danym numerze jest dostępna (do odnośników). */
  lessonAvailable(id: string): boolean;
  /** Tytuł lekcji ze spisu treści. */
  lessonTitle(id: string): string | undefined;
  /** Zapis postępu w przeglądarce (np. kolejka powtórek). */
  progress: ProgressStore;
  /** Dalsza część adresu po #/narzedzie/<id>/, jeśli jest (np. numer lekcji). */
  arg?: string;
}

export interface Tool {
  id: ToolId;
  /** Krótka nazwa do menu, np. „Kalkulator liczebności”. */
  title: string;
  /** Jedno zdanie: co narzędzie robi. */
  summary: string;
  /**
   * Rysuje narzędzie w podanym elemencie (cała szerokość widoku, także 384 px na telefonie).
   * Zwraca funkcję sprzątającą: zwalnia scenę, timery i nasłuchy.
   */
  mount(el: HTMLElement, ctx: ToolContext): () => void;
}

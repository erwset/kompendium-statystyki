/**
 * Miejsce na jedno otwarte narzędzie przekrojowe: ładuje moduł, montuje go i pilnuje sprzątania.
 * Bez DOM (poza elementem przekazanym narzędziu), więc da się to sprawdzić w testach (tests/shell/toolHost.test.ts).
 *
 * Zasady:
 *   - leave() woła funkcję sprzątającą bieżącego narzędzia (najwyżej raz) i unieważnia trwające ładowanie;
 *     powłoka woła ją przy KAŻDEJ zmianie adresu;
 *   - open() najpierw zwalnia poprzednie narzędzie; jeśli w trakcie ładowania adres się zmienił, nic nie montuje.
 */
import type { Tool, ToolContext } from '../tools/types';

export type OpenResult =
  | { kind: 'mounted'; tool: Tool }
  /** Brak modułu narzędzia. */
  | { kind: 'missing' }
  /** W trakcie ładowania zmienił się adres — wynik porzucony. */
  | { kind: 'stale' }
  /** Błąd ładowania albo montowania. */
  | { kind: 'error'; error: unknown };

export interface ToolHost {
  open(id: string, el: HTMLElement, ctx: ToolContext, load: (id: string) => Promise<Tool | null>): Promise<OpenResult>;
  leave(): void;
  /** Czy jakieś narzędzie jest teraz zamontowane. */
  readonly active: boolean;
}

export function createToolHost(onCleanupError: (err: unknown) => void = (err) => console.error(err)): ToolHost {
  let cleanup: (() => void) | null = null;
  let token = 0;

  function leave(): void {
    token += 1;
    const fn = cleanup;
    cleanup = null;
    if (!fn) return;
    try {
      fn();
    } catch (err) {
      onCleanupError(err);
    }
  }

  async function open(id: string, el: HTMLElement, ctx: ToolContext, load: (id: string) => Promise<Tool | null>): Promise<OpenResult> {
    leave();
    const mine = token;
    let tool: Tool | null;
    try {
      tool = await load(id);
    } catch (error) {
      return mine === token ? { kind: 'error', error } : { kind: 'stale' };
    }
    if (mine !== token) return { kind: 'stale' };
    if (!tool) return { kind: 'missing' };
    try {
      const fn = tool.mount(el, ctx);
      cleanup = typeof fn === 'function' ? fn : null;
    } catch (error) {
      return { kind: 'error', error };
    }
    return { kind: 'mounted', tool };
  }

  return {
    open,
    leave,
    get active() {
      return cleanup !== null;
    },
  };
}

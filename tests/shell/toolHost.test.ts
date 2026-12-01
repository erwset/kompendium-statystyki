/**
 * Sprzątanie narzędzi przy zmianie adresu (src/shell/toolHost.ts) — bez DOM: element to atrapa,
 * narzędzia to obiekty liczące wywołania mount i funkcji sprzątającej.
 * Powłoka (app.ts) woła leave() na początku każdej obsługi zmiany adresu, a open() przy #/narzedzie/<id>.
 */
import { describe, expect, it } from 'vitest';
import { createToolHost } from '../../src/shell/toolHost';
import type { Tool, ToolContext, ToolId } from '../../src/tools/types';
import { createProgressStore } from '../../src/shell/progress';

const el = {} as HTMLElement;
const ctx: ToolContext = {
  navigate: () => undefined,
  lessonAvailable: () => true,
  lessonTitle: () => undefined,
  progress: createProgressStore(undefined),
};

function fakeTool(id: ToolId, log: string[]): Tool {
  return {
    id,
    title: id,
    summary: id,
    mount: () => {
      log.push(`mount ${id}`);
      return () => log.push(`cleanup ${id}`);
    },
  };
}

/** Ładowanie, które kończy się dopiero na wyraźne polecenie (symulacja wolnej sieci). */
function deferred<T>(): { promise: Promise<T>; resolve(v: T): void } {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('createToolHost', () => {
  it('montuje narzędzie i woła sprzątanie dokładnie raz przy zmianie adresu', async () => {
    const log: string[] = [];
    const host = createToolHost();
    const res = await host.open('powtorki', el, ctx, async () => fakeTool('powtorki', log));
    expect(res.kind).toBe('mounted');
    expect(host.active).toBe(true);
    host.leave(); // zmiana adresu (np. na lekcję)
    host.leave(); // kolejna zmiana — nic już nie ma do sprzątnięcia
    expect(log).toEqual(['mount powtorki', 'cleanup powtorki']);
    expect(host.active).toBe(false);
  });

  it('otwarcie innego narzędzia najpierw sprząta poprzednie', async () => {
    const log: string[] = [];
    const host = createToolHost();
    await host.open('powtorki', el, ctx, async () => fakeTool('powtorki', log));
    await host.open('sciaga-wzorow', el, ctx, async () => fakeTool('sciaga-wzorow', log));
    expect(log).toEqual(['mount powtorki', 'cleanup powtorki', 'mount sciaga-wzorow']);
  });

  it('adres zmienił się w trakcie ładowania — narzędzie nie zostaje zamontowane', async () => {
    const log: string[] = [];
    const host = createToolHost();
    const slow = deferred<Tool | null>();
    const pending = host.open('wlasne-dane', el, ctx, () => slow.promise);
    host.leave(); // użytkownik przeszedł gdzie indziej
    slow.resolve(fakeTool('wlasne-dane', log));
    expect((await pending).kind).toBe('stale');
    expect(log).toEqual([]);
    expect(host.active).toBe(false);
  });

  it('szybkie przejście między dwoma narzędziami — montuje się tylko ostatnie', async () => {
    const log: string[] = [];
    const host = createToolHost();
    const first = deferred<Tool | null>();
    const a = host.open('powtorki', el, ctx, () => first.promise);
    const b = host.open('drzewo-testow', el, ctx, async () => fakeTool('drzewo-testow', log));
    first.resolve(fakeTool('powtorki', log));
    expect((await a).kind).toBe('stale');
    expect((await b).kind).toBe('mounted');
    expect(log).toEqual(['mount drzewo-testow']);
  });

  it('brak modułu i błąd ładowania są zgłaszane, a nie rzucane', async () => {
    const host = createToolHost();
    expect((await host.open('powtorki', el, ctx, async () => null)).kind).toBe('missing');
    const boom = new Error('sieć');
    expect(await host.open('powtorki', el, ctx, async () => Promise.reject(boom))).toEqual({ kind: 'error', error: boom });
    expect(host.active).toBe(false);
  });

  it('błąd w funkcji sprzątającej nie blokuje dalszej nawigacji', async () => {
    const errors: unknown[] = [];
    const host = createToolHost((e) => errors.push(e));
    const bad: Tool = { id: 'powtorki', title: '', summary: '', mount: () => () => { throw new Error('sprzątanie'); } };
    await host.open('powtorki', el, ctx, async () => bad);
    expect(() => host.leave()).not.toThrow();
    expect(errors).toHaveLength(1);
    expect(host.active).toBe(false);
  });

  it('narzędzie dostaje element i kontekst z argumentem', async () => {
    const host = createToolHost();
    let got: { el: HTMLElement; ctx: ToolContext } | null = null;
    const tool: Tool = { id: 'laboratorium-samplera', title: '', summary: '', mount: (e, c) => ((got = { el: e, ctx: c }), () => undefined) };
    await host.open('laboratorium-samplera', el, { ...ctx, arg: 'srs' }, async () => tool);
    expect(got).not.toBeNull();
    expect(got!.el).toBe(el);
    expect(got!.ctx.arg).toBe('srs');
  });
});

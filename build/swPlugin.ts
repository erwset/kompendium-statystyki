/**
 * Własna wtyczka Vite (bez vite-plugin-pwa): po zbudowaniu zapisuje dist/sw.js z listą wszystkich plików
 * z dist (zasoby, index.html, manifest, ikony) i wersją liczoną z ich treści. Logika: build/swCore.ts.
 */
import type { Plugin } from 'vite';
import { buildFileList, buildSwSource, computeVersion, isCacheable, SW_FILE, type DistFile } from './swCore.js';

/** Tyle z node:fs/promises, ile potrzeba (projekt nie ma typów Node, więc opis jest tutaj). */
interface FsLike {
  readdir(dir: string, opts: { withFileTypes: true }): Promise<Array<{ name: string; isDirectory(): boolean; isFile(): boolean }>>;
  readFile(path: string): Promise<Uint8Array>;
  writeFile(path: string, data: string): Promise<void>;
}

async function loadFs(): Promise<FsLike> {
  // nazwa modułu w zmiennej: TypeScript nie szuka typów Node, a w Node import działa normalnie
  const name = 'node:fs/promises';
  return (await import(/* @vite-ignore */ name)) as FsLike;
}

function join(dir: string, name: string): string {
  return dir.replace(/[\\/]+$/, '') + '/' + name;
}

async function readTree(fs: FsLike, dir: string, prefix = ''): Promise<DistFile[]> {
  const out: DistFile[] = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await readTree(fs, join(dir, entry.name), rel)));
    else if (entry.isFile() && isCacheable(rel)) out.push({ path: rel, bytes: await fs.readFile(join(dir, entry.name)) });
  }
  return out;
}

export function swPlugin(): Plugin {
  let outDir = 'dist';
  return {
    name: 'kompendium-sw',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir.startsWith('/') || /^[A-Za-z]:/.test(config.build.outDir)
        ? config.build.outDir
        : join(config.root, config.build.outDir);
    },
    closeBundle: {
      order: 'post',
      sequential: true,
      async handler() {
        const fs = await loadFs();
        const files = await readTree(fs, outDir);
        const list = buildFileList(files.map((f) => f.path));
        if (!list.includes('./index.html')) {
          this.warn(`Brak index.html w ${outDir} — pomijam ${SW_FILE}.`);
          return;
        }
        const version = await computeVersion(files);
        await fs.writeFile(join(outDir, SW_FILE), buildSwSource(version, list));
        this.info?.(`${SW_FILE}: wersja ${version}, ${list.length} plików do pamięci offline.`);
      },
    },
  };
}

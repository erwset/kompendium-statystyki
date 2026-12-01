/**
 * Lekcja 3.20 — tabele „miara → przed / po / zmiana” dla kroków i skróty formatowania liczb.
 * Jedna wielkość = jedna liczba miejsc: sekundy 2, logarytmy 3, rangi 3 (średnia ranga to liczba całkowita / liczba sesji), zmiany względne całkowite (%).
 */
import { fmtFixed, fmtPct, fmtSigned } from '../../engine/format';
import { chanceFromRanks, change, ginv, modelDefault, type Model, type Prep } from './model';
import type { TableSpec } from './scene';

export const sec = (x: number): string => `${fmtFixed(x, 2)} s`;
export const lg = (x: number): string => fmtFixed(x, 3);
/** zmiana względna jako „+12%” / „−5%” (ułamek na wejściu) */
export const pc = (x: number): string => `${fmtSigned(x * 100, 0)}%`;
const cell = (text: string, strong = false, tag?: string): { text: string; strong?: boolean; tag?: string } => ({ text, ...(strong ? { strong } : {}), ...(tag ? { tag } : {}) });

/** Krok 2: reguła „percentyle przechodzą, średnie nie” (logarytmy i ich odwrócenie do sekund). */
export function regulaTable(pLog: Prep, pSek: Prep): TableSpec {
  const b = pLog.stB;
  const a = pLog.stA;
  const rowLn = (header: string, x: number, y: number): TableSpec['rows'][number] => ({ header, cells: [cell(lg(x)), cell(lg(y)), cell(fmtSigned(y - x, 3))] });
  const rowBack = (header: string, x: number, y: number, strong = false): TableSpec['rows'][number] => {
    const bx = ginv('log', x);
    const by = ginv('log', y);
    return { header, cells: [cell(sec(bx), strong), cell(sec(by), strong), cell(pc(change(bx, by)), strong)] };
  };
  return {
    id: 'tabela', title: 'Miary w skali logarytmicznej i po odwróceniu do sekund (w tym losowaniu)', columns: ['przed', 'po', 'zmiana'],
    rows: [
      rowLn('średnia logarytmów', b.mean, a.mean),
      rowLn('mediana logarytmów', b.median, a.median),
      rowLn('p95 logarytmów', b.p95, a.p95),
      rowBack('e do potęgi średniej logarytmów', b.mean, a.mean, true),
      rowBack('e do potęgi mediany logarytmów', b.median, a.median),
      rowBack('e do potęgi p95 logarytmów', b.p95, a.p95),
      { header: 'zwykła średnia w sekundach', cells: [cell(sec(pSek.stB.mean)), cell(sec(pSek.stA.mean)), cell(pc(change(pSek.stB.mean, pSek.stA.mean)))] },
    ],
  };
}

/** Krok 3: logarytm zamienia różnice w ilorazy. */
export function logTable(pLog: Prep, pSek: Prep): TableSpec {
  const b = pLog.stB;
  const a = pLog.stA;
  const bx = ginv('log', b.mean);
  const ax = ginv('log', a.mean);
  return {
    id: 'tabela', title: 'Dwa pytania o tę samą zmianę (w tym losowaniu)', columns: ['przed', 'po', 'zmiana'],
    rows: [
      { header: 'średnia logarytmów', cells: [cell(lg(b.mean)), cell(lg(a.mean)), cell(fmtSigned(a.mean - b.mean, 3))] },
      { header: 'e do potęgi średniej logarytmów (typowe ładowanie)', cells: [cell(sec(bx), true), cell(sec(ax), true), cell(pc(change(bx, ax)), true)] },
      { header: 'zwykła średnia (łączny czas czekania)', cells: [cell(sec(pSek.stB.mean)), cell(sec(pSek.stA.mean)), cell(pc(change(pSek.stB.mean, pSek.stA.mean)))] },
      { header: 'odchylenie logarytmów', cells: [cell(lg(b.sd)), cell(lg(a.sd)), cell(fmtSigned(a.sd - b.sd, 3))] },
    ],
  };
}

export const fmtRank = (x: number): string => fmtFixed(x, 3);

/** Krok 5: rangi. */
export function rangiTable(pRank: Prep, before: Float64Array, after: Float64Array): TableSpec {
  const b = pRank.stB;
  const a = pRank.stA;
  const { chance } = chanceFromRanks(before, after);
  return {
    id: 'tabela', title: 'Rangi: miejsca w szeregu wszystkich ładowań (w tym losowaniu)', columns: ['przed', 'po', 'zmiana'],
    rows: [
      { header: 'średnia ranga', cells: [cell(fmtRank(b.mean)), cell(fmtRank(a.mean)), cell(fmtSigned(a.mean - b.mean, 3))] },
      { header: 'mediana rang', cells: [cell(fmtRank(b.median)), cell(fmtRank(a.median)), cell(fmtSigned(a.median - b.median, 3))] },
      { header: 'odchylenie rang', cells: [cell(fmtRank(b.sd)), cell(fmtRank(a.sd)), cell(fmtSigned(a.sd - b.sd, 3))] },
      { header: 'szansa, że losowe po jest krótsze od losowego przed', cells: [cell('—'), cell('—'), cell(fmtPct(chance, 1), true)] },
    ],
  };
}

/** Krok 6: każda liczba odpowiada na inne pytanie (model + to samo z danych). */
export function answerTable(pSek: Prep, before: Float64Array, after: Float64Array, model: Model = modelDefault()): TableSpec {
  const { chance } = chanceFromRanks(before, after);
  const row = (header: string, pair: [number, number], data: [number, number], verdict: string, strong = false): TableSpec['rows'][number] => ({
    header, cells: [cell(sec(pair[0]), strong), cell(sec(pair[1]), strong), cell(pc(change(pair[0], pair[1])), strong), cell(pc(change(data[0], data[1]))), cell(verdict)],
  });
  const st = [pSek.stB, pSek.stA];
  return {
    id: 'tabela', title: 'Jedna zmiana, cztery pytania', columns: ['przed (model)', 'po (model)', 'zmiana (model)', 'zmiana w tym losowaniu', 'wniosek (model)'],
    rows: [
      row('łączny czas czekania (średnia)', model.mean, [st[0].mean, st[1].mean], 'gorzej'),
      row('typowe ładowanie (mediana)', model.median, [st[0].median, st[1].median], 'lepiej'),
      { header: 'jak często po wygrywa (szansa, że losowe po jest krótsze)', cells: [cell('—'), cell('—'), cell(fmtPct(model.chance, 1), true), cell(fmtPct(chance, 1)), cell('prawie remis')] },
      row('najgorsze ładowania (p95)', model.p95, [st[0].p95, st[1].p95], 'dużo gorzej'),
    ],
  };
}

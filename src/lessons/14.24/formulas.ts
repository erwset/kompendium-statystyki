/**
 * Żywe wzory słowne 14.24 (kroki, piaskownica, pułapki). Liczby w jednym działaniu są dobrane tak,
 * żeby działanie na pokazanych liczbach dawało pokazany wynik.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, plural } from '../../engine/format';
import type { FormulaTerm, LiveFormula } from '../../engine/types';
import { ARRIVAL, LIMIT_S, LOAD, MIN_S, SERVICE_RATE, SERVICE_S, expPower, qcalc, wallWaitS } from './model';
import { fmtSec, fmtShare } from './scene';

export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
/** Szansa czekania: zawsze cztery miejsca (tabele, odczyty, wzory). */
export const f4 = (x: number): string => fmtFixed(x, 4);
const rd = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;


export const loadFormula = (): LiveFormula => ({
  result: term('obciążenie', LOAD, fmtNum(LOAD, 1), 'obciazenie'),
  expr: [term('napływ (graczy na minutę)', ARRIVAL, fmtNum(ARRIVAL), 'naplyw'), '×', term('czas obsługi (minut)', SERVICE_S / 60, fmtNum(SERVICE_S / 60, 1), 'obsluga')],
  note: 'Czas obsługi zamieniamy z sekund na minuty, żeby jednostki się zgadzały.',
});

/** `fixed`: obciążenie z dwoma miejscami (suwaki piaskownicy i pułapek), inaczej bez zbędnych zer. */
export const utilFormula = (lam: number, c: number, mu: number = SERVICE_RATE, fixed = false): LiveFormula => {
  const a = qcalc(lam, c, mu);
  return { result: term('wykorzystanie', a.util, fmtPct(a.util), 'wykorzystanie'), expr: [term('obciążenie', a.load, fixed ? fmtFixed(a.load, 2) : fmtNum(a.load, 2)), '/', term('liczba serwerów', c, fmtInt(c))] };
};

export const wallFormula = (u: number): LiveFormula => ({
  result: term('średnie czekanie [s]', wallWaitS(u), fmtSec(wallWaitS(u)), 'czekanie'),
  expr: [term('czas obsługi [s]', SERVICE_S, fmtInt(SERVICE_S)), '×', term('wykorzystanie', u, fmtFixed(u, 2), 'wykorzystanie'), '/', '(', term('jeden', 1, '1'), '−', term('wykorzystanie', u, fmtFixed(u, 2), 'wykorzystanie'), ')'],
  note: 'Przy wykorzystaniu bliskim 100% mianownik zbliża się do zera, więc czekanie rośnie bez ograniczeń.',
});

/** szansa czekania > próg = szansa czekania × e^(−zapas mocy × próg); null, gdy kolejka rośnie bez końca. */
export function longWaitFormula(lam: number, c: number, mu: number = SERVICE_RATE, limitS: number = LIMIT_S): LiveFormula | null {
  const a = qcalc(lam, c, mu, limitS);
  if (!a.stable || a.pLong < 0.00005) return null;
  const f = Math.exp(-expPower(lam, c, mu, limitS)), p = rd(a.waitProb, 4) * rd(f, 4);
  return {
    result: term(`szansa czekania > ${fmtInt(limitS)} s`, a.pLong, fmtShare(p), 'ponad-cel'),
    expr: [term('szansa czekania', a.waitProb, f4(a.waitProb)), '×', term('e do potęgi (−zapas mocy × próg w minutach)', f, f4(f))],
    note: `Zapas mocy obsługi to ${c} × ${fmtNum(mu, 1)} − ${fmtNum(lam, 1)} = ${fmtNum(c * mu - lam, 1)} ${plural(c * mu - lam, 'wejście', 'wejścia', 'wejść', 'wejścia')} na minutę. Próg to ${fmtInt(limitS)} / ${MIN_S} minuty, więc wykładnik wynosi −${fmtFixed(expPower(lam, c, mu, limitS), 3)}.`,
  };
}

export const waitFormula = (lam: number, c: number): LiveFormula => {
  const a = qcalc(lam, c);
  return {
    result: term('średnie czekanie [s]', a.meanWaitS, fmtSec(a.meanWaitS), 'czekanie'),
    expr: [term('szansa czekania', a.waitProb, f4(a.waitProb)), '×', term('czas obsługi [s]', SERVICE_S, fmtInt(SERVICE_S)), '/', '(', term('liczba serwerów', c, fmtInt(c)), '×', '(', term('jeden', 1, '1'), '−', term('wykorzystanie', a.util, fmtFixed(a.util, 2)), ')', ')'],
  };
};

/**
 * Lekcja 7.3 — żywe wzory słowne wspólne dla kroków, piaskownicy i pułapek.
 * Pokazane składniki zawsze dają pokazany wynik (granica = iloczyn pokazanego mnożnika i pokazanego błędu).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { LiveFormula } from '../../engine/types';
import { ALPHA, SD, shown, type Fields } from './model';
import { msText, pctText } from './scene';

export const alphaText = (a: number): string => fmtFixed(a, a < 0.01 ? 3 : 2);

export function seFormula(n: number, sd: number = SD): LiveFormula {
  const s = shown(n, sd, ALPHA);
  return { result: { label: 'błąd standardowy różnicy', value: s.se, text: msText(s.se, 3), tag: 'blad' },
    expr: [{ label: 'odchylenie sesji', value: sd, text: fmtFixed(sd, 2) }, '× √(1 /', { label: 'sesje przed', value: n, text: fmtInt(n) }, '+ 1 /', { label: 'sesje po', value: n, text: fmtInt(n) }, ')'],
    note: 'W milisekundach: o tyle typowo różnica średnich odskakuje od prawdziwej różnicy.' };
}

export function thrFormula(n: number, alpha: number, sd: number = SD): LiveFormula {
  const s = shown(n, sd, alpha);
  return { result: { label: 'granica odrzucenia', value: s.thr, text: msText(s.thr), tag: 'granica' },
    expr: [{ label: `mnożnik dla poziomu ${alphaText(alpha)}`, value: s.crit, text: fmtNum(s.crit, 3) }, '×', { label: 'błąd standardowy różnicy', value: s.se, text: msText(s.se, 3), tag: 'blad' }],
    note: 'Wynik dalej od zera niż granica (w ms) = alarm.' };
}

export function faFormula(f: Fields): LiveFormula {
  const half = f.fa / 2;
  return { result: { label: 'szansa fałszywego alarmu', value: f.fa / 100, text: pctText(f.fa), tag: 'fa' },
    expr: [{ label: 'lewy ogon niebieskiego', value: half / 100, text: pctText(half), tag: 'fa' }, '+', { label: 'prawy ogon niebieskiego', value: half / 100, text: pctText(half), tag: 'fa' }],
    note: 'To poziom istotności — wybrany przez nas razem z granicą.' };
}

export function powerFormula(f: Fields): LiveFormula {
  return { result: { label: 'moc', value: f.power / 100, text: pctText(f.power), tag: 'moc' },
    expr: [{ label: 'pomarańczowe za lewą granicą', value: f.powerLeft / 100, text: pctText(f.powerLeft), tag: 'moc' }, '+', { label: 'pomarańczowe za prawą granicą', value: f.powerRight / 100, text: pctText(f.powerRight), tag: 'moc' }],
    note: 'Liczą się obie strony: przy efekcie bliskim zera prawa część też daje alarmy.' };
}

export function missFormula(f: Fields): LiveFormula {
  return { result: { label: 'szansa przeoczenia', value: f.miss / 100, text: pctText(f.miss), tag: 'przeoczenie' },
    expr: ['100% −', { label: 'moc', value: f.power / 100, text: pctText(f.power), tag: 'moc' }] };
}

/** Lekcja 13.4 — piaskownica: przeglądarka katalogu z filtrami. */
import { fmtInt } from '../../engine/format';
import type { Demo, Readout } from '../../engine/types';
import { CATALOG, FAMILIES, SYMPTOMS, lessonsOf, partOf, type Pitfall } from './model';
import { detailPanel, lessonLabel, mapScene } from './scene';

export const ALL = 'wszystkie', NONE = 'brak';
export const PARTS = Array.from({ length: 14 }, (_, i) => i);

export interface BrowserState { shown: readonly Pitfall[]; lit: ReadonlySet<string>; selected: Pitfall | null; clipped: boolean }

/** Karty po filtrach: rodzina, objaw (karty pasujące do objawu), część kompendium (lekcja-właściciel albo inna lekcja z tej części). */
export function browse(family: string, symptom: string, part: string, card: number): BrowserState {
  const sym = SYMPTOMS.find((s) => s.id === symptom);
  const shown = CATALOG.filter((p) => (family === ALL || p.family === family)
    && (!sym || sym.matches.includes(p.id))
    && (part === ALL || lessonsOf(p).some((l) => partOf(l) === Number(part))));
  const k = Math.min(Math.max(1, Math.round(card)), shown.length);
  return { shown, lit: new Set(sym ? sym.matches : []), selected: shown.length ? shown[k - 1] : null, clipped: card > shown.length };
}

export const sandbox: Demo<BrowserState> = {
  params: [
    { id: 'rodzina', label: 'Rodzina', kind: 'choice', default: ALL, options: [{ value: ALL, label: 'wszystkie' }, ...FAMILIES.map((f) => ({ value: f.id, label: `${f.id}. ${f.name}` }))] },
    { id: 'objaw', label: 'Objaw', kind: 'choice', default: NONE, options: [{ value: NONE, label: 'bez filtra' }, ...SYMPTOMS.map((s) => ({ value: s.id, label: s.text }))] },
    { id: 'czesc', label: 'Część kompendium', kind: 'choice', default: ALL, options: [{ value: ALL, label: 'wszystkie' }, ...PARTS.map((p) => ({ value: String(p), label: `część ${p}` }))] },
    { id: 'karta', label: 'Karta z listy', help: 'Numer karty wśród pasujących, licząc kolumnami od lewej.', kind: 'slider', default: 1, min: 1, max: CATALOG.length, step: 1, format: (v) => fmtInt(v) },
  ],
  init: (env) => browse(String(env.params.rodzina), String(env.params.objaw), String(env.params.czesc), Number(env.params.karta)),
  view: (s) => {
    const shownIds = new Set(s.shown.map((p) => p.id));
    return mapScene({ lit: s.lit, dim: new Set(CATALOG.filter((p) => !shownIds.has(p.id)).map((p) => p.id)), selected: s.selected?.id ?? null },
      s.selected ? [detailPanel(s.selected)] : [], s.shown.length ? 'Niebieska karta z obwódką: wybrana; szczegóły w panelu.' : 'Żadna karta nie pasuje do filtrów.');
  },
  readouts: (s) => {
    const out: Readout[] = [{ label: 'pasujące karty', text: `${fmtInt(s.shown.length)} z ${fmtInt(CATALOG.length)}`, strong: true }];
    if (s.selected) {
      out.push({ label: 'wybrana karta', text: `${s.selected.family}. ${s.selected.name}${s.clipped ? ' (suwak dalej niż lista: ostatnia karta)' : ''}` });
      out.push({ label: 'lekcja', text: lessonLabel(s.selected.owner) });
    }
    return out;
  },
  intro: 'Filtruj karty po rodzinie, objawie i części kompendium. Suwak „Karta z listy” wybiera kartę wśród pasujących; panel u dołu pokazuje kuszącą myśl, objaw, pytanie i lekcję, która błąd naprawia.',
};

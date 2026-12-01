/**
 * Lekcja 4.15 — piaskownica: zbiornik i trzy złe pomysły na wielu godzinach; histogram zachowań według numeru,
 * szanse dla wybranego numeru i akcja „jedno zgłoszenie" (ślad zbiornika krok po kroku).
 */
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, FormulaTerm, LiveFormula, Readout } from '../../engine/types';
import { reservoirSample } from '../../stats/generators';
import { HALF, K, N_HOUR, type Method, STREAM_LIVE, STREAM_SANDBOX, type Sim, binHi, binLo, binMean, endChance, entryChance, simulateCached } from './model';
import { sceneOf } from './scene';

/** Górna granica pracy jednej symulacji (zgłoszenia × godziny) — żeby przeliczenie zmieściło się w ok. 0,1 s. */
export const WORK_CAP = 1_000_000;

export interface SandboxState { method: Method; k: number; n: number; p: number; asked: number; hours: number; numer: number; sim: Sim; live: number }

const int = (v: unknown, lo: number, hi: number, d: number): number => Math.max(lo, Math.min(hi, Math.round(Number(v ?? d))));
const METHOD_LABEL: Record<Method, string> = { zbiornik: 'zbiornik', pierwsze: `pierwsze k`, kazdy: 'każde z szansą k / n_oczekiwane', polowa: 'nowe z szansą 1/2' };
/** Procent z dwoma miejscami; bardzo małe szanse jako „< 0,01%" (bez wartości liczbowej w odczycie). */
const pctText = (x: number): string => (x > 0 && x < 0.00005 ? '< 0,01%' : fmtPct(x, 2));

export function sandboxState(env: Env): SandboxState {
  const method = (['zbiornik', 'pierwsze', 'kazdy', 'polowa'] as const).find((m) => m === env.params.metoda) ?? 'zbiornik';
  const k = int(env.params.k, 1, 50, K), n = int(env.params.n, 10, 5000, N_HOUR), asked = int(env.params.powtorzenia, 100, 10_000, 1000);
  const nExp = int(env.params.nOcz, 10, 5000, N_HOUR), p = Math.min(1, k / nExp);
  const hours = Math.max(1, Math.min(asked, Math.floor(WORK_CAP / n)));
  return { method, k, n, p, asked, hours, numer: int(env.params.numer, 1, 5000, N_HOUR), sim: simulateCached(env, STREAM_SANDBOX, method, k, n, hours, p), live: 0 };
}

const numberOf = (s: SandboxState): number => Math.min(s.numer, s.n);
const term = (label: string, value: number, text: string): FormulaTerm => ({ label, value, text });

/** Ślad zbiornika dla pierwszych `live` zgłoszeń (ten sam strumień generatora przy każdym kliknięciu). */
function liveTrace(s: SandboxState, env: Env) {
  return reservoirSample(Array.from({ length: s.live }, (_, i) => i + 1), s.k, env.rng(STREAM_LIVE), true);
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'metoda', label: 'metoda', kind: 'choice', default: 'zbiornik', options: (['zbiornik', 'pierwsze', 'kazdy', 'polowa'] as const).map((m) => ({ value: m, label: METHOD_LABEL[m] })) },
    { id: 'k', label: 'pojemność k', kind: 'slider', default: K, min: 1, max: 50, step: 1, format: (v) => fmtInt(v) },
    { id: 'n', label: 'długość strumienia n', kind: 'slider', default: N_HOUR, min: 10, max: 5000, step: 10, scale: 'log', format: (v) => fmtInt(Math.round(v)) },
    { id: 'powtorzenia', label: 'liczba godzin (powtórzeń)', kind: 'slider', default: 1000, min: 100, max: 10_000, step: 100, scale: 'log', format: (v) => fmtInt(Math.round(v)) },
    { id: 'nOcz', label: 'n_oczekiwane (metoda „każde z szansą”)', kind: 'slider', default: N_HOUR, min: 10, max: 5000, step: 10, scale: 'log', format: (v) => fmtInt(Math.round(v)) },
    { id: 'numer', label: 'wybrany numer zgłoszenia', kind: 'slider', default: N_HOUR, min: 1, max: 5000, step: 1, scale: 'log', format: (v) => fmtInt(Math.round(v)) },
  ],
  init: sandboxState,
  view: (s, env) => {
    const nb = s.sim.binsAt[0].length, bins = s.sim.binsAt[0], means = bins.map((_, b) => binMean(bins, b, s.n));
    const fair = (s.hours * Math.min(s.k, s.n)) / s.n, yMax = Math.max(fair * 1.5, ...means) * 1.1;
    const overlays = s.live > 0 ? (() => {
      const tr = liveTrace(s, env), d = tr.decisions[tr.decisions.length - 1];
      const shown = tr.sample.slice(0, 12).map((v) => fmtInt(v)).join(', ') + (tr.sample.length > 12 ? ', …' : '');
      return [{ kind: 'table' as const, id: 'slad', title: `zbiornik krok po kroku (pojemność ${fmtInt(s.k)})`, columns: ['krok', 'wartość'], rows: [
        { header: 'zgłoszenie', cells: [{ text: fmtInt(d.item) }] },
        { header: 'szansa wejścia', cells: [{ text: d.draw < 0 ? 'wolne miejsce: 1' : `${fmtInt(s.k)} / ${fmtInt(d.item)} = ${fmtPct(d.chance, 1)}` }] },
        { header: 'wylosowano (od 1)', cells: [{ text: d.draw < 0 ? '—' : fmtInt(d.draw + 1) }] },
        { header: 'decyzja', cells: [{ text: d.slot < 0 ? 'jedzie dalej' : `przegródka ${d.slot + 1}`, strong: true }] },
        { header: 'w zbiorniku', cells: [{ text: shown }] },
      ] }];
    })() : undefined;
    return sceneOf({
      hist: {
        n: s.n, means, fair, fairText: `uczciwie: ${fmtNum(fair, 1)} na numer`, yMax, color: s.method === 'zbiornik' ? 'blue' : 'orange',
        binLabel: (b) => `${binLo(b, s.n) === binHi(b, s.n) ? `numer ${fmtInt(binLo(b, s.n))}` : `numery ${fmtInt(binLo(b, s.n))}–${fmtInt(binHi(b, s.n))}`}: średnio ${fmtFixed(binMean(bins, b, s.n), 1)} zachowania`,
      },
      overlays,
      caption: `${METHOD_LABEL[s.method]}: ${fmtInt(s.hours)} godzin po ${fmtInt(s.n)} zgłoszeń, ${nb === s.n ? 'słupek = jeden numer' : 'słupek = średnia z koszyka numerów'}. Kreska: liczba zachowań, gdyby każdy numer miał szansę k / n.`,
    });
  },
  readouts: (s) => {
    const i = numberOf(s), entry = s.method === 'zbiornik' ? entryChance(s.k, i) : s.method === 'kazdy' ? s.p : i <= s.k ? 1 : s.method === 'polowa' ? HALF : 0;
    const end = endChance(s.method, s.k, s.n, i, s.p), kept = s.sim.lastKept.length;
    const out: Readout[] = [
      { label: 'zachowane w ostatniej godzinie', text: fmtInt(kept), value: kept, strong: true, ...(kept > s.k ? { tag: 'obciazenie' } : {}) },
      { label: `szansa wejścia, numer ${fmtInt(i)}`, text: pctText(entry), ...(pctText(entry).startsWith('<') ? {} : { value: entry }) },
      { label: `szansa na końcu, numer ${fmtInt(i)}`, text: pctText(end), ...(pctText(end).startsWith('<') ? {} : { value: end }) },
      { label: `w symulacji numer ${fmtInt(i)} zachowany`, text: `${fmtInt(s.sim.counts[i - 1])} z ${fmtInt(s.hours)} godzin` },
    ];
    if (s.hours < s.asked) out.push({ label: 'policzone godziny', text: `${fmtInt(s.hours)} zamiast ${fmtInt(s.asked)} (limit czasu: zgłoszenia × godziny ≤ ${fmtInt(WORK_CAP)})` });
    if (s.numer > s.n) out.push({ label: 'wybrany numer', text: `przycięty do ${fmtInt(s.n)} (dłuższego strumienia nie ma)` });
    if (s.method === 'kazdy' && s.sim.lastKept.length > 0) out.push({ label: 'zachowane numery (ostatnia godzina)', text: fmtList(s.sim.lastKept.slice(0, 6).map((v) => fmtInt(v))) + (kept > 6 ? ' …' : '') });
    return out;
  },
  formulas: (s) => {
    const i = numberOf(s);
    const f: LiveFormula[] = [];
    if (s.method === 'zbiornik') {
      if (i > s.k) f.push({ result: term(`szansa wejścia, numer ${fmtInt(i)}`, s.k / i, fmtPct(s.k / i, 2)), expr: [term('pojemność', s.k, fmtInt(s.k)), '/', term('numer zgłoszenia', i, fmtInt(i))] });
      const ratio: Array<string | FormulaTerm> = [term('pojemność', s.k, fmtInt(s.k)), '/', term('liczba zgłoszeń', s.n, fmtInt(s.n))];
      f.push({ result: term('szansa na końcu (każdy numer)', Math.min(1, s.k / s.n), fmtPct(Math.min(1, s.k / s.n), 2)), ...(s.k >= s.n
        ? { expr: ['mniejsza z (1;', ...ratio, ')'], note: 'zbiornik mieści cały strumień: szansa 1' }
        : { expr: ratio }) });
    } else if (s.method === 'kazdy') {
      f.push({ result: term('średnio zachowanych', s.n * s.p, fmtFixed(s.n * s.p, 1)), expr: [term('liczba zgłoszeń', s.n, fmtInt(s.n)), '×', term('szansa każdego', s.p, fmtFixed(s.p, 4))], note: `pamięć: ${fmtInt(s.k)}` });
    } else if (s.method === 'polowa' && i > s.k) {
      const stay = 1 - HALF / s.k, end = endChance('polowa', s.k, s.n, i);
      if (end >= 0.00005) f.push({ result: term(`szansa na końcu, numer ${fmtInt(i)}`, end, fmtPct(end, 2)), expr: [term('szansa wejścia', HALF, fmtNum(HALF, 1)), '×', term(`przetrwanie: ${fmtNum(stay, 4)} do potęgi ${fmtInt(s.n - i)}`, stay ** (s.n - i), fmtFixed(stay ** (s.n - i), 4))] });
    }
    return f;
  },
  actions: [{
    id: 'jedno', label: 'jedno zgłoszenie (zbiornik)',
    run: (s) => (function* (): Generator<SandboxState, SandboxState, void> { return { ...s, live: Math.min(s.n, s.live + 1) }; })(),
  }],
  intro: 'Zmieniaj metodę i patrz na histogram: zbiornik daje płaski rząd słupków przy kresce, „pierwsze k” — jeden słupek na początku, „nowe z szansą 1/2” — szczyt na końcu. Przy metodzie „każde z szansą” zmieniaj n przy stałym n_oczekiwanym: liczba zachowanych przestaje się mieścić w pamięci. Przycisk „jedno zgłoszenie” przepuszcza przez zbiornik kolejne zgłoszenie i pokazuje decyzję.',
};

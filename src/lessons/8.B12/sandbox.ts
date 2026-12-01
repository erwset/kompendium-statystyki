/**
 * Lekcja 8.B12 — piaskownica: dowolna tabela 2 × 2 (do 60 sesji w grupie), strona testu, świat bez efektu;
 * odczyty: tabele o tych sumach, p Fishera, χ² z poprawką i bez, p Boschloo, najmniejsza liczebność oczekiwana,
 * odsetki, różnica z przedziałem, ryzyko względne; akcja „10 000 tasowań”.
 */
import { fmtCount, fmtInt, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import type { Alternative } from '../../stats/htest';
import { ALPHA, LEVEL, K_AFTER, K_BEFORE, MIN_EXPECTED, NULL_CHANCE, N_AFTER, N_BEFORE, RESAMPLES, STREAM_SANDBOX, allTables, boschlooP, chiP, effectOf, falseAlarms, fisher, minExpected, shuffleK, type Data } from './model';
import { MAX_MINIS, numOrDash, pctText, sandboxScene } from './scene';

const N_MAX = 60;
const CHUNK = 500;

interface SandboxState {
  data: Data;
  clipped: boolean;
  alt: Alternative;
  nullOn: boolean;
  /** liczba tasowań z k = rows[i].k */
  shuffles: number[] | null;
}

const pText = (p: number): string => (Number.isFinite(p) ? fmtP(p) : '—');

export const sandbox: Demo<SandboxState> = {
  intro: `Ustawienia domyślne to tabela z kroków. Zmieniaj liczby sesji i awarii: miniatury pokazują wszystkie tabele o tych sumach (do ${fmtInt(MAX_MINIS)}), słupki — ich szanse, a odczyty porównują Fishera z chi-kwadrat i testem Boschloo. Przełącz „świat bez efektu”, żeby zobaczyć, jak często Fisher naprawdę alarmuje przy tych liczebnościach. Przycisk „${fmtInt(RESAMPLES)} tasowań” sprawdza słupki losowaniem (pole „Ziarno” pod sceną zmienia tasowania).`,
  params: [
    { id: 'kB', label: 'awarie przed', kind: 'slider', default: K_BEFORE, min: 0, max: N_MAX, step: 1, format: (v) => fmtInt(v) },
    { id: 'nB', label: 'sesje przed', kind: 'slider', default: N_BEFORE, min: 2, max: N_MAX, step: 1, format: (v) => fmtInt(v) },
    { id: 'kA', label: 'awarie po', kind: 'slider', default: K_AFTER, min: 0, max: N_MAX, step: 1, format: (v) => fmtInt(v) },
    { id: 'nA', label: 'sesje po', kind: 'slider', default: N_AFTER, min: 2, max: N_MAX, step: 1, format: (v) => fmtInt(v) },
    { id: 'jedna', label: 'jednostronnie: po więcej awarii', kind: 'toggle', default: false },
    { id: 'swiat', label: 'świat bez efektu: rzeczywisty odsetek alarmów', kind: 'toggle', default: false },
  ],
  init: (env: Env) => {
    const p = env.params;
    const nB = Number(p.nB);
    const nA = Number(p.nA);
    const kB = Number(p.kB);
    const kA = Number(p.kA);
    return {
      data: { kBefore: Math.min(kB, nB), nBefore: nB, kAfter: Math.min(kA, nA), nAfter: nA },
      clipped: kB > nB || kA > nA,
      alt: p.jedna === true ? 'less' : 'two-sided',
      nullOn: p.swiat === true,
      shuffles: null,
    };
  },
  view: (s) => {
    const r = fisher(s.data, s.alt);
    return sandboxScene(s.data, r, s.alt, s.shuffles, s.shuffles ? 'Pomarańczowe kreski: udział tasowań z danym k — siadają na słupkach.' : 'Słupki: szansa każdej tabeli o tych sumach; akcent — ogon testu.');
  },
  readouts: (s) => {
    const d = s.data;
    const rows = allTables(d);
    const e = effectOf(d);
    const out: Readout[] = [];
    if (s.clipped) out.push({ label: 'uwaga', text: 'awarii nie może być więcej niż sesji — przycięte do liczby sesji' });
    const minE = minExpected(d);
    out.push(
      { label: 'tabele o tych sumach', text: fmtCount(rows.length, 'tabela', 'tabele', 'tabel') },
      { label: s.alt === 'less' ? 'p Fishera (jednostronnie)' : 'p Fishera (dwustronnie)', text: pText(fisher(d, s.alt).pValue), value: fisher(d, s.alt).pValue, tag: 'p', strong: true },
      { label: 'p chi-kwadrat bez poprawki', text: pText(chiP(d)) },
      { label: 'p chi-kwadrat z poprawką Yatesa', text: pText(chiP(d, true)) },
      { label: 'p Boschloo (dwustronnie)', text: pText(boschlooP(d)) },
      { label: minE < MIN_EXPECTED ? `najmniejsza liczebność oczekiwana — poniżej ${fmtInt(MIN_EXPECTED)}` : 'najmniejsza liczebność oczekiwana', text: numOrDash(minE, 2), value: minE },
      { label: 'odsetki awarii przed / po', text: `${fmtPct(e.shareBefore, 1)} / ${fmtPct(e.shareAfter, 1)}` },
      { label: `różnica po − przed (punkty procentowe), przedział ${fmtPct(LEVEL)}`, text: `${fmtSigned(100 * e.diff, 1)} (od ${fmtSigned(100 * e.lower, 1)} do ${fmtSigned(100 * e.upper, 1)})` },
      { label: 'ryzyko względne po / przed', text: numOrDash(e.rr, 2) },
    );
    if (s.nullOn) {
      const a = falseAlarms(s.alt === 'less' ? 'oneFixed' : 'fisher', d.nBefore, d.nAfter);
      out.push({ label: `rzeczywisty odsetek fałszywych alarmów Fishera (świat bez efektu, ${fmtPct(NULL_CHANCE)} awarii, obiecane ${fmtPct(ALPHA)})`, text: pctText(a), value: a, strong: true });
    }
    if (s.shuffles) {
      const n = s.shuffles.reduce((a, b) => a + b, 0);
      const tail = rows.reduce((acc, r, i) => acc + (s.alt === 'less' ? (r.k <= d.kBefore ? s.shuffles![i] : 0) : r.tail ? s.shuffles![i] : 0), 0);
      out.push({ label: `p z tasowań (${fmtInt(n)})`, text: fmtP((tail + 1) / (n + 1)), strong: true });
    }
    return out;
  },
  actions: [
    {
      id: 'tasowania',
      label: `${fmtInt(RESAMPLES)} tasowań`,
      run: function* (s, env) {
        const rows = allTables(s.data);
        const lo = rows[0].k;
        const rng = env.rng(STREAM_SANDBOX);
        const counts = rows.map(() => 0);
        for (let i = 0; i < RESAMPLES; i++) {
          counts[shuffleK(s.data, rng) - lo]++;
          if ((i + 1) % CHUNK === 0 && i + 1 < RESAMPLES) yield { ...s, shuffles: [...counts] };
        }
        return { ...s, shuffles: counts };
      },
      progress: (s) => (s.shuffles ? s.shuffles.reduce((a, b) => a + b, 0) / RESAMPLES : 0),
    },
  ],
};

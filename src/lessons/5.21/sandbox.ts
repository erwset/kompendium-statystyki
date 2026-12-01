/**
 * Piaskownica 5.21: metoda, procent, klucz skrótu, rozmiar bloku, metryka; akcja „losuj 200 razy”.
 * Przy ustawieniach domyślnych podpróbka jest ta sama co w krokach (ten sam generator metody).
 * W powtórzeniach skrót dostaje nową sól w każdym losowaniu (inaczej 200 razy wyszłoby to samo).
 */
import { NO_VALUE, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { mean, sd } from '../../stats/describe';
import { Rng, streamSeed } from '../../stats/rng';
import {
  DEFAULT_CONFIG, N_EVENTS, N_USERS, SALT, STREAM_SANDBOX, TABLE_BLOCK_SESSIONS, drawSubsample, fullValue, methodRng, subValue,
  type Draw, type DrawConfig, type KeyId, type MethodId, type MetricId, METRICS,
} from './model';
import { METRIC_TITLE, fmtMetric, fmtRatio, mainScene, metricRow } from './scene';

export const REPS = 200;
const RATES = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5];

export interface SandboxState {
  draw: Draw;
  metric: MetricId;
  /** Wyniki powtórzeń (podpróbka po przeskalowaniu); null — akcja nie była uruchomiona. Puste podpróbki pomijamy. */
  reps: number[] | null;
  done: number;
}

const configOf = (env: Env): DrawConfig => ({
  ...DEFAULT_CONFIG,
  method: env.params.metoda as MethodId,
  rate: Number(env.params.procent),
  key: env.params.klucz as KeyId,
  blockSessions: Number(env.params.blok),
});

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'metoda', label: 'Metoda', kind: 'choice', default: 'rand', options: [
      { value: 'rand', label: 'RAND() < p' }, { value: 'order', label: 'ORDER BY RAND() LIMIT' },
      { value: 'tablesample', label: 'TABLESAMPLE' }, { value: 'hash', label: 'skrót klucza' },
    ] },
    { id: 'procent', label: 'Procent tabeli', kind: 'slider', default: 0.01, values: RATES, min: RATES[0], max: RATES[RATES.length - 1], format: (v) => fmtPct(v, v < 0.01 ? 1 : 0) },
    { id: 'klucz', label: 'Klucz skrótu', help: 'Działa przy metodzie „skrót klucza”.', kind: 'choice', default: 'sesja', options: [
      { value: 'sesja', label: 'sesja' }, { value: 'gracz', label: 'gracz' }, { value: 'zdarzenie', label: 'zdarzenie' },
    ] },
    { id: 'blok', label: 'Sesji w bloku', help: 'Działa przy TABLESAMPLE.', kind: 'slider', default: TABLE_BLOCK_SESSIONS, min: 1, max: 200, step: 1, format: (v) => fmtInt(v) },
    { id: 'metryka', label: 'Metryka', kind: 'choice', default: 'unikalni', options: METRICS.map((m) => ({ value: m, label: METRIC_TITLE[m] })) },
  ],
  init: (env) => {
    const cfg = configOf(env);
    return { draw: drawSubsample(cfg, methodRng(env.seed, cfg.method)), metric: env.params.metryka as MetricId, reps: null, done: 0 };
  },
  view: (s, env) => mainScene({
    draw: s.draw,
    rows: METRICS.map((m) => metricRow(m, s.draw)),
    blockSessions: s.draw.method === 'tablesample' ? Number(env.params.blok) : null,
    caption: 'Stosunek = podpróbka / pełna tabela. Wybrana metryka jest wyróżniona.',
    emphasize: [`m-${s.metric}`, 'proba', 'metoda'],
  }),
  readouts: (s): Readout[] => {
    const m = s.metric;
    const full = fullValue(m);
    const sub = subValue(m, s.draw);
    const out: Readout[] = [
      { label: 'pełna tabela', text: fmtMetric(m, full), value: full },
      { label: 'z podpróbki (przeskalowana)', text: fmtMetric(m, sub), strong: true },
      { label: 'stosunek podpróbka / pełna', text: fmtRatio(sub === null ? null : sub / full) },
    ];
    if (s.reps === null) {
      out.push({ label: `rozrzut z ${fmtInt(REPS)} losowań`, text: `${NO_VALUE} (uruchom „losuj ${fmtInt(REPS)} razy”)` });
    } else if (s.reps.length < 2) {
      out.push({ label: `rozrzut z ${fmtInt(s.done)} losowań`, text: NO_VALUE });
    } else {
      out.push({ label: `średnio z ${fmtInt(s.done)} losowań`, text: fmtMetric(m, mean(s.reps)) });
      out.push({ label: `rozrzut z ${fmtInt(s.done)} losowań`, text: fmtMetric(m, sd(s.reps, 0)) });
      if (s.reps.length < s.done) out.push({ label: 'pustych podpróbek', text: fmtInt(s.done - s.reps.length) });
    }
    const all = s.draw.rowsRead >= N_EVENTS;
    out.push({ label: 'wierszy przeczytanych', text: `${fmtInt(s.draw.rowsRead)} z ${fmtInt(N_EVENTS)}${all ? ' (cała tabela)' : ` (${fmtNum((100 * s.draw.rowsRead) / N_EVENTS, 1)}%)`}` });
    return out;
  },
  actions: [{
    id: 'powtorz', label: `Losuj ${fmtInt(REPS)} razy`,
    *run(s, env) {
      const cfg = configOf(env);
      const reps: number[] = [];
      let done = 0;
      for (let i = 0; i < REPS; i++) {
        const d = drawSubsample({ ...cfg, salt: SALT + 1 + i }, new Rng(streamSeed(env.seed, 1000 + STREAM_SANDBOX * 1000 + i)), true);
        const v = subValue(s.metric, d);
        if (v !== null) reps.push(v);
        done++;
        if (done % 10 === 0 && done < REPS) yield { ...s, reps: [...reps], done };
      }
      return { ...s, reps, done };
    },
    progress: (s) => s.done / REPS,
  }],
  intro: `Wybierz metodę i metrykę, potem „Losuj ${fmtInt(REPS)} razy”: średnio z wielu losowań widać, czy metryka trafia w pełną tabelę, a rozrzut — jak bardzo skacze. ` +
    `Sprawdź: przy metodzie „skrót klucza” i kluczu „gracz” liczba unikalnych po przeskalowaniu wraca do ok. ${fmtInt(N_USERS)}, a najdłuższa sesja dalej nie działa. Przy skrócie każde powtórzenie dostaje nową sól.`,
};

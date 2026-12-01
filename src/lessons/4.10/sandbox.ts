/**
 * Lekcja 4.10 — piaskownica: trzy narzędzia na jednej scenie (wybór suwakiem „Narzędzie”).
 *   wychodzenie z zer — udział jedynek w paczkach po 624 wyniki dla trzech stanów startowych (liczone na żywo, do 500 paczek),
 *   atak — ile kolejnych wyników trzeba zaobserwować, żeby przewidzieć następne dziesięć,
 *   wygładzanie — wygładzenie słowa albo odwrócenie wygładzania, krok po kroku na lampkach.
 */
import { fmtInt } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec } from '../../engine/types';
import {
  DEFAULT_SEED_MT, DEMO_WORD, FIRST_RESULTS, LIVE_BATCHES, PREDICTED, START_KINDS, WORDS, attack, hex, ones, startKey, temperTrace, untemper, warmRun,
  type Attack, type StartKind, type WarmRun,
} from './model';
import { TEMPER_NAMES, attackScene, resultsText, shareText, temperScene, warmScene, type Note } from './scene';

export const START_LABELS: Record<StartKind, string> = { ziarno: 'z ziarna', lampka: 'jedna lampka', dziesiec: '10 słów z ziarna, reszta zer' };
const UNDO_NAMES = ['podany wynik', 'cofamy krok 4 (przesunięcie w prawo)', 'cofamy krok 3 (przesunięcie w lewo, maska)', 'cofamy krok 2 (przesunięcie w lewo, maska)', 'cofamy krok 1: odtworzone słowo stanu'];

type Tool = 'rozgrzewka' | 'atak' | 'wygladzanie';
type D =
  | { tool: 'rozgrzewka'; start: StartKind; paczka: number; run: WarmRun }
  | { tool: 'atak'; k: number; atk: Attack }
  | { tool: 'wygladzanie'; back: boolean; stages: number[] };

const str = (env: Env, id: string): string => String(env.params[id]);
const num = (env: Env, id: string): number => Number(env.params[id]);

function init(env: Env): D {
  const tool = str(env, 'narzedzie') as Tool;
  if (tool === 'atak') {
    const k = num(env, 'wyniki');
    return { tool, k, atk: attack(num(env, 'ziarno'), k) };
  }
  if (tool === 'wygladzanie') {
    const x = num(env, 'slowo');
    const back = str(env, 'kierunek') === 'odwroc';
    return { tool, back, stages: back ? temperTrace(untemper(x)).stages.slice().reverse() : temperTrace(x).stages };
  }
  const start = str(env, 'start') as StartKind;
  const paczka = num(env, 'paczka');
  return { tool, start, paczka, run: warmRun(startKey(start, num(env, 'ziarno')), LIVE_BATCHES, [paczka]) };
}

function view(d: D): SceneSpec {
  if (d.tool === 'atak') {
    const { k, atk } = d;
    return attackScene({
      wide: true, hexLabels: true, observed: k, known: (j) => k - WORDS + j >= 0, knownCount: atk.known, recovered: atk.recovered, actual: atk.actual, predicted: atk.predicted,
      shown: PREDICTED, full: k >= WORDS, info: true,
      caption: k >= WORDS ? 'Stan odtworzony: przewidziane identyfikatory zgadzają się z prawdziwymi.' : 'Stan niepełny: brakuje słów, więc przewidywanie zawodzi.',
    });
  }
  if (d.tool === 'wygladzanie') {
    return temperScene({
      words: d.stages, names: d.back ? UNDO_NAMES : TEMPER_NAMES,
      caption: d.back ? 'Odwrócenie wygładzania: cztery kroki w odwrotnej kolejności.' : 'Pomarańczowa obwódka: lampki zmienione w danym kroku.',
    });
  }
  const { run, paczka, start } = d;
  const notes: Note[] = [
    { text: `start: ${START_LABELS[start]}`, style: 'title' },
    { text: `paczka ${fmtInt(paczka)}: ${shareText(run.shares[paczka])}`, style: 'value', color: 'accent' },
    { text: `po ${fmtInt(FIRST_RESULTS)} wynikach: ${shareText(run.firstShare)}`, style: 'normal' },
  ];
  return warmScene({
    wide: true, xMax: LIVE_BATCHES, shares: run.shares, upto: paczka, pops: run.snaps.get(paczka)!, color: start === 'ziarno' ? 'blue' : 'orange',
    levels: [{ pct: 50, label: '50%' }], notes, xTitle: `numer paczki (każda to ${resultsText(WORDS)})`,
    caption: 'Krzywa: udział jedynek w kolejnych paczkach; tablica pokazuje stan w wybranej paczce.',
  });
}

function readouts(d: D): Readout[] {
  if (d.tool === 'atak') {
    return [
      { label: 'zaobserwowane wyniki', text: fmtInt(d.k), value: d.k },
      { label: 'stan', text: d.k >= WORDS ? 'odtworzony' : 'niepełny', strong: true },
      { label: 'przewidziane poprawnie', text: `${d.atk.hits} z ${PREDICTED}`, strong: true },
    ];
  }
  if (d.tool === 'wygladzanie') {
    const first = d.stages[0];
    const last = d.stages[4];
    return [
      { label: d.back ? 'podany wynik' : 'słowo stanu', text: hex(first) },
      { label: d.back ? 'odtworzone słowo stanu' : 'wynik po wygładzeniu', text: hex(last), strong: true },
      { label: 'zapalone lampki', text: `${ones(first)} → ${ones(last)}` },
    ];
  }
  return [
    { label: 'numer paczki', text: fmtInt(d.paczka), value: d.paczka },
    { label: 'udział jedynek w tej paczce', text: shareText(d.run.shares[d.paczka]), value: d.run.shares[d.paczka], strong: true },
    { label: `po ${fmtInt(FIRST_RESULTS)} wynikach`, text: shareText(d.run.firstShare), value: d.run.firstShare },
  ];
}

export const sandbox: Demo<D> = {
  params: [
    { id: 'narzedzie', label: 'Narzędzie', kind: 'choice', default: 'rozgrzewka', options: [{ value: 'rozgrzewka', label: 'wychodzenie z zer' }, { value: 'atak', label: 'atak' }, { value: 'wygladzanie', label: 'wygładzanie słowa' }] },
    { id: 'ziarno', label: 'Ziarno generatora', kind: 'slider', default: DEFAULT_SEED_MT, min: 0, max: 4294967295, step: 1, format: (v) => fmtInt(v) },
    { id: 'start', label: 'Stan startowy', kind: 'choice', default: 'lampka', options: START_KINDS.map((value) => ({ value, label: START_LABELS[value] })) },
    { id: 'paczka', label: 'Numer paczki do odczytu', kind: 'slider', default: 201, min: 1, max: LIVE_BATCHES, step: 1, format: (v) => fmtInt(v) },
    { id: 'wyniki', label: 'Ile kolejnych wyników zaobserwowano', kind: 'slider', default: WORDS, min: 1, max: 700, step: 1, format: (v) => fmtInt(v) },
    { id: 'slowo', label: 'Słowo (liczba 32-bitowa)', kind: 'slider', default: DEMO_WORD, min: 0, max: 4294967295, step: 1, format: (v) => hex(v) },
    { id: 'kierunek', label: 'Kierunek', kind: 'choice', default: 'wygladz', options: [{ value: 'wygladz', label: 'wygładź' }, { value: 'odwroc', label: 'odwróć wygładzanie' }] },
  ],
  init, view, readouts,
  intro: `Wybierz narzędzie. „Wychodzenie z zer” liczy na żywo do ${fmtInt(LIVE_BATCHES)} paczek: ustaw stan startowy, ziarno (ma znaczenie dla stanów z ziarna) i numer paczki do odczytu. „Atak” pokazuje, ile kolejnych wyników trzeba zaobserwować, żeby przewidzieć następne ${PREDICTED}; sprawdź wartości tuż przed ${fmtInt(WORDS)} i po. „Wygładzanie słowa” wygładza liczbę z suwaka albo odwraca wygładzanie, krok po kroku na lampkach. Ziarno generatora ustawiasz suwakiem „Ziarno generatora”; pole „Ziarno” pod sceną niczego tu nie zmienia.`,
};

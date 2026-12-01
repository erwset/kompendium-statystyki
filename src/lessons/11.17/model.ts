import type { Env } from '../../engine/types';

// Lekcja 11.17 — stałe i czysta arytmetyka. Ziarno zmienia tylko ułożenie klocków; liczby pochodzą z wcześniejszych lekcji
// (źródło przy każdej stałej), a łączenie dowodów to rachunek klocków z 2.7.

export const STEP_ORDER = ['zdania', 'skala', 'kryteria', 'laczenie', 'zalezne', 'piec-czesci', 'przepisanie', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
export const DEFAULT_SEED_X = 1117;

// ── trzy analizy z raportu ──
/** (A) build 1.6 w Arenie: przerwany szereg z rytmem tygodnia (11.7), teczka sprawdzianów (11.14). */
export const A = {
  build: '1.6', effect: -1.2, lo: -1.8, hi: -0.6, checks: 5,
  naive: -1.82,        // naiwne przed/po (11.2): 20,31 − 18,49
  pFake: 0.037,        // wartość p z testu fałszywych dat (11.14)
  weeks: 3,            // tygodnie po wdrożeniu
} as const;
/** (B) cienie: porównanie obserwacyjne (gracze sami wybierają), efekt z 11.16. */
export const B = { diffMin: 3.45, p: 0.03, pStrong: 0.0001, ivMin: -2 } as const;
/** (C) dźwięk przestrzenny: losowy przydział 50/50. */
export const C = { diff: 0.05, lo: -0.4, hi: 0.5 } as const;

// ── skala pewności ──
export const RUNGS = ['zgodne', 'sugeruje', 'wykazano'] as const;
export type Rung = (typeof RUNGS)[number];
export const RUNG_TEXT: Record<Rung, string> = { zgodne: '„zgodne z”', sugeruje: '„sugeruje”', wykazano: '„wykazano”' };
/** Szczebel podpowiadany według listy pytań (piaskownica, krok 2). */
export function rungOf(random: boolean, replacement: boolean, checks: boolean): Rung {
  if (random) return 'wykazano';
  return replacement && checks ? 'sugeruje' : 'zgodne';
}

// ── kryteria Bradforda Hilla dla (A) ──
export type CritStatus = 'ok' | 'brak' | 'przeczy';
export const NOISE_MS = 0.4, TUNNEL_MS = -0.6, GPU_PCT = 0.3, PRE_LO = -1.0, PRE_HI = -1.5, ANALOG_MS = -0.8, ANALOG_BUILD = '1.4';
export const CRITERIA: ReadonlyArray<{ id: string; name: string; status: CritStatus }> = [
  { id: 'sila', name: 'siła', status: 'ok' },
  { id: 'spojnosc', name: 'spójność', status: 'ok' },
  { id: 'swoistosc', name: 'swoistość', status: 'ok' },
  { id: 'kolejnosc', name: 'kolejność w czasie', status: 'ok' },
  { id: 'gradient', name: 'gradient', status: 'brak' },
  { id: 'mechanizm', name: 'mechanizm', status: 'ok' },
  { id: 'zgodnosc', name: 'zgodność z inną wiedzą', status: 'ok' },
  { id: 'eksperyment', name: 'eksperyment', status: 'brak' },
  { id: 'analogia', name: 'analogia', status: 'ok' },
];
export const critCount = (st: CritStatus): number => CRITERIA.filter((c) => c.status === st).length;

// ── łączenie dowodów (klocki jak w 2.7) ──
export const TOTAL = 1000, PRIOR_WORK = 400, STREAM_LAYOUT = 1;
const LAYOUT_CACHE = new Map<number, readonly number[]>();
/** Ułożenie klocków na siatce (jedyne, co zależy od ziarna): wdrożenie i stoi na polu slots[i]. Liczby się nie zmieniają. */
export function layoutOf(env: Env): readonly number[] {
  let slots = LAYOUT_CACHE.get(env.seed);
  if (!slots) {
    slots = Object.freeze(env.rng(STREAM_LAYOUT).shuffle(Array.from({ length: TOTAL }, (_, i) => i)));
    LAYOUT_CACHE.set(env.seed, slots);
  }
  return slots;
}
export interface Check { name: string; sens: number; fa: number }
/**
 * Czułość i fałszywe alarmy to oceny (założenie). Dla porównania: w symulacji A/A z 11.7 przedział bez poprawki mylił się
 * w 22% szeregów, a z poprawką na autokorelację w 9%, więc 0,2 to ostrożna ocena.
 * Sprawdzian 3 to test fałszywej daty, który dla buildu 1.6 przeszedł (11.7/11.14); dawka–efekt jest niedostępna.
 */
export const AA_NO_FIX = 0.22, AA_FIX = 0.09;
export const CHECKS: readonly Check[] = [
  { name: 'przerwany szereg istotny', sens: 0.9, fa: 0.2 },
  { name: 'grupa placebo bez skoku', sens: 0.9, fa: 0.5 },
  { name: 'test fałszywej daty', sens: 0.75, fa: 0.25 },
];
export interface Stage { work: number; not: number }
/** Klocki po kolejnych sprawdzianach; `round` — całe klocki (tryb klocków), inaczej dokładnie. */
export function stages(prior: number, checks: readonly Check[], round = true): Stage[] {
  const r = (x: number): number => (round ? Math.round(x) : x);
  const out: Stage[] = [{ work: r(prior), not: r(TOTAL - prior) }];
  for (const c of checks) {
    const last = out[out.length - 1];
    out.push({ work: r(last.work * c.sens), not: r(last.not * c.fa) });
  }
  return out;
}
export const share = (s: Stage): number => s.work / (s.work + s.not);
/** Sprawdzian zależny: przechodzi zawsze, gdy przeszedł poprzedni — przy działającym i niedziałającym buildzie. */
export const REPEAT: Check = { name: 'drugi test fałszywej daty', sens: 1, fa: 1 };
export const LESSON_STAGES = stages(PRIOR_WORK, CHECKS);
export const FINAL = LESSON_STAGES[LESSON_STAGES.length - 1];

/** Typowa pomyłka z predykcji: „słabe dowody dają słaby wynik” (60–75%). */
export const WEAK_RANGE: readonly [number, number] = [60, 75];
export function guessVerdict(g: number, truthPct: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - truthPct);
  if (d <= 2) return 'trafione';
  if (g >= WEAK_RANGE[0] && g <= WEAK_RANGE[1]) return 'daleko';
  return d <= 8 ? 'blisko' : 'daleko';
}

// ── pułapka 2: dwa identyczne sprawdziany ──
export const TWIN: Check = { name: 'sprawdzian bliźniaczy', sens: 0.9, fa: 0.2 };

// ── zadanie 4: scenariusze do dobrania szczebla (ms; p bez jednostki) i próg istotności ──
export const SCEN = { a: { eff: -0.4, lo: -0.6, hi: -0.2 }, b: { eff: -0.9, lo: -1.4, hi: -0.4 }, c: { p: 0.002 } } as const;
export const ALPHA = 0.05;

// ── zadanie liczbowe ──
export const TASK_PRIOR = 300;
export const TASK_CHECKS: readonly Check[] = [{ name: 'A', sens: 0.8, fa: 0.2 }, { name: 'B', sens: 0.9, fa: 0.3 }];

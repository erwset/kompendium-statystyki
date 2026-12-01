/**
 * Czysta logika zakładki „Kroki" (bez DOM): które ustawienia suwaków obowiązują na danej pozycji,
 * gdzie predykcja blokuje przejście, dokąd wolno skoczyć kropką i ile czekać przy odtwarzaniu.
 * Widok (stepsView.ts) tylko to wywołuje — dzięki temu da się to przetestować w Node.
 *
 * Pozycje 0…n: 0 = pytanie lekcji, k = stan po kroku k (jak w stepperze).
 */
import type { Dyn, Env, Lesson, Params, PredictAnswer } from './types';
import { defaultParams, makeEnv, normalizeParams } from './env';
import { richToPlain } from './rich';

type LessonPart = Pick<Lesson, 'params' | 'steps'>;

/**
 * Ustawienia obowiązujące na pozycji i: wartości domyślne, a ustawione przez użytkownika tylko dla
 * suwaków, które krok i udostępnia (Step.controls). Pozostałe kroki zawsze opisują ustawienia domyślne.
 */
export function paramsAt(lesson: LessonPart, userParams: Params, i: number): Params {
  const p: Params = defaultParams(lesson.params);
  if (i >= 1) {
    for (const id of lesson.steps[i - 1]?.controls ?? []) if (id in userParams) p[id] = userParams[id];
  }
  return normalizeParams(lesson.params, p);
}

/** Środowisko pozycji i. */
export function envAt(
  lesson: LessonPart,
  seed: number,
  userParams: Params,
  answers: Record<string, PredictAnswer>,
  i: number,
): Env {
  return makeEnv(seed, paramsAt(lesson, userParams, i), answers);
}

/** Klucz środowiska: równe klucze = ten sam stan kroków (ziarno, ustawienia, odpowiedzi). */
export function envKey(env: Env): string {
  return JSON.stringify([env.seed, env.params, env.answers]);
}

/** Czy wejście na pozycję i wymaga najpierw odpowiedzi na predykcję kroku i. */
export function needsAnswer(lesson: LessonPart, answers: Record<string, PredictAnswer>, i: number): boolean {
  const p = i >= 1 ? lesson.steps[i - 1]?.predict : undefined;
  return !!p && !(p.id in answers);
}

/**
 * Czy z pozycji `index` wolno skoczyć kropką na pozycję i: wstecz zawsze; naprzód tylko do pozycji
 * już odwiedzonych (`visited` = najdalsza) i bez przeskakiwania pytania-predykcji bez odpowiedzi.
 */
export function reachable(
  lesson: LessonPart,
  answers: Record<string, PredictAnswer>,
  index: number,
  visited: number,
  i: number,
): boolean {
  if (i <= index) return true;
  if (i > visited) return false;
  for (let k = index + 1; k <= i; k++) if (needsAnswer(lesson, answers, k)) return false;
  return true;
}

/**
 * Pozycja, której stan dostaje `reveal` predykcji kroku steps[k] (k liczone od 0): zwykle k + 1 (stan po
 * tym kroku), a przy `predict.revealAt` — pozycja po wskazanym kroku. Nieznane id → k + 1.
 */
export function predictRevealPosition(lesson: Pick<Lesson, 'steps'>, k: number): number {
  const at = lesson.steps[k]?.predict?.revealAt;
  const i = at === undefined ? -1 : lesson.steps.findIndex((s) => s.id === at);
  return i >= k ? i + 1 : k + 1;
}

/** Najkrótsza przerwa na przeczytanie karty przy odtwarzaniu (sekundy przy prędkości ×1). */
export const READ_PAUSE_MIN = 2.2;
/** Najdłuższa przerwa — dłuższą kartę lepiej zatrzymać i doczytać. */
export const READ_PAUSE_MAX = 45;
/** Sekundy na słowo: ok. 200 słów na minutę. */
export const SECONDS_PER_WORD = 0.3;

/** Ile słów ma tekst karty (po zdjęciu znakowania). */
export function wordCount(texts: string[]): number {
  return texts
    .map((t) => richToPlain(t))
    .join(' ')
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** Przerwa na przeczytanie karty (sekundy przy prędkości ×1): ok. 0,3 s na słowo, w granicach 2,2…45 s. */
export function readingPause(texts: string[]): number {
  return Math.min(READ_PAUSE_MAX, Math.max(READ_PAUSE_MIN, wordCount(texts) * SECONDS_PER_WORD));
}

/** Wartość stała albo wyliczona ze stanu. */
export function resolveDyn<S, T>(value: Dyn<S, T>, state: S, env: Env): T {
  return typeof value === 'function' ? (value as (s: S, e: Env) => T)(state, env) : value;
}

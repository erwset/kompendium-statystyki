/**
 * Kroki lekcji: naprzód, wstecz, skok do dowolnej pozycji.
 *
 * Pozycje 0…count:
 *   0 = stan po setup (ekran z pytaniem, przed pierwszym krokiem),
 *   k = stan po wykonaniu steps[k−1].
 *
 * Krok wstecz niczego nie „odwraca": stan pozycji i to zawsze setup + kroki 1…i policzone po kolei.
 * Ponieważ kroki są czystymi funkcjami, a env.rng(strumień) zawsze zaczyna od nowa, wyniki można
 * pamiętać — pamięć jest kasowana przy każdej zmianie środowiska (ziarno, suwaki).
 */
import type { Env, Lesson } from './types';

export interface Stepper<S> {
  /** Liczba kroków lekcji (ostatnia pozycja). */
  readonly count: number;
  /** Bieżąca pozycja 0…count. */
  readonly index: number;
  /** Stan na bieżącej pozycji. */
  readonly state: S;
  /** Stan na pozycji i — zawsze równy przeliczeniu od początku. Pozycja spoza 0…count → RangeError. */
  stateAt(i: number): S;
  /** Krok naprzód; null, gdy to już koniec. `prev` — stan sprzed kroku (do animacji). */
  next(): { prev: S; state: S; index: number } | null;
  /** Krok wstecz; null na pozycji 0. */
  back(): { state: S; index: number } | null;
  /** Skok do pozycji i (przycinanej do 0…count). */
  goTo(i: number): S;
  /** Zmiana ziarna lub suwaków: przelicza wszystko od początku do bieżącej pozycji. */
  setEnv(env: Env): S;
}

export function createStepper<S>(lesson: Pick<Lesson<S>, 'setup' | 'steps'>, env: Env): Stepper<S> {
  const steps = lesson.steps;
  const count = steps.length;
  let currentEnv = env;
  let index = 0;
  /** states[i] = stan na pozycji i; wypełniane po kolei, w miarę potrzeb. */
  let states: S[] = [];

  function compute(i: number): S {
    if (!Number.isInteger(i) || i < 0 || i > count) {
      throw new RangeError(`stepper: pozycja ${i} poza zakresem 0…${count}`);
    }
    if (states.length === 0) states.push(lesson.setup(currentEnv));
    while (states.length <= i) {
      const k = states.length; // liczymy stan pozycji k = wynik kroku steps[k−1]
      states.push(steps[k - 1].apply(states[k - 1], currentEnv));
    }
    return states[i];
  }

  function clampIndex(i: number): number {
    if (!Number.isFinite(i)) return 0;
    return Math.min(count, Math.max(0, Math.round(i)));
  }

  return {
    get count() {
      return count;
    },
    get index() {
      return index;
    },
    get state() {
      return compute(index);
    },
    stateAt: compute,
    next() {
      if (index >= count) return null;
      const prev = compute(index);
      const state = compute(index + 1); // najpierw policz — jeśli krok rzuci wyjątek, pozycja się nie zmieni
      index += 1;
      return { prev, state, index };
    },
    back() {
      if (index <= 0) return null;
      const state = compute(index - 1);
      index -= 1;
      return { state, index };
    },
    goTo(i: number) {
      const target = clampIndex(i);
      const state = compute(target);
      index = target;
      return state;
    },
    setEnv(next: Env) {
      currentEnv = next;
      states = [];
      return compute(index);
    },
  };
}

import { describe, expect, it } from 'vitest';
import { makeEnv } from '../../src/engine/env';
import { createStepper } from '../../src/engine/stepper';
import type { Env, Lesson } from '../../src/engine/types';

interface S {
  log: string[];
  draws: number[];
}

/** Licznik wywołań — żeby sprawdzić, co stepper pamięta, a co liczy od nowa. */
function makeLesson(): { lesson: Pick<Lesson<S>, 'setup' | 'steps'>; calls: { setup: number; apply: number[] } } {
  const calls = { setup: 0, apply: [0, 0, 0] };
  const step = (k: number) => ({
    id: `k${k}`,
    title: `Krok ${k}`,
    what: 'co',
    why: 'po co',
    apply(state: S, env: Env): S {
      calls.apply[k - 1] += 1;
      // losowość ze strumienia o numerze kroku + ustawienie suwaka
      const draw = env.rng(k).int(0, 999) + Number(env.params.dodaj ?? 0);
      return { log: [...state.log, `k${k}`], draws: [...state.draws, draw] };
    },
  });
  return {
    calls,
    lesson: {
      setup(env) {
        calls.setup += 1;
        return { log: ['start'], draws: [env.rng(0).int(0, 999)] };
      },
      steps: [step(1), step(2), step(3)],
    },
  };
}

/** Przeliczenie od zera, bez steppera. */
function fromScratch(env: Env, upTo: number): S {
  const { lesson } = makeLesson();
  let state = lesson.setup(env);
  for (let i = 0; i < upTo; i++) state = lesson.steps[i].apply(state, env);
  return state;
}

describe('createStepper', () => {
  it('startuje na pozycji 0 ze stanem po setup', () => {
    const { lesson } = makeLesson();
    const env = makeEnv(1, {});
    const stepper = createStepper(lesson, env);
    expect(stepper.count).toBe(3);
    expect(stepper.index).toBe(0);
    expect(stepper.state).toEqual(fromScratch(env, 0));
    expect(stepper.state.log).toEqual(['start']);
  });

  it('next przechodzi krok i oddaje stan przed i po', () => {
    const { lesson } = makeLesson();
    const env = makeEnv(1, {});
    const stepper = createStepper(lesson, env);
    const moved = stepper.next();
    expect(moved).not.toBeNull();
    expect(moved!.index).toBe(1);
    expect(moved!.prev).toEqual(fromScratch(env, 0));
    expect(moved!.state).toEqual(fromScratch(env, 1));
    expect(stepper.index).toBe(1);
    expect(stepper.state).toBe(moved!.state);
  });

  it('na końcu next zwraca null i nie zmienia pozycji', () => {
    const { lesson } = makeLesson();
    const stepper = createStepper(lesson, makeEnv(1, {}));
    stepper.next();
    stepper.next();
    stepper.next();
    expect(stepper.index).toBe(3);
    expect(stepper.next()).toBeNull();
    expect(stepper.index).toBe(3);
    expect(stepper.state.log).toEqual(['start', 'k1', 'k2', 'k3']);
  });

  it('back cofa o krok, a na pozycji 0 zwraca null', () => {
    const { lesson } = makeLesson();
    const env = makeEnv(1, {});
    const stepper = createStepper(lesson, env);
    expect(stepper.back()).toBeNull();
    stepper.next();
    stepper.next();
    const moved = stepper.back();
    expect(moved).toEqual({ state: fromScratch(env, 1), index: 1 });
    expect(stepper.index).toBe(1);
    expect(stepper.back()!.index).toBe(0);
    expect(stepper.back()).toBeNull();
  });

  it('naprzód–wstecz–naprzód daje identyczne stany', () => {
    const { lesson } = makeLesson();
    const stepper = createStepper(lesson, makeEnv(5, {}));
    const forward = [stepper.state, stepper.next()!.state, stepper.next()!.state, stepper.next()!.state];
    const backward = [stepper.back()!.state, stepper.back()!.state, stepper.back()!.state];
    expect(backward).toEqual([forward[2], forward[1], forward[0]]);
    const again = [stepper.next()!.state, stepper.next()!.state, stepper.next()!.state];
    expect(again).toEqual(forward.slice(1));
  });

  it('stateAt(i) jest równe przeliczeniu od zera i nie rusza pozycji', () => {
    const { lesson } = makeLesson();
    const env = makeEnv(9, { dodaj: 1000 });
    const stepper = createStepper(lesson, env);
    for (let i = 0; i <= 3; i++) expect(stepper.stateAt(i)).toEqual(fromScratch(env, i));
    expect(stepper.index).toBe(0);
    stepper.goTo(2);
    for (let i = 3; i >= 0; i--) expect(stepper.stateAt(i)).toEqual(fromScratch(env, i));
    expect(stepper.index).toBe(2);
  });

  it('stateAt poza zakresem zgłasza błąd', () => {
    const { lesson } = makeLesson();
    const stepper = createStepper(lesson, makeEnv(1, {}));
    expect(() => stepper.stateAt(-1)).toThrow(RangeError);
    expect(() => stepper.stateAt(4)).toThrow(RangeError);
    expect(() => stepper.stateAt(1.5)).toThrow(RangeError);
    expect(() => stepper.stateAt(NaN)).toThrow(RangeError);
  });

  it('goTo skacze w obie strony i przycina pozycję do zakresu', () => {
    const { lesson } = makeLesson();
    const env = makeEnv(1, {});
    const stepper = createStepper(lesson, env);
    expect(stepper.goTo(3)).toEqual(fromScratch(env, 3));
    expect(stepper.index).toBe(3);
    expect(stepper.goTo(1)).toEqual(fromScratch(env, 1));
    expect(stepper.index).toBe(1);
    stepper.goTo(99);
    expect(stepper.index).toBe(3);
    stepper.goTo(-5);
    expect(stepper.index).toBe(0);
    stepper.goTo(NaN);
    expect(stepper.index).toBe(0);
  });

  it('pamięta policzone stany — cofanie nie liczy kroków drugi raz', () => {
    const { lesson, calls } = makeLesson();
    const stepper = createStepper(lesson, makeEnv(1, {}));
    stepper.goTo(3);
    stepper.back();
    stepper.back();
    stepper.next();
    stepper.stateAt(0);
    expect(calls).toEqual({ setup: 1, apply: [1, 1, 1] });
  });

  it('niczego nie liczy na zapas', () => {
    const { lesson, calls } = makeLesson();
    const stepper = createStepper(lesson, makeEnv(1, {}));
    expect(calls).toEqual({ setup: 0, apply: [0, 0, 0] });
    stepper.next();
    expect(calls).toEqual({ setup: 1, apply: [1, 0, 0] });
  });

  it('setEnv przelicza od zera do bieżącej pozycji i unieważnia pamięć', () => {
    const { lesson, calls } = makeLesson();
    const env1 = makeEnv(1, {});
    const env2 = makeEnv(2, { dodaj: 5000 });
    const stepper = createStepper(lesson, env1);
    stepper.goTo(2);
    const before = stepper.state;

    const after = stepper.setEnv(env2);
    expect(stepper.index).toBe(2);
    expect(after).toEqual(fromScratch(env2, 2));
    expect(after).not.toEqual(before);
    expect(stepper.state).toBe(after);
    expect(calls).toEqual({ setup: 2, apply: [2, 2, 0] });
    for (let i = 0; i <= 3; i++) expect(stepper.stateAt(i)).toEqual(fromScratch(env2, i));

    // powrót do pierwszego środowiska odtwarza pierwotne stany
    expect(stepper.setEnv(env1)).toEqual(before);
  });

  it('to samo ziarno daje ten sam przebieg, inne — inny', () => {
    const run = (seed: number): S => createStepper(makeLesson().lesson, makeEnv(seed, {})).goTo(3);
    expect(run(1)).toEqual(run(1));
    expect(run(1).draws).not.toEqual(run(2).draws);
  });

  it('odpowiedzi na predykcje w env nie zmieniają stanu', () => {
    const plain = createStepper(makeLesson().lesson, makeEnv(1, {})).goTo(3);
    const withAnswers = createStepper(makeLesson().lesson, makeEnv(1, {}, { p1: 42 })).goTo(3);
    expect(withAnswers).toEqual(plain);
  });

  it('wyjątek w kroku nie przesuwa pozycji', () => {
    const { lesson } = makeLesson();
    const broken = {
      ...lesson,
      steps: [
        lesson.steps[0],
        {
          ...lesson.steps[1],
          apply(): S {
            throw new Error('bum');
          },
        },
      ],
    };
    const stepper = createStepper(broken, makeEnv(1, {}));
    stepper.next();
    expect(() => stepper.next()).toThrow('bum');
    expect(stepper.index).toBe(1);
    expect(stepper.state.log).toEqual(['start', 'k1']);
  });

  it('lekcja bez kroków ma tylko pozycję 0', () => {
    const stepper = createStepper({ setup: () => 'stan', steps: [] }, makeEnv(1, {}));
    expect(stepper.count).toBe(0);
    expect(stepper.state).toBe('stan');
    expect(stepper.next()).toBeNull();
    expect(stepper.back()).toBeNull();
  });
});

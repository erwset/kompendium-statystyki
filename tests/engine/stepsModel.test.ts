import { describe, expect, it } from 'vitest';
import { makeEnv } from '../../src/engine/env';
import { createStepper } from '../../src/engine/stepper';
import {
  READ_PAUSE_MAX,
  READ_PAUSE_MIN,
  envAt,
  envKey,
  needsAnswer,
  paramsAt,
  predictRevealPosition,
  reachable,
  readingPause,
  wordCount,
} from '../../src/engine/stepsModel';
import type { Env, Lesson, ParamDef, PredictAnswer, PredictTask, Params, Step } from '../../src/engine/types';
import { Rng } from '../../src/stats/rng';

interface S {
  draws: number[];
}

const PARAMS: ParamDef[] = [
  { id: 'dodaj', label: 'Dodaj', kind: 'slider', default: 0, min: 0, max: 10, step: 1 },
  { id: 'tryb', label: 'Tryb', kind: 'toggle', default: false },
];

const predict: PredictTask = {
  id: 'p2',
  kind: 'predykcja',
  title: 'Ile wyjdzie?',
  prompt: 'Zgadnij.',
  hints: ['a', 'b', 'c'],
  explanation: 'Bo tak.',
  input: { type: 'number', min: 0, max: 2000 },
  reveal: () => ({ truthText: '1', verdict: 'trafione', comment: 'ok' }),
  samples: { correct: 1, wrong: 2 },
};

function step(k: number, extra: Partial<Step<S>> = {}): Step<S> {
  return {
    id: `k${k}`,
    title: `Krok ${k}`,
    what: 'co',
    why: 'po co',
    apply(state: S, env: Env): S {
      // losowanie zależne od ziarna, ustawienia suwaka, przełącznika i odpowiedzi na predykcję
      const answer = env.answers[predict.id];
      const draw =
        env.rng(k).int(0, 999) + Number(env.params.dodaj) * 1000 + (env.params.tryb ? 50_000 : 0) + (typeof answer === 'number' ? 0.5 : 0);
      return { draws: [...state.draws, draw] };
    },
    ...extra,
  };
}

const lesson: Pick<Lesson<S>, 'params' | 'steps' | 'setup'> = {
  params: PARAMS,
  setup: (env) => ({ draws: [env.rng(0).int(0, 999)] }),
  steps: [step(1), step(2, { controls: ['dodaj'], predict }), step(3), step(4, { controls: ['dodaj', 'tryb'] })],
};
const COUNT = lesson.steps.length;

function fromScratch(env: Env, upTo: number): S {
  let s = lesson.setup(env);
  for (let i = 0; i < upTo; i++) s = lesson.steps[i].apply(s, env);
  return s;
}

describe('paramsAt — suwak działa tylko w krokach, które go udostępniają', () => {
  it('pytanie i kroki bez controls mają wartości domyślne', () => {
    const user: Params = { dodaj: 5, tryb: true };
    expect(paramsAt(lesson, user, 0)).toEqual({ dodaj: 0, tryb: false });
    expect(paramsAt(lesson, user, 1)).toEqual({ dodaj: 0, tryb: false });
    expect(paramsAt(lesson, user, 3)).toEqual({ dodaj: 0, tryb: false });
  });

  it('krok z controls bierze tylko swoje suwaki', () => {
    const user: Params = { dodaj: 5, tryb: true };
    expect(paramsAt(lesson, user, 2)).toEqual({ dodaj: 5, tryb: false }); // tryb nie jest w controls kroku 2
    expect(paramsAt(lesson, user, 4)).toEqual({ dodaj: 5, tryb: true });
  });

  it('wartości są sprowadzane do dozwolonych (zakres, krok)', () => {
    expect(paramsAt(lesson, { dodaj: 99 }, 2).dodaj).toBe(10);
    expect(paramsAt(lesson, { dodaj: 2.6 }, 2).dodaj).toBe(3);
  });

  it('suwak ustawiony w kroku 2 nie zmienia stanu kroku 3', () => {
    const user: Params = { dodaj: 7 };
    const at3 = fromScratch(envAt(lesson, 1, user, {}, 3), 3);
    expect(at3).toEqual(fromScratch(envAt(lesson, 1, {}, {}, 3), 3));
    const at2 = fromScratch(envAt(lesson, 1, user, {}, 2), 2);
    expect(at2.draws[2]).toBeGreaterThanOrEqual(7000);
  });
});

describe('needsAnswer i reachable — predykcja blokuje przejście', () => {
  it('pozycja z predykcją bez odpowiedzi wymaga odpowiedzi', () => {
    expect(needsAnswer(lesson, {}, 0)).toBe(false);
    expect(needsAnswer(lesson, {}, 1)).toBe(false);
    expect(needsAnswer(lesson, {}, 2)).toBe(true);
    expect(needsAnswer(lesson, { p2: 3 }, 2)).toBe(false);
  });

  it('kropką nie da się przeskoczyć predykcji bez odpowiedzi, nawet do odwiedzonych kroków', () => {
    for (let i = 0; i <= 1; i++) expect(reachable(lesson, {}, 1, COUNT, i)).toBe(true);
    for (let i = 2; i <= COUNT; i++) expect(reachable(lesson, {}, 1, COUNT, i), `pozycja ${i}`).toBe(false);
    for (let i = 0; i <= COUNT; i++) expect(reachable(lesson, { p2: 3 }, 1, COUNT, i)).toBe(true);
  });

  it('naprzód tylko do pozycji już odwiedzonych; wstecz zawsze', () => {
    expect(reachable(lesson, { p2: 1 }, 3, 3, 4)).toBe(false);
    expect(reachable(lesson, { p2: 1 }, 3, 3, 0)).toBe(true);
    expect(reachable(lesson, { p2: 1 }, 0, 3, 3)).toBe(true);
  });
});

describe('envKey', () => {
  it('różni się przy innym ziarnie, ustawieniu albo odpowiedzi', () => {
    const base = envKey(makeEnv(1, { a: 1 }, {}));
    expect(envKey(makeEnv(1, { a: 1 }, {}))).toBe(base);
    expect(envKey(makeEnv(2, { a: 1 }, {}))).not.toBe(base);
    expect(envKey(makeEnv(1, { a: 2 }, {}))).not.toBe(base);
    expect(envKey(makeEnv(1, { a: 1 }, { p: 3 }))).not.toBe(base);
  });
});

describe('symulacja zakładki „Kroki”: stan zawsze równy przeliczeniu od zera', () => {
  it('200 losowych akcji (dalej, wstecz, skok, ziarno, suwak, odpowiedź) na kilku ciągach', () => {
    for (let run = 0; run < 5; run++) {
      const pick = new Rng(run, 77);
      let seed = 1;
      const user: Params = {};
      const answers: Record<string, PredictAnswer> = {};
      let index = 0;
      let visited = 0;
      let env = envAt(lesson, seed, user, answers, 0);
      let key = envKey(env);
      const stepper = createStepper(lesson, env);
      // to samo co syncEnv w stepsView: nowe środowisko tylko, gdy klucz się zmienił
      const sync = (i: number): void => {
        const next = envAt(lesson, seed, user, answers, i);
        const k = envKey(next);
        if (k === key) return;
        env = next;
        key = k;
        stepper.setEnv(next);
      };

      for (let a = 0; a < 200; a++) {
        const action = pick.int(0, 5);
        if (action === 0) {
          // „Dalej” (albo odpowiedź na predykcję, jeśli blokuje)
          if (index < COUNT) {
            if (needsAnswer(lesson, answers, index + 1)) {
              answers[lesson.steps[index].predict!.id] = pick.int(0, 2000);
            }
            sync(index + 1);
            const r = stepper.next()!;
            expect(r.prev, 'stan przed krokiem').toEqual(fromScratch(env, index));
            index = r.index;
            visited = Math.max(visited, index);
          }
        } else if (action === 1) {
          // „Wstecz”
          if (index > 0) {
            stepper.goTo(index - 1);
            index = stepper.index;
            sync(index);
          }
        } else if (action === 2) {
          // kropka
          const target = pick.int(0, COUNT);
          if (reachable(lesson, answers, index, visited, target)) {
            stepper.goTo(target);
            index = stepper.index;
            sync(index);
          }
        } else if (action === 3) {
          // nowe ziarno
          seed = pick.int(1, 999_999);
          sync(index);
        } else if (action === 4) {
          // suwak — tylko w kroku, który go udostępnia
          const controls = index >= 1 ? lesson.steps[index - 1].controls ?? [] : [];
          if (controls.length > 0) {
            const id = controls[pick.int(0, controls.length - 1)];
            user[id] = id === 'tryb' ? pick.bool(0.5) : pick.int(0, 10);
            sync(index);
          }
        } else {
          // „Przywróć wartości domyślne”
          for (const id of Object.keys(user)) delete user[id];
          sync(index);
        }
        const fresh = envAt(lesson, seed, user, answers, index);
        expect(envKey(env), `ciąg ${run}, akcja ${a}: środowisko pozycji`).toBe(envKey(fresh));
        expect(stepper.state, `ciąg ${run}, akcja ${a}: stan pozycji ${index}`).toEqual(fromScratch(fresh, index));
      }
    }
  });
});

describe('readingPause — przerwa na przeczytanie karty przy odtwarzaniu', () => {
  it('liczy słowa bez znakowania i bez samych znaków przestankowych', () => {
    expect(wordCount(['**Pogrubione** słowo i [[termin|tekst]] — tak', '`kod` 1,5'])).toBe(7);
  });

  it('ok. 0,3 s na słowo, w granicach minimum i maksimum', () => {
    expect(readingPause(['krótko'])).toBe(READ_PAUSE_MIN);
    const words = (n: number): string => Array.from({ length: n }, () => 'słowo').join(' ');
    expect(readingPause([words(100)])).toBeCloseTo(30, 9);
    expect(readingPause([words(60), words(40)])).toBeCloseTo(30, 9);
    expect(readingPause([words(1000)])).toBe(READ_PAUSE_MAX);
  });
});

describe('predictRevealPosition — predykcja z wynikiem odłożonym (revealAt)', () => {
  it('bez revealAt: stan po kroku z predykcją; z revealAt: stan po wskazanym kroku', () => {
    expect(predictRevealPosition(lesson, 1)).toBe(2);
    const deferred = { ...lesson, steps: lesson.steps.map((s) => (s.predict ? { ...s, predict: { ...s.predict, revealAt: 'k4' } } : s)) };
    expect(predictRevealPosition(deferred, 1)).toBe(4);
    const backwards = { ...lesson, steps: lesson.steps.map((s) => (s.predict ? { ...s, predict: { ...s.predict, revealAt: 'k1' } } : s)) };
    expect(predictRevealPosition(backwards, 1)).toBe(2); // wcześniejszy krok się nie liczy (validate to zgłasza)
  });
});

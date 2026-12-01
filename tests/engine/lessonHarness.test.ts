/**
 * Test testu: czy pomocnik testu dymnego naprawdę wyłapuje naruszenia kontraktu lekcji.
 * Każdy przypadek psuje lekcję-atrapę w jeden sposób i oczekuje, że odpowiednia kontrola zgłosi błąd.
 */
import { describe, expect, it } from 'vitest';
import type { Demo, Env, Lesson, Step } from '../../src/engine/types';
import { Rng } from '../../src/stats/rng';
import miniLesson from '../fixtures/miniLesson';
import type { MiniState } from '../fixtures/miniLesson';
import {
  checkBackAndForth,
  checkDemo,
  checkDemoActions,
  checkDeterminism,
  checkLessonStatic,
  checkLessonSteps,
  checkLessonTasks,
  checkPredictionsDoNotChangeState,
  checkStepPredictions,
  checkTask,
  deepFreeze,
  demoVariants,
  lessonDemos,
  lessonSeeds,
  paramExtremes,
  runSteps,
} from './lessonHarness';

type Mini = Lesson<MiniState>;
const mini = miniLesson as Mini;

/** Lekcja-atrapa z podmienionym krokiem k (liczonym od 0). */
function withStep(k: number, change: (step: Step<MiniState>) => Step<MiniState>): Mini {
  return { ...mini, steps: mini.steps.map((s, i) => (i === k ? change(s) : s)) };
}

describe('deepFreeze', () => {
  it('zamraża w głąb, pomijając tablice typowane', () => {
    const state = { a: { b: [1, 2, { c: 3 }] }, typed: new Float64Array([1, 2]), n: 5, s: 'x', nil: null };
    const frozen = deepFreeze(state);
    expect(frozen).toBe(state);
    expect(Object.isFrozen(state)).toBe(true);
    expect(Object.isFrozen(state.a.b)).toBe(true);
    expect(Object.isFrozen(state.a.b[2])).toBe(true);
    expect(() => (state.a.b as number[]).push(4)).toThrow(TypeError);
    expect(() => ((state as { n: number }).n = 6)).toThrow(TypeError);
    expect(Object.isFrozen(state.typed)).toBe(false);
  });

  it('znosi cykle i wartości proste', () => {
    const a: { self?: unknown } = {};
    a.self = a;
    expect(() => deepFreeze(a)).not.toThrow();
    expect(deepFreeze(5)).toBe(5);
    expect(deepFreeze(undefined)).toBeUndefined();
    expect(deepFreeze(null)).toBeNull();
  });
});

describe('warianty ustawień', () => {
  it('suwak: minimum i maksimum; lista: każda opcja; przełącznik: obie wartości', () => {
    expect(paramExtremes({ id: 'a', label: 'a', kind: 'slider', default: 3, min: 1, max: 9 })).toEqual([1, 9]);
    expect(paramExtremes({ id: 'a', label: 'a', kind: 'slider', default: 100, values: [1000, 10, 100] })).toEqual([10, 1000]);
    expect(paramExtremes({ id: 'a', label: 'a', kind: 'toggle', default: true })).toEqual([false, true]);
    expect(
      paramExtremes({
        id: 'a',
        label: 'a',
        kind: 'choice',
        default: 'x',
        options: [
          { value: 'x', label: 'X' },
          { value: 'y', label: 'Y' },
          { value: 'z', label: 'Z' },
        ],
      }),
    ).toEqual(['x', 'y', 'z']);
  });

  it('każdy parametr zmieniany osobno, reszta na wartościach domyślnych', () => {
    const variants = demoVariants(mini.sandbox);
    expect(variants.map((v) => v.label)).toEqual([
      'wartości domyślne',
      'szansa = 0.05',
      'szansa = 0.95',
      'wejscia = 10',
      'wejscia = 1000',
      'serie = true',
      'widok = tabela',
    ]);
    expect(variants[4].params).toEqual({ szansa: 0.3, wejscia: 1000, serie: false, widok: 'wieze' });
  });

  it('zbiera sceny z piaskownicy, pułapek i zadań bez powtórek', () => {
    expect(lessonDemos(mini as Lesson).map((d) => d.where)).toEqual(['piaskownica', 'pułapka mala-proba']);
    expect(lessonSeeds(mini)).toEqual([1, 2, 12345]);
    expect(lessonSeeds({ defaultSeed: 2 })).toEqual([2, 12345]);
  });
});

describe('lekcja-atrapa przechodzi wszystkie kontrole', () => {
  it('bez zastrzeżeń', () => {
    expect(() => {
      checkLessonStatic(mini as Lesson);
      checkLessonSteps(mini, 1);
      checkBackAndForth(mini, 1);
      checkDeterminism(mini);
      checkStepPredictions(mini);
      checkPredictionsDoNotChangeState(mini, 1);
      checkDemo(mini.sandbox, 'piaskownica', [1, 2]);
      checkDemoActions(mini.sandbox, 'piaskownica', 1);
      checkLessonTasks(mini as Lesson);
    }).not.toThrow();
  });

  it('runSteps oddaje stany i obrazy wszystkich pozycji', () => {
    const run = runSteps(mini, 1);
    expect(run.states.map((s) => s.outcomes.length)).toEqual([0, 10, 100, 1000]);
    expect(run.views).toHaveLength(4);
    expect(Object.isFrozen(run.states[2])).toBe(true);
  });
});

describe('kroki: wyłapywane naruszenia', () => {
  it('zmiana stanu w miejscu (zwykły obiekt)', () => {
    const broken = withStep(1, (s) => ({
      ...s,
      apply(state, env) {
        (state as { chance: number }).chance = 0.9; // zamiast zwrócić nowy obiekt
        return s.apply(state, env);
      },
    }));
    expect(() => checkLessonSteps(broken, 1)).toThrow(TypeError);
    expect(() => checkBackAndForth(broken, 1)).toThrow(TypeError);
  });

  it('zmiana tablicy typowanej w miejscu', () => {
    const broken = withStep(1, (s) => ({
      ...s,
      apply(state, env) {
        state.outcomes.fill(1); // psuje stan poprzedniej pozycji
        return s.apply(state, env);
      },
    }));
    expect(() => runSteps(broken, 1)).toThrow(/zmieniony w miejscu/);
  });

  it('zmiana stanu w view', () => {
    const broken: Mini = {
      ...mini,
      view(state, env) {
        (state as { chance: number }).chance += 1;
        return mini.view(state, env);
      },
    };
    expect(() => checkLessonSteps(broken, 1)).toThrow(TypeError);
  });

  it('losowość spoza env.rng (wynik zależy od liczby wywołań)', () => {
    let hidden = 0;
    const broken = withStep(0, (s) => ({
      ...s,
      apply(state, env) {
        hidden += 1;
        return { ...s.apply(state, env), chance: state.chance + hidden * 1e-6 };
      },
    }));
    expect(() => checkDeterminism(broken)).toThrow(/drugi przebieg dał inne stany/);
    expect(() => checkBackAndForth(broken, 1)).toThrow();
  });

  it('lekcja, która nie zależy od ziarna', () => {
    // środowisko, którego generator ignoruje ziarno — jak lekcja z „zaszytą" losowością
    const fixedEnv = (env: Env): Env => ({ ...env, rng: (stream: number = 0) => new Rng(777, stream) });
    const broken: Mini = {
      ...mini,
      steps: mini.steps.map((s) => ({ ...s, apply: (state, env) => s.apply(state, fixedEnv(env)) })),
    };
    expect(() => checkDeterminism(broken)).toThrow(/losowość nie zależy od ziarna/);
  });

  it('NaN w obrazie', () => {
    const broken: Mini = {
      ...mini,
      view(state, env) {
        const spec = mini.view(state, env);
        return { ...spec, camera: { ...spec.camera, position: [0, NaN, 20] } };
      },
    };
    expect(() => checkLessonSteps(broken, 1)).toThrow(/problemy z obrazem/);
  });

  it('NaN we wzorze i tekst niezgodny z wartością', () => {
    const nan = withStep(0, (s) => ({
      ...s,
      formulas: (state, env) => s.formulas!(state, env).map((f) => ({ ...f, result: { ...f.result, value: NaN } })),
    }));
    expect(() => checkLessonSteps(nan, 1)).toThrow(/nie jest skończoną liczbą/);

    const mismatch = withStep(0, (s) => ({
      ...s,
      formulas: (state, env) => s.formulas!(state, env).map((f) => ({ ...f, result: { ...f.result, text: '0,99' } })),
    }));
    expect(() => checkLessonSteps(mismatch, 1)).toThrow(/tekst i liczba się rozjechały/);
  });

  it('pusty albo zepsuty tekst kroku', () => {
    expect(() => checkLessonSteps(withStep(0, (s) => ({ ...s, why: () => '  ' })), 1)).toThrow(/pusty tekst/);
    expect(() => checkLessonSteps(withStep(0, (s) => ({ ...s, what: () => `częstość ${NaN}` })), 1)).toThrow(
      /nieudane formatowanie/,
    );
    expect(() => checkLessonSteps({ ...mini, question: () => '' }, 1)).toThrow(/pytanie/);
  });

  it('zepsuta klatka animacji', () => {
    const broken = withStep(1, (s) => ({
      ...s,
      animate: {
        duration: 1,
        frame(prev, next, t, env) {
          const spec = s.animate!.frame(prev, next, t, env);
          return t === 0.5 ? { ...spec, actors: [...spec.actors, spec.actors[0]] } : spec;
        },
      },
    }));
    expect(() => checkLessonSteps(broken, 1)).toThrow(/animacja t = 0.5/);
  });

  it('odpowiedź na predykcję wpływająca na stan', () => {
    const broken = withStep(1, (s) => ({
      ...s,
      apply(state, env) {
        const next = s.apply(state, env);
        return typeof env.answers['mini-p1'] === 'number' ? { ...next, chance: 0.99 } : next;
      },
    }));
    expect(() => checkPredictionsDoNotChangeState(broken, 1)).toThrow(/zmieniła stan/);
  });

  it('predykcja z błędną próbką wzorcową', () => {
    const broken = withStep(1, (s) => ({ ...s, predict: { ...s.predict!, samples: { correct: 90, wrong: 30 } } }));
    expect(() => checkStepPredictions(broken)).toThrow(/powinno być trafione/);
  });

  it('kontrola statyczna', () => {
    expect(() => checkLessonStatic({ ...mini, steps: [] } as Lesson)).toThrow(/kontrola statyczna/);
  });
});

describe('sceny sterowane suwakami: wyłapywane naruszenia', () => {
  const sandbox = mini.sandbox as Demo<MiniState>;

  it('błąd tylko na wartości skrajnej suwaka', () => {
    const broken: Demo<MiniState> = {
      ...sandbox,
      readouts(state, env) {
        const base = sandbox.readouts!(state, env);
        // dzielenie przez zero ujawnia się dopiero na maksimum suwaka szansy
        return env.params.szansa === 0.95 ? [...base, { label: 'iloraz', text: 'NaN', value: NaN }] : base;
      },
    };
    expect(() => checkDemo(broken, 'piaskownica')).toThrow(/szansa = 0.95/);
  });

  it('błąd tylko dla jednej opcji listy i tylko przy włączonym przełączniku', () => {
    const view =
      (id: string, value: unknown): Demo<MiniState>['view'] =>
      (state, env) => {
        const spec = sandbox.view(state, env);
        return env.params[id] === value ? { ...spec, caption: 'undefined' } : spec;
      };
    expect(() => checkDemo({ ...sandbox, view: view('widok', 'tabela') }, 'piaskownica')).toThrow(/widok = tabela/);
    expect(() => checkDemo({ ...sandbox, view: view('serie', true) }, 'piaskownica')).toThrow(/serie = true/);
  });

  it('init zależne od czegoś poza środowiskiem', () => {
    let hidden = 0;
    const broken: Demo<MiniState> = {
      ...sandbox,
      init(env) {
        hidden += 1;
        return { ...sandbox.init(env), chance: 0.3 + hidden * 1e-6 };
      },
    };
    expect(() => checkDemo(broken, 'piaskownica')).toThrow(/drugie init dało inny stan/);
  });

  it('zmiana stanu w miejscu przez view piaskownicy', () => {
    const broken: Demo<MiniState> = {
      ...sandbox,
      view(state, env) {
        (state as { chance: number }).chance = 1;
        return sandbox.view(state, env);
      },
    };
    expect(() => checkDemo(broken, 'piaskownica')).toThrow(TypeError);
  });

  it('akcja z niepoprawnym stanem pośrednim', () => {
    const broken: Demo<MiniState> = {
      ...sandbox,
      actions: [
        {
          id: 'zepsuta',
          label: 'Zepsuta',
          *run(state) {
            yield state;
            yield { ...state, chance: NaN };
            return state;
          },
        },
      ],
    };
    expect(() => checkDemoActions(broken, 'piaskownica')).toThrow(/akcja zepsuta, stan pośredni 2/);
  });

  it('akcja, która nigdy się nie kończy', () => {
    const broken: Demo<MiniState> = {
      ...sandbox,
      actions: [
        {
          id: 'bez-konca',
          label: 'Bez końca',
          *run(state) {
            for (;;) yield state;
          },
        },
      ],
    };
    expect(() => checkDemoActions(broken, 'piaskownica', 1, 500)).toThrow(/akcja nie dobiega końca/);
  });

  it('akcja bez stanu końcowego', () => {
    const broken: Demo<MiniState> = {
      ...sandbox,
      actions: [
        {
          id: 'pusta',
          label: 'Pusta',
          // eslint-disable-next-line require-yield
          *run() {
            return undefined as unknown as MiniState;
          },
        },
      ],
    };
    expect(() => checkDemoActions(broken, 'piaskownica')).toThrow(/nie zwróciła stanu końcowego/);
  });

  it('akcja zmieniająca stan wyjściowy w miejscu', () => {
    const broken: Demo<MiniState> = {
      ...sandbox,
      actions: [
        {
          id: 'psuj',
          label: 'Psuj',
          // eslint-disable-next-line require-yield
          *run(state) {
            (state as { chance: number }).chance = 0;
            return state;
          },
        },
      ],
    };
    expect(() => checkDemoActions(broken, 'piaskownica')).toThrow(TypeError);
  });
});

describe('zadania: wyłapywane naruszenia', () => {
  const byId = (id: string) => mini.tasks.find((t) => t.id === id)!;

  it('próbka „poprawna", która nie jest poprawna', () => {
    const numeric = byId('mini-z1');
    if (numeric.kind !== 'liczbowe') throw new Error('zły rodzaj');
    expect(() => checkTask({ ...numeric, samples: { correct: '0,5', wrong: '0,18' } })).toThrow(/powinno być zaliczone/);
    expect(() => checkTask({ ...numeric, samples: { correct: '0,3', wrong: '30%' } })).toThrow(/nie powinno być zaliczone/);
  });

  it('manipulacja: ustawienia wzorcowe nie spełniają warunku', () => {
    const manipulation = byId('mini-z4');
    if (manipulation.kind !== 'manipulacja') throw new Error('zły rodzaj');
    expect(() => checkTask({ ...manipulation, samples: { correct: { wejscia: 4 }, wrong: { wejscia: 4 } } })).toThrow(
      /powinny spełniać warunek/,
    );
    expect(() => checkTask({ ...manipulation, samples: { correct: { wejscia: 200 }, wrong: { wejscia: 200 } } })).toThrow(
      /nie powinny spełniać warunek/,
    );
  });

  it('predykcja: próbki zamienione miejscami', () => {
    const predict = byId('mini-z3');
    if (predict.kind !== 'predykcja') throw new Error('zły rodzaj');
    expect(() => checkTask({ ...predict, samples: { correct: 'tak', wrong: 'nie' } })).toThrow(/powinno być trafione/);
  });

  it('błąd w etapie studium', () => {
    const study = byId('mini-z8');
    if (study.kind !== 'studium') throw new Error('zły rodzaj');
    const stage = study.stages[1];
    if (stage.kind !== 'wybor') throw new Error('zły rodzaj');
    const broken = { ...study, stages: [study.stages[0], { ...stage, samples: { correct: ['pon'], wrong: ['tydz'] } }] };
    expect(() => checkTask(broken)).toThrow(/zadanie mini-z8b/);
  });

  it('pusta podpowiedź', () => {
    const order = byId('mini-z5');
    expect(() => checkTask({ ...order, hints: ['a', '', 'c'] })).toThrow(/podpowiedź 2/);
  });
});

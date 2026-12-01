import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SEED,
  defaultParams,
  makeEnv,
  nextSeed,
  normalizeParam,
  normalizeParams,
  sanitizeSeed,
} from '../../src/engine/env';
import type { ParamDef } from '../../src/engine/types';
import { Rng } from '../../src/stats/rng';

const slider: ParamDef = { id: 'szansa', label: 'Szansa', kind: 'slider', default: 0.3, min: 0, max: 1, step: 0.05 };
const logSlider: ParamDef = {
  id: 'wejscia',
  label: 'Wejścia',
  kind: 'slider',
  default: 100,
  scale: 'log',
  values: [10, 100, 1000, 10000],
};
const toggle: ParamDef = { id: 'trend', label: 'Trend', kind: 'toggle', default: false };
const choice: ParamDef = {
  id: 'miara',
  label: 'Miara',
  kind: 'choice',
  default: 'srednia',
  options: [
    { value: 'srednia', label: 'Średnia' },
    { value: 'mediana', label: 'Mediana' },
  ],
};

describe('makeEnv', () => {
  it('ma ziarno domyślne równe 1', () => {
    expect(DEFAULT_SEED).toBe(1);
  });

  it('rng(strumień) to świeży generator dla (ziarno, strumień)', () => {
    const env = makeEnv(42, {});
    const expected = new Rng(42, 54);
    const got = env.rng(54);
    expect([got.next(), got.next(), got.next()]).toEqual([expected.next(), expected.next(), expected.next()]);
  });

  it('dwa wywołania rng z tym samym strumieniem dają ten sam ciąg', () => {
    const env = makeEnv(7, {});
    const a = env.rng(3);
    const b = env.rng(3);
    expect([a.next(), a.next()]).toEqual([b.next(), b.next()]);
  });

  it('brak numeru strumienia oznacza strumień 0, a różne strumienie dają różne ciągi', () => {
    const env = makeEnv(7, {});
    expect(env.rng().next()).toBe(new Rng(7, 0).next());
    expect(env.rng(1).next()).not.toBe(env.rng(2).next());
  });

  it('przenosi parametry i odpowiedzi, nie dzieląc obiektów z wywołującym', () => {
    const params = { szansa: 0.3 };
    const answers = { p1: 5 };
    const env = makeEnv(1, params, answers);
    expect(env.params).toEqual({ szansa: 0.3 });
    expect(env.answers).toEqual({ p1: 5 });
    params.szansa = 0.9;
    expect(env.params.szansa).toBe(0.3);
    expect(makeEnv(1, {}).answers).toEqual({});
  });

  it('niepoprawne ziarno sprowadza do nieujemnej liczby całkowitej zamiast rzucać', () => {
    expect(makeEnv(-5.7, {}).seed).toBe(5);
    expect(makeEnv(NaN, {}).seed).toBe(DEFAULT_SEED);
    expect(() => makeEnv(-5.7, {}).rng().next()).not.toThrow();
    expect(sanitizeSeed(12.9)).toBe(12);
  });
});

describe('defaultParams', () => {
  it('zbiera wartości domyślne po id', () => {
    expect(defaultParams([slider, logSlider, toggle, choice])).toEqual({
      szansa: 0.3,
      wejscia: 100,
      trend: false,
      miara: 'srednia',
    });
    expect(defaultParams([])).toEqual({});
  });
});

describe('normalizeParam — suwak', () => {
  it('przycina do zakresu', () => {
    expect(normalizeParam(slider, 1.7)).toBe(1);
    expect(normalizeParam(slider, -3)).toBe(0);
  });

  it('zaokrągla do kroku bez śmieci zmiennoprzecinkowych', () => {
    expect(normalizeParam(slider, 0.32)).toBe(0.3);
    expect(normalizeParam(slider, 0.33)).toBe(0.35);
    expect(normalizeParam(slider, 0.15)).toBe(0.15);
    expect(normalizeParam({ ...slider, step: 0.1 }, 0.1 * 3)).toBe(0.3);
  });

  it('liczy krok od minimum', () => {
    const def: ParamDef = { id: 'n', label: 'n', kind: 'slider', default: 5, min: 5, max: 100, step: 10 };
    expect(normalizeParam(def, 17)).toBe(15);
    expect(normalizeParam(def, 21)).toBe(25);
    expect(normalizeParam(def, 99)).toBe(95);
    expect(normalizeParam(def, 100)).toBe(100); // maksimum poza siatką kroku jest przycinane do zakresu
  });

  it('bez kroku tylko przycina', () => {
    const def: ParamDef = { id: 'x', label: 'x', kind: 'slider', default: 0, min: -1, max: 1 };
    expect(normalizeParam(def, 0.123456)).toBe(0.123456);
    expect(normalizeParam(def, 5)).toBe(1);
  });

  it('wybiera najbliższą z dozwolonych wartości', () => {
    const linear: ParamDef = { ...logSlider, scale: 'linear' };
    expect(normalizeParam(linear, 40)).toBe(10);
    expect(normalizeParam(linear, 60)).toBe(100);
    expect(normalizeParam(linear, 99999)).toBe(10000);
    expect(normalizeParam(linear, -4)).toBe(10);
  });

  it('na skali logarytmicznej „najbliższa" znaczy najbliższa co do proporcji', () => {
    expect(normalizeParam(logSlider, 40)).toBe(100); // 40 jest 4× od 10, ale tylko 2,5× od 100
    expect(normalizeParam(logSlider, 30)).toBe(10);
    expect(normalizeParam(logSlider, 400)).toBe(1000);
  });

  it('nie-liczby zastępuje wartością domyślną, a liczby zapisane tekstem czyta', () => {
    expect(normalizeParam(slider, NaN)).toBe(0.3);
    expect(normalizeParam(slider, 'abc')).toBe(0.3);
    expect(normalizeParam(slider, '0,5')).toBe(0.5);
    expect(normalizeParam(slider, true)).toBe(0.3);
  });
});

describe('normalizeParam — przełącznik i lista', () => {
  it('przełącznik zawsze daje prawdę albo fałsz', () => {
    expect(normalizeParam(toggle, true)).toBe(true);
    expect(normalizeParam(toggle, false)).toBe(false);
    expect(normalizeParam(toggle, 'true')).toBe(true);
    expect(normalizeParam(toggle, 1)).toBe(true);
    expect(normalizeParam(toggle, 0)).toBe(false);
    expect(normalizeParam(toggle, 'cokolwiek')).toBe(false);
    expect(normalizeParam({ ...toggle, default: true }, 'cokolwiek')).toBe(true);
  });

  it('lista przyjmuje tylko swoje opcje', () => {
    expect(normalizeParam(choice, 'mediana')).toBe('mediana');
    expect(normalizeParam(choice, 'percentyl')).toBe('srednia');
    expect(normalizeParam(choice, 5)).toBe('srednia');
    expect(normalizeParam({ ...choice, default: 'nieznana' }, 'x')).toBe('srednia');
  });
});

describe('normalizeParams', () => {
  it('uzupełnia wartości domyślne, poprawia podane i pomija nieznane', () => {
    expect(normalizeParams([slider, toggle, choice], { szansa: 7, obcy: 1 })).toEqual({
      szansa: 1,
      trend: false,
      miara: 'srednia',
    });
  });
});

describe('nextSeed', () => {
  it('jest powtarzalne', () => {
    expect(nextSeed(1)).toBe(nextSeed(1));
    expect(nextSeed(12345)).toBe(nextSeed(12345));
  });

  it('daje liczbę całkowitą 1…999 999, inną niż bieżące ziarno', () => {
    let seed = DEFAULT_SEED;
    const seen = new Set<number>([seed]);
    for (let i = 0; i < 500; i++) {
      const next = nextSeed(seed);
      expect(Number.isInteger(next)).toBe(true);
      expect(next).toBeGreaterThanOrEqual(1);
      expect(next).toBeLessThanOrEqual(999_999);
      expect(next).not.toBe(seed);
      seen.add(next);
      seed = next;
    }
    // Łańcuch „nowe ziarno" z ziarna domyślnego nie wpada od razu w pętlę: 500 kliknięć = 500 różnych ziaren.
    // (Każdy taki łańcuch kiedyś się zapętli — ziaren jest milion — ale dopiero po ponad tysiącu kliknięć.)
    expect(seen.size).toBe(501);
  });

  it('różne ziarna prowadzą w różne miejsca', () => {
    const nexts = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(nextSeed));
    expect(nexts.size).toBe(10);
  });

  it('nie wywraca się na dziwnym ziarnie', () => {
    for (const odd of [0, -3, 2.5, NaN, Infinity, 1e15]) {
      const next = nextSeed(odd);
      expect(next).toBeGreaterThanOrEqual(1);
      expect(next).toBeLessThanOrEqual(999_999);
    }
  });
});

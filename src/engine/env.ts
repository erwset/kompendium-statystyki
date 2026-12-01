/**
 * Środowisko przebiegu lekcji: ziarno + ustawienia suwaków + odpowiedzi na predykcje.
 * Stan lekcji jest funkcją (ziarno, numer kroku, ustawienia) — patrz src/engine/types.ts.
 */
import { Rng } from '../stats/rng';
import type { Env, ParamDef, ParamValue, Params } from './types';

/** Ziarno, z którym startuje lekcja, jeśli sama nie poda innego (`Lesson.defaultSeed`). */
export const DEFAULT_SEED = 1;

/** Największe ziarno, jakie pokazujemy użytkownikowi (sześć cyfr — da się przepisać). */
export const MAX_SEED = 999_999;

/** Strumień generatora zarezerwowany na losowanie „nowego ziarna". */
const NEXT_SEED_STREAM = 0x5eed;

/** Sprowadza dowolną liczbę do postaci, którą przyjmie generator: nieujemna liczba całkowita. */
export function sanitizeSeed(seed: number): number {
  if (!Number.isFinite(seed)) return DEFAULT_SEED;
  return Math.min(Math.floor(Math.abs(seed)), Number.MAX_SAFE_INTEGER);
}

/**
 * Buduje środowisko. `env.rng(stream)` za każdym razem zwraca ŚWIEŻY generator dla (ziarno, strumień),
 * więc dwa wywołania z tym samym numerem strumienia dają ten sam ciąg liczb.
 */
export function makeEnv(seed: number, params: Params, answers: Record<string, unknown> = {}): Env {
  const cleanSeed = sanitizeSeed(seed);
  return {
    seed: cleanSeed,
    params: { ...params },
    answers: { ...answers },
    rng: (stream: number = 0) => new Rng(cleanSeed, stream),
  };
}

/** Wartości domyślne wszystkich suwaków i przełączników: { id → default }. */
export function defaultParams(defs: ParamDef[]): Params {
  const out: Params = {};
  for (const def of defs) out[def.id] = def.default;
  return out;
}

/** Ile miejsc po przecinku ma liczba w zwykłym zapisie (0,25 → 2; 1e-7 → 7). */
function decimalsOf(x: number): number {
  if (!Number.isFinite(x)) return 0;
  const s = String(Math.abs(x));
  const [mantissa, exp] = s.split('e');
  const frac = mantissa.split('.')[1]?.length ?? 0;
  return Math.min(12, Math.max(0, frac - (exp ? Number(exp) : 0)));
}

function toNumber(value: ParamValue): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Number(value.replace(',', '.'));
  return NaN;
}

function normalizeSlider(def: ParamDef, value: ParamValue): number {
  const fallback = typeof def.default === 'number' ? def.default : (def.min ?? 0);
  let v = toNumber(value);
  if (!Number.isFinite(v)) v = fallback;

  // Lista dozwolonych wartości: najbliższa z nich (na skali logarytmicznej — najbliższa co do proporcji).
  if (def.values && def.values.length > 0) {
    const useLog = def.scale === 'log' && v > 0 && def.values.every((x) => x > 0);
    const dist = (x: number): number => (useLog ? Math.abs(Math.log(x) - Math.log(v)) : Math.abs(x - v));
    let best = def.values[0];
    for (const x of def.values) if (dist(x) < dist(best)) best = x;
    return best;
  }

  const min = def.min ?? -Infinity;
  const max = def.max ?? Infinity;
  v = Math.min(max, Math.max(min, v));

  // Zaokrąglenie do kroku liczonego od minimum (tak jak robi to suwak w przeglądarce).
  if (def.step !== undefined && def.step > 0) {
    const origin = Number.isFinite(min) ? min : 0;
    v = origin + Math.round((v - origin) / def.step) * def.step;
    // Sprzątanie po arytmetyce zmiennoprzecinkowej: 0,1 × 3 = 0,30000000000000004.
    const decimals = Math.max(decimalsOf(def.step), decimalsOf(origin));
    v = Number(v.toFixed(decimals));
    v = Math.min(max, Math.max(min, v));
  }
  return v;
}

/**
 * Sprowadza wartość do dozwolonej dla danego suwaka / przełącznika / listy:
 *   suwak — przycięcie do zakresu i zaokrąglenie do kroku (albo najbliższa z `values`),
 *   przełącznik — prawda / fałsz,
 *   lista — jedna z opcji (nieznana wartość → domyślna).
 */
export function normalizeParam(def: ParamDef, value: ParamValue): ParamValue {
  switch (def.kind) {
    case 'toggle': {
      if (typeof value === 'boolean') return value;
      if (value === 'true' || value === 1) return true;
      if (value === 'false' || value === 0) return false;
      return def.default === true;
    }
    case 'choice': {
      const options = def.options ?? [];
      const wanted = String(value);
      if (options.some((o) => o.value === wanted)) return wanted;
      const fallback = String(def.default);
      if (options.some((o) => o.value === fallback)) return fallback;
      return options[0]?.value ?? fallback;
    }
    case 'slider':
      return normalizeSlider(def, value);
  }
}

/** Komplet ustawień: wartości domyślne nadpisane podanymi, każda sprowadzona do dozwolonej. Nieznane id są pomijane. */
export function normalizeParams(defs: ParamDef[], values: Params = {}): Params {
  const out: Params = {};
  for (const def of defs) {
    const given = values[def.id];
    out[def.id] = normalizeParam(def, given === undefined ? def.default : given);
  }
  return out;
}

/**
 * „Nowe ziarno": wyliczane z bieżącego naszym generatorem, więc klikanie przycisku daje zawsze
 * ten sam ciąg ziaren (powtarzalne testy). Wynik z zakresu 1…999 999, zawsze inny niż bieżące.
 */
export function nextSeed(seed: number): number {
  const current = sanitizeSeed(seed);
  const rng = new Rng(current, NEXT_SEED_STREAM);
  for (;;) {
    const candidate = rng.int(1, MAX_SEED);
    if (candidate !== current) return candidate;
  }
}

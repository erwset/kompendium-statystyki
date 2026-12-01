/**
 * Suwaki, przełączniki, listy wyboru (ParamDef) oraz pole ziarna.
 * Zwykłe elementy formularza: działają z klawiatury i z czytnikami ekranu.
 *
 * Klasy pod dotyk (wygląd nadają style, tu tylko oznaczenie):
 *   tap-range   — suwak: duży uchwyt i wysoki pas do chwytania palcem,
 *   tap-target  — przycisk lub etykieta przełącznika/opcji: cel co najmniej 44 × 44 px,
 *   tap-field   — pole tekstowe: wysokość 44 px i czcionka co najmniej 16 px (Chrome nie powiększa wtedy strony).
 */
import type { ParamDef, ParamValue, Params } from './types';
import { MAX_SEED, nextSeed, normalizeParam, sanitizeSeed } from './env';
import { fmtNum, parseNumber } from './format';
import { h, uid } from './dom';

export interface ParamControls {
  readonly element: HTMLElement;
  /** Ustawia pokazywane wartości (bez wywoływania onChange). */
  setValues(values: Params): void;
}

/** Liczba pozycji suwaka na skali logarytmicznej. */
const LOG_STEPS = 400;

export interface SliderMap {
  min: number;
  max: number;
  step: number;
  toPos(value: number): number;
  toValue(pos: number): number;
}

/** Przeliczenie między pozycją suwaka w przeglądarce a wartością parametru. */
export function sliderMap(def: ParamDef): SliderMap {
  const values = def.values;
  if (values && values.length > 0) {
    return {
      min: 0,
      max: values.length - 1,
      step: 1,
      toPos: (v) => {
        let best = 0;
        for (let i = 1; i < values.length; i++) if (Math.abs(values[i] - v) < Math.abs(values[best] - v)) best = i;
        return best;
      },
      toValue: (p) => values[Math.min(values.length - 1, Math.max(0, Math.round(p)))],
    };
  }
  const min = def.min ?? 0;
  const max = def.max ?? 1;
  if (def.scale === 'log' && min > 0 && max > min) {
    const lo = Math.log(min);
    const hi = Math.log(max);
    return {
      min: 0,
      max: LOG_STEPS,
      step: 1,
      toPos: (v) => Math.round(((Math.log(Math.max(v, min)) - lo) / (hi - lo)) * LOG_STEPS),
      toValue: (p) => Math.exp(lo + (p / LOG_STEPS) * (hi - lo)),
    };
  }
  return { min, max, step: def.step ?? (max - min) / 100, toPos: (v) => v, toValue: (p) => p };
}

function formatValue(def: ParamDef, value: number): string {
  return def.format ? def.format(value) : fmtNum(value);
}

export interface Coalesced<T> {
  /** Zapamiętuje wartość; wywołanie nastąpi w najbliższej klatce (jedno, z ostatnią wartością). */
  push(value: T): void;
  /** Wywołuje od razu, jeśli coś czeka. */
  flush(): void;
  /** Porzuca czekającą wartość. */
  cancel(): void;
}

/**
 * Skleja serię wywołań w jedno na klatkę obrazu, z ostatnią wartością. `schedule` / `unschedule`
 * podmienialne w testach; domyślnie requestAnimationFrame (a bez niego — wywołanie od razu).
 */
export function coalescePerFrame<T>(
  fn: (value: T) => void,
  schedule: ((cb: () => void) => number) | null = typeof requestAnimationFrame === 'function' ? (cb) => requestAnimationFrame(cb) : null,
  unschedule: (handle: number) => void = (handle) => {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(handle);
  },
): Coalesced<T> {
  let has = false;
  let value: T;
  let handle = 0;
  const flush = (): void => {
    if (handle) unschedule(handle);
    handle = 0;
    if (!has) return;
    has = false;
    fn(value);
  };
  return {
    push(v) {
      value = v;
      has = true;
      if (!schedule) {
        flush();
        return;
      }
      if (!handle) handle = schedule(flush);
    },
    flush,
    cancel() {
      if (handle) unschedule(handle);
      handle = 0;
      has = false;
    },
  };
}

interface Row {
  element: HTMLElement;
  set(value: ParamValue): void;
}

function sliderRow(def: ParamDef, initial: ParamValue, onChange: (value: ParamValue) => void): Row {
  const id = uid('p');
  const map = sliderMap(def);
  const out = h('output', { class: 'ctl-value', for: id });
  const input = h('input', {
    type: 'range',
    id,
    class: 'ctl-range tap-range',
    min: String(map.min),
    max: String(map.max),
    step: String(map.step),
  });
  const show = (value: number): void => {
    const text = formatValue(def, value);
    out.textContent = text;
    input.setAttribute('aria-valuetext', text);
  };
  // Przeciąganie palcem daje zdarzenie input nawet 120 razy na sekundę, a każde przelicza całą piaskownicę.
  // Liczymy więc najwyżej raz na klatkę obrazu (zawsze z najnowszą wartością); podpis wartości zmienia się od razu.
  const pending = coalescePerFrame(onChange);
  const set = (value: ParamValue): void => {
    pending.cancel();
    const v = Number(normalizeParam(def, value));
    input.value = String(map.toPos(v));
    show(v);
  };
  input.addEventListener('input', () => {
    const v = Number(normalizeParam(def, map.toValue(Number(input.value))));
    show(v);
    pending.push(v);
  });
  // puszczenie suwaka: ostatnia wartość od razu, bez czekania na klatkę
  input.addEventListener('change', () => pending.flush());
  set(initial);
  const element = h(
    'div',
    { class: 'ctl ctl-slider' },
    h('div', { class: 'ctl-head' }, h('label', { for: id, class: 'ctl-label' }, def.label), out),
    input,
    def.help ? h('p', { class: 'ctl-help' }, def.help) : null,
  );
  return { element, set };
}

function toggleRow(def: ParamDef, initial: ParamValue, onChange: (value: ParamValue) => void): Row {
  const id = uid('p');
  const input = h('input', { type: 'checkbox', id, role: 'switch', class: 'ctl-switch' });
  input.addEventListener('change', () => onChange(input.checked));
  const set = (value: ParamValue): void => {
    input.checked = normalizeParam(def, value) === true;
  };
  set(initial);
  const element = h(
    'div',
    { class: 'ctl ctl-toggle' },
    h('label', { for: id, class: 'ctl-toggle-label tap-target' }, input, h('span', null, def.label)),
    def.help ? h('p', { class: 'ctl-help' }, def.help) : null,
  );
  return { element, set };
}

function choiceRow(def: ParamDef, initial: ParamValue, onChange: (value: ParamValue) => void): Row {
  const name = uid('p');
  const options = def.options ?? [];
  const inputs = options.map((o) => {
    const input = h('input', { type: 'radio', name, value: o.value, class: 'sr-only' });
    input.addEventListener('change', () => {
      if (input.checked) onChange(o.value);
    });
    return input;
  });
  const set = (value: ParamValue): void => {
    const v = String(normalizeParam(def, value));
    for (const input of inputs) input.checked = input.value === v;
  };
  set(initial);
  const element = h(
    'fieldset',
    { class: 'ctl ctl-choice' },
    h('legend', { class: 'ctl-label' }, def.label),
    h(
      'div',
      { class: 'seg' },
      options.map((o, i) => h('label', { class: 'seg-item tap-target' }, inputs[i], h('span', null, o.label))),
    ),
    def.help ? h('p', { class: 'ctl-help' }, def.help) : null,
  );
  return { element, set };
}

/** Zestaw kontrolek dla listy parametrów. `onChange(id, wartość)` po każdej zmianie przez użytkownika. */
export function createParamControls(
  defs: ParamDef[],
  values: Params,
  onChange: (id: string, value: ParamValue) => void,
): ParamControls {
  const rows = new Map<string, Row>();
  const element = h('div', { class: 'controls' });
  for (const def of defs) {
    const initial = values[def.id] ?? def.default;
    const change = (value: ParamValue): void => onChange(def.id, value);
    const row =
      def.kind === 'toggle' ? toggleRow(def, initial, change) : def.kind === 'choice' ? choiceRow(def, initial, change) : sliderRow(def, initial, change);
    rows.set(def.id, row);
    element.appendChild(row.element);
  }
  element.hidden = defs.length === 0;
  return {
    element,
    setValues(next) {
      for (const def of defs) rows.get(def.id)?.set(next[def.id] ?? def.default);
    },
  };
}

export interface SeedControl {
  readonly element: HTMLElement;
  setSeed(seed: number): void;
}

/**
 * Pole ziarna z przyciskiem „nowe ziarno". To samo ziarno = ten sam przebieg;
 * nowe ziarno jest wyliczane z bieżącego (nextSeed), więc też jest powtarzalne.
 */
/**
 * Odczyt pola ziarna. Przyjmuje to samo co inne pola liczb („12 345", „12345", „7,0", „7.0"); ułamek
 * jest obcinany do całości, wartość przycinana do 0…MAX_SEED. Pusty albo nieczytelny tekst → bieżące ziarno.
 */
export function parseSeedText(text: string, current: number): number {
  const v = text.trim() === '' ? null : parseNumber(text);
  return v === null ? current : Math.min(sanitizeSeed(v), MAX_SEED);
}

export function createSeedControl(seed: number, onChange: (seed: number) => void): SeedControl {
  const id = uid('seed');
  let current = sanitizeSeed(seed);
  // pole tekstowe z klawiaturą cyfr: type="number" na Androidzie odrzuca spację tysięcy i różnie traktuje przecinek
  const input = h('input', {
    type: 'text',
    id,
    class: 'field seed-field tap-field',
    inputmode: 'numeric',
    autocomplete: 'off',
    spellcheck: 'false',
    'aria-describedby': `${id}-hint`,
    value: String(current),
  });
  const commit = (): void => {
    const next = parseSeedText(input.value, current);
    input.value = String(next);
    if (next !== current) {
      current = next;
      onChange(next);
    }
  };
  input.addEventListener('change', commit);
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') commit();
  });
  const button = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-small tap-target',
      title: 'Wylosuj inne ziarno: ten sam przepis, inny przebieg',
      onclick: () => {
        current = nextSeed(current);
        input.value = String(current);
        onChange(current);
      },
    },
    'Nowe ziarno',
  );
  const element = h(
    'div',
    { class: 'seed' },
    h('label', { for: id, class: 'seed-label', title: 'Liczba startowa generatora losowego. To samo ziarno daje ten sam przebieg.' }, 'Ziarno'),
    input,
    h('span', { id: `${id}-hint`, class: 'sr-only' }, `Liczba całkowita od 0 do ${fmtNum(MAX_SEED)}.`),
    button,
  );
  return {
    element,
    setSeed(next) {
      current = sanitizeSeed(next);
      input.value = String(current);
    },
  };
}

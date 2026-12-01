/**
 * Pole odpowiedzi na predykcję („zgadnij, zanim klikniesz"): liczba, suwak, zakres z dwoma
 * uchwytami albo wybór z listy. Wspólne dla predykcji w krokach i w zakładce Zadania.
 *
 * Telefon: pole liczby ma inputmode="decimal" (klawiatura cyfr z przecinkiem) i przyjmuje przecinek
 * oraz kropkę (parseNumber). Klasy pod dotyk jak w controls.ts: tap-range, tap-target, tap-field.
 */
import type { PredictAnswer, PredictInput } from './types';
import { fmtNum, parseNumber, stripUnit } from './format';
import { h, uid } from './dom';

export interface PredictInputView {
  readonly element: HTMLElement;
  /** Odpowiedź albo null, gdy użytkownik jeszcze nic nie wskazał (lub wpisał coś nieczytelnego). */
  value(): PredictAnswer | null;
  set(answer: PredictAnswer): void;
  setDisabled(disabled: boolean): void;
}

function fmtWith(input: PredictInput, v: number): string {
  if (input.type !== 'choice' && input.format) return input.format(v);
  const unit = input.type !== 'choice' && input.unit ? (input.unit === '%' ? '%' : ` ${input.unit}`) : '';
  return `${fmtNum(v, 4)}${unit}`;
}

/**
 * Odczyt pola liczby w predykcji: jednostka dopisana na końcu jest pomijana, liczba spoza min…max
 * nie jest odpowiedzią. `problem` — co powiedzieć użytkownikowi, gdy pole nie jest puste, a odpowiedzi brak.
 */
export function readPredictNumber(
  input: Extract<PredictInput, { type: 'number' }>,
  text: string,
): { value: number | null; problem: string | null } {
  if (text.trim() === '') return { value: null, problem: null };
  const v = parseNumber(stripUnit(text, input.unit));
  if (v === null) return { value: null, problem: 'Nie umiem odczytać tej liczby. Wpisz samą liczbę, na przykład 12 albo 0,3.' };
  const tooLow = input.min !== undefined && v < input.min;
  const tooHigh = input.max !== undefined && v > input.max;
  if (tooLow || tooHigh) {
    const lo = input.min !== undefined ? fmtNum(input.min, 6) : null;
    const hi = input.max !== undefined ? fmtNum(input.max, 6) : null;
    const where = lo !== null && hi !== null ? `od ${lo} do ${hi}` : lo !== null ? `nie mniejszą niż ${lo}` : `nie większą niż ${hi}`;
    return { value: null, problem: `Wpisz liczbę ${where}.` };
  }
  return { value: v, problem: null };
}

/** Odpowiedź zapisana słowami — do zestawienia „Twoje przewidywanie / naprawdę". */
export function formatPredictAnswer(input: PredictInput, answer: PredictAnswer): string {
  if (input.type === 'choice') {
    return input.options.find((o) => o.id === answer)?.text ?? String(answer);
  }
  if (Array.isArray(answer)) return `od ${fmtWith(input, answer[0])} do ${fmtWith(input, answer[1])}`;
  return typeof answer === 'number' ? fmtWith(input, answer) : String(answer);
}

export function createPredictInput(input: PredictInput, onChange: () => void): PredictInputView {
  if (input.type === 'choice') {
    const name = uid('pred');
    const radios = input.options.map((o) => h('input', { type: 'radio', name, value: o.id }));
    for (const r of radios) r.addEventListener('change', onChange);
    const element = h(
      'div',
      { class: 'pred pred-choice', role: 'radiogroup' },
      input.options.map((o, i) => h('label', { class: 'opt tap-target' }, radios[i], h('span', null, o.text))),
    );
    return {
      element,
      value: () => radios.find((r) => r.checked)?.value ?? null,
      set: (answer) => {
        for (const r of radios) r.checked = r.value === answer;
      },
      setDisabled: (d) => {
        for (const r of radios) r.disabled = d;
      },
    };
  }

  if (input.type === 'number') {
    const id = uid('pred');
    const field = h('input', {
      type: 'text',
      id,
      class: 'field pred-number tap-field',
      inputmode: 'decimal',
      autocomplete: 'off',
      autocorrect: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      enterkeyhint: 'done',
      'aria-label': 'Twoje przewidywanie',
      placeholder: 'liczba',
    });
    const problem = h('p', { class: 'muted small pred-problem', 'aria-live': 'polite' });
    const parse = (): number | null => readPredictNumber(input, field.value).value;
    field.addEventListener('input', () => {
      problem.textContent = readPredictNumber(input, field.value).problem ?? '';
      onChange();
    });
    const range =
      input.min !== undefined && input.max !== undefined
        ? h('span', { class: 'muted small' }, `(od ${fmtNum(input.min)} do ${fmtNum(input.max)})`)
        : null;
    const element = h(
      'div',
      { class: 'pred pred-num' },
      field,
      input.unit ? h('span', { class: 'unit' }, input.unit) : null,
      range,
      problem,
    );
    return {
      element,
      value: parse,
      set: (answer) => {
        if (typeof answer === 'number') field.value = fmtNum(answer, 6);
      },
      setDisabled: (d) => {
        field.disabled = d;
      },
    };
  }

  if (input.type === 'slider') {
    const id = uid('pred');
    let touched = false;
    const mid = input.min + Math.round((input.max - input.min) / 2 / input.step) * input.step;
    const range = h('input', {
      type: 'range',
      id,
      class: 'ctl-range tap-range',
      min: String(input.min),
      max: String(input.max),
      step: String(input.step),
      value: String(mid),
      'aria-label': 'Twoje przewidywanie',
    });
    const out = h('output', { class: 'pred-out', for: id }, 'przesuń suwak');
    const show = (): void => {
      const text = fmtWith(input, Number(range.value));
      out.textContent = text;
      range.setAttribute('aria-valuetext', text);
    };
    const touch = (): void => {
      touched = true;
      show();
      onChange();
    };
    range.addEventListener('input', touch);
    // kliknięcie albo strzałka w miejscu startowym też jest odpowiedzią
    range.addEventListener('pointerdown', touch);
    range.addEventListener('keydown', (ev) => {
      if (ev.key.startsWith('Arrow') || ev.key === 'Home' || ev.key === 'End') touch();
    });
    const element = h(
      'div',
      { class: 'pred pred-slider' },
      h('div', { class: 'pred-scale' }, h('span', null, fmtWith(input, input.min)), out, h('span', null, fmtWith(input, input.max))),
      range,
    );
    return {
      element,
      value: () => (touched ? Number(range.value) : null),
      set: (answer) => {
        if (typeof answer === 'number') {
          range.value = String(answer);
          touched = true;
          show();
        }
      },
      setDisabled: (d) => {
        range.disabled = d;
      },
    };
  }

  // zakres: dwa uchwyty na jednej osi
  let touched = false;
  const span = input.max - input.min;
  const snap = (v: number): number => input.min + Math.round((v - input.min) / input.step) * input.step;
  const mk = (value: number, label: string): HTMLInputElement =>
    h('input', {
      type: 'range',
      class: 'dual-input tap-range',
      min: String(input.min),
      max: String(input.max),
      step: String(input.step),
      value: String(value),
      'aria-label': label,
    });
  const lo = mk(snap(input.min + span * 0.35), 'Dolna granica zakresu');
  const hi = mk(snap(input.min + span * 0.65), 'Górna granica zakresu');
  const fill = h('div', { class: 'dual-fill' });
  const out = h('output', { class: 'pred-out' }, 'ustaw oba końce zakresu');
  const paint = (): void => {
    const a = Number(lo.value);
    const b = Number(hi.value);
    fill.style.left = `${((a - input.min) / span) * 100}%`;
    fill.style.width = `${((b - a) / span) * 100}%`;
    if (touched) out.textContent = `od ${fmtWith(input, a)} do ${fmtWith(input, b)}`;
    lo.setAttribute('aria-valuetext', fmtWith(input, a));
    hi.setAttribute('aria-valuetext', fmtWith(input, b));
  };
  const touch = (which: 'lo' | 'hi'): void => {
    // uchwyty nie mogą się minąć
    if (Number(lo.value) > Number(hi.value)) {
      if (which === 'lo') lo.value = hi.value;
      else hi.value = lo.value;
    }
    touched = true;
    paint();
    onChange();
  };
  for (const [el, which] of [
    [lo, 'lo'],
    [hi, 'hi'],
  ] as Array<[HTMLInputElement, 'lo' | 'hi']>) {
    el.addEventListener('input', () => touch(which));
    el.addEventListener('pointerdown', () => touch(which));
    el.addEventListener('keydown', (ev) => {
      if (ev.key.startsWith('Arrow') || ev.key === 'Home' || ev.key === 'End') touch(which);
    });
  }
  paint();
  const element = h(
    'div',
    { class: 'pred pred-range' },
    h('div', { class: 'pred-scale' }, h('span', null, fmtWith(input, input.min)), out, h('span', null, fmtWith(input, input.max))),
    h('div', { class: 'dual' }, h('div', { class: 'dual-track' }, fill), lo, hi),
  );
  return {
    element,
    value: () => (touched ? [Number(lo.value), Number(hi.value)] : null),
    set: (answer) => {
      if (Array.isArray(answer)) {
        lo.value = String(answer[0]);
        hi.value = String(answer[1]);
        touched = true;
        paint();
      }
    },
    setDisabled: (d) => {
      lo.disabled = d;
      hi.disabled = d;
    },
  };
}

/**
 * Widok sceny sterowanej suwakami (Demo): piaskownica lekcji, pokaz pułapki, scena zadania.
 *
 * Stan = demo.init(env). Każda zmiana suwaka albo ziarna liczy stan od nowa.
 * Długie obliczenia (DemoAction) biegną porcjami po ok. 12 ms: między porcjami oddajemy
 * sterowanie przeglądarce i rysujemy stan pośredni najwyżej raz na klatkę.
 */
import type { Demo, DemoAction, Env, Params, ParamValue } from './types';
import { DEFAULT_SEED, makeEnv, normalizeParams } from './env';
import { renderRichHtml } from './rich';
import { Stage } from './stage';
import { createFormulaView, createReadoutsView } from './formula';
import { createParamControls, createSeedControl } from './controls';
import { h } from './dom';

export interface DemoViewOptions {
  seed?: number;
  /** Wartości startowe suwaków (domyślnie wartości domyślne z definicji). */
  params?: Params;
  /** Wołane po każdym przeliczeniu stanu (także dla stanów pośrednich akcji). */
  onState?(state: unknown, env: Env): void;
  /** Element wstawiany na górze panelu bocznego (np. status zadania-manipulacji). */
  header?: HTMLElement;
  /** Czy pokazać pole ziarna (domyślnie tak). */
  showSeed?: boolean;
}

export interface DemoView {
  readonly element: HTMLElement;
  getState(): unknown;
  getEnv(): Env;
  getParams(): Params;
  /** Ustawia suwaki (np. powrót do wartości startowych) i przelicza stan. */
  setParams(params: Params): void;
  /** Po pokazaniu ukrytego widoku: dopasuj rozmiar sceny. */
  refresh(): void;
  destroy(): void;
}

/** Jedna porcja obliczeń akcji trwa najwyżej tyle milisekund. */
const SLICE_MS = 12;

/**
 * Oddanie sterowania przeglądarce między porcjami obliczeń: krótka przerwa, w której może ona
 * narysować klatkę i obsłużyć kliknięcia. Kanał wiadomości zamiast setTimeout, bo ten ostatni
 * jest spowalniany (minimum 4 ms, a w karcie w tle nawet sekunda).
 */
const yieldChannel = typeof MessageChannel !== 'undefined' ? new MessageChannel() : null;
const yieldWaiters: Array<() => void> = [];
if (yieldChannel) {
  yieldChannel.port1.onmessage = () => {
    yieldWaiters.shift()?.();
  };
}

function yieldControl(): Promise<void> {
  return new Promise((resolve) => {
    if (yieldChannel) {
      yieldWaiters.push(resolve);
      yieldChannel.port2.postMessage(0);
    } else {
      setTimeout(resolve, 0);
    }
  });
}

export function mountDemo(root: HTMLElement, demo: Demo<any>, opts: DemoViewOptions = {}): DemoView {
  let seed = opts.seed ?? DEFAULT_SEED;
  let params = normalizeParams(demo.params, opts.params);
  let env = makeEnv(seed, params);
  let state: unknown = demo.init(env);
  let runId = 0;
  let running = false;
  let destroyed = false;

  const sceneBox = h('div', { class: 'demo-scene' });
  const formulas = createFormulaView({ onHover: (tags) => stage.setHighlight(tags) });
  const readouts = createReadoutsView({ onHover: (tags) => stage.setHighlight(tags) });
  const resetView = h(
    'button',
    { type: 'button', class: 'btn btn-small', title: 'Wróć do widoku domyślnego (kasuje obrót i przybliżenie)', disabled: true },
    'Widok domyślny',
  );
  const stage = new Stage(sceneBox, {
    onHover: (tags) => {
      formulas.setActiveTags(tags);
      readouts.setActiveTags(tags);
    },
    onOrbitChange: (orbitable) => {
      resetView.disabled = !orbitable;
    },
  });
  resetView.addEventListener('click', () => stage.resetView());

  const controls = createParamControls(demo.params, params, (id: string, value: ParamValue) => {
    params = normalizeParams(demo.params, { ...params, [id]: value });
    recompute(0.2);
  });
  const seedControl = createSeedControl(seed, (next) => {
    seed = next;
    recompute(0.35);
  });

  // ── akcje: długie obliczenia uruchamiane przyciskiem ──
  const progressBar = h('progress', { class: 'demo-progress', max: '1', 'aria-label': 'Postęp obliczenia' });
  const stopButton = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-small',
      onclick: () => {
        stopAction();
        paint(false); // pokaż stan, na którym obliczenie zostało przerwane
      },
    },
    'Przerwij',
  );
  const progressRow = h('div', { class: 'demo-progress-row', hidden: true }, progressBar, stopButton);
  const actionButtons = (demo.actions ?? []).map((action) =>
    h('button', { type: 'button', class: 'btn', onclick: () => void runAction(action) }, action.label),
  );
  const actionsBox =
    actionButtons.length > 0 ? h('div', { class: 'demo-actions' }, h('div', { class: 'demo-action-buttons' }, actionButtons), progressRow) : null;

  const panel = h(
    'div',
    { class: 'demo-panel' },
    opts.header ?? null,
    demo.intro ? h('div', { class: 'demo-intro rich', html: renderRichHtml(demo.intro) }) : null,
    controls.element,
    actionsBox,
    readouts.element,
    formulas.element,
    h('div', { class: 'demo-foot' }, opts.showSeed === false ? null : seedControl.element, resetView),
  );
  const element = h('div', { class: 'demo' }, sceneBox, panel);
  root.appendChild(element);

  function paint(animate: boolean, maxDuration?: number): void {
    stage.render(demo.view(state, env), { animate, maxDuration });
    readouts.update(demo.readouts ? demo.readouts(state, env) : []);
    formulas.update(demo.formulas ? demo.formulas(state, env) : []);
    opts.onState?.(state, env);
  }

  function recompute(maxDuration: number): void {
    stopAction();
    env = makeEnv(seed, params);
    state = demo.init(env);
    paint(true, maxDuration);
  }

  function setRunning(on: boolean): void {
    running = on;
    progressRow.hidden = !on;
    for (const b of actionButtons) b.disabled = on;
  }

  function stopAction(): void {
    if (!running) return;
    runId += 1;
    setRunning(false);
  }

  async function runAction(action: DemoAction<any>): Promise<void> {
    stopAction();
    const id = ++runId;
    setRunning(true);
    progressBar.removeAttribute('value'); // pasek „trwa", dopóki nie znamy postępu
    const runEnv = env;
    const gen = action.run(state, runEnv);
    let done = false;
    let dirty = false;
    // Rysowanie stanu pośredniego: najwyżej raz na klatkę, niezależnie od tempa obliczeń.
    const drawLatest = (): void => {
      if (id !== runId || destroyed) return;
      if (dirty) {
        dirty = false;
        if (action.progress) progressBar.value = Math.min(1, Math.max(0, action.progress(state, runEnv)));
        paint(false);
      }
      if (!done) requestAnimationFrame(drawLatest);
    };
    requestAnimationFrame(drawLatest);
    try {
      while (!done && id === runId && !destroyed) {
        const t0 = performance.now();
        let latest: unknown = state;
        do {
          const r = gen.next();
          latest = r.value;
          if (r.done) {
            done = true;
            break;
          }
        } while (performance.now() - t0 < SLICE_MS);
        if (id !== runId || destroyed) return; // przerwane w trakcie porcji: stan zostaje taki, jak był
        state = latest;
        dirty = true;
        if (!done) await yieldControl();
      }
    } catch (err) {
      done = true;
      console.error(`Akcja „${action.label}" zakończyła się błędem:`, err);
    }
    if (id === runId && !destroyed) {
      if (action.progress) progressBar.value = 1;
      paint(false); // stan końcowy rysujemy od razu, także gdy karta jest w tle
      setRunning(false);
    }
  }

  paint(false);

  return {
    element,
    getState: () => state,
    getEnv: () => env,
    getParams: () => ({ ...params }),
    setParams(next) {
      params = normalizeParams(demo.params, next);
      controls.setValues(params);
      recompute(0.35);
    },
    refresh: () => stage.refresh(),
    destroy() {
      destroyed = true;
      runId += 1;
      formulas.destroy?.();
      stage.destroy();
      element.remove();
    },
  };
}

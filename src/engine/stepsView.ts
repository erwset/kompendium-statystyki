/**
 * Zakładka „Kroki": scena pośrodku, karta kroku po prawej, pasek sterowania na dole.
 * Na telefonie i tablecie pionowo scena jest u góry, karta pod nią, a pasek przypięty do dołu ekranu
 * (układy w player.css); w zwartym pasku telefonu część przycisków chowa się pod „⋯".
 *
 * Pozycje 0…n: 0 = pytanie lekcji i scena początkowa, k = stan po kroku k.
 * Stan jest funkcją (ziarno, numer kroku, ustawienia suwaków, odpowiedzi na predykcje), więc
 * krok wstecz, skok i zmiana ziarna to zawsze przeliczenie od początku (robi to stepper).
 *
 * Suwaki w krokach: obowiązują wartości domyślne, a wartość ustawiona przez użytkownika działa
 * tylko w krokach, które ten suwak udostępniają (Step.controls). Dzięki temu teksty pozostałych
 * kroków zawsze opisują ustawienia domyślne.
 */
import type { Env, Lesson, Params, ParamValue, PlayerHost, PredictAnswer, PredictTask, RichText, Step } from './types';
import { DEFAULT_SEED } from './env';
import { createStepper } from './stepper';
import {
  envAt as modelEnvAt,
  envKey as envKeyOf,
  needsAnswer as modelNeedsAnswer,
  paramsAt as modelParamsAt,
  readingPause,
  reachable as modelReachable,
  resolveDyn as resolve,
} from './stepsModel';
import { gradePredict } from './tasks';
import { renderRichHtml } from './rich';
import { Stage } from './stage';
import { createFormulaView, type FormulaView } from './formula';
import { createParamControls, createSeedControl, type ParamControls } from './controls';
import { createPredictInput, formatPredictAnswer } from './predictInput';
import { createHints } from './hints';
import { h, isActivatable, isFormField, setChildren, uid } from './dom';

/** Wymiary potrzebne do przewinięcia paska — podzbiór HTMLElement (w testach wystarczy prosty obiekt). */
export interface StripLike {
  scrollLeft: number;
  readonly scrollWidth: number;
  readonly clientWidth: number;
  getBoundingClientRect(): { left: number; right: number };
}

/**
 * Przewija poziomy pasek (zakładki lekcji, kropki kroków, lista pułapek) tak, żeby `item` był w nim
 * cały widoczny, z małym zapasem. W odróżnieniu od scrollIntoView nie rusza przewijania pionowego strony.
 */
export function scrollIntoStrip(strip: StripLike, item: { getBoundingClientRect(): { left: number; right: number } }, margin = 8): void {
  if (strip.scrollWidth <= strip.clientWidth) return;
  const s = strip.getBoundingClientRect();
  const r = item.getBoundingClientRect();
  if (r.left < s.left) strip.scrollLeft -= s.left - r.left + margin;
  else if (r.right > s.right) strip.scrollLeft += r.right - s.right + margin;
}

/** Czy główny wskaźnik to palec (telefon, tablet). */
function isTouchScreen(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
}

export interface StepsView {
  readonly element: HTMLElement;
  /** Włącza/wyłącza obsługę klawiszy i odtwarzanie (zakładka widoczna / ukryta). */
  setActive(active: boolean): void;
  destroy(): void;
}

export interface StepsOptions {
  /** Pytanie lekcji policzone ze stanu początkowego (zmienia się z ziarnem). */
  onQuestion?(html: string): void;
}

const VERDICT_ICON: Record<'trafione' | 'blisko' | 'daleko', string> = { trafione: '✓', blisko: '≈', daleko: '✗' };

/** Co karta mówi w trakcie animacji kroku, gdy krok nie podaje własnego `animate.lead`. */
const DEFAULT_LEAD = 'Patrz na scenę. Opis kroku pojawi się po animacji — klawisz → albo „Pomiń” przeskakuje na koniec.';

export function mountSteps(root: HTMLElement, lesson: Lesson, host: PlayerHost, opts: StepsOptions = {}): StepsView {
  const steps = lesson.steps;
  const count = steps.length;

  let seed = lesson.defaultSeed ?? DEFAULT_SEED;
  const userParams: Params = {};
  const answers: Record<string, PredictAnswer> = {};
  let index = 0;
  let visited = Math.min(count, host.progress.get(lesson.id).maxStep);
  /** Karta pokazuje pytanie-predykcję do następnego kroku. */
  let gate = false;
  /** Numer bieżącej nawigacji: starsze, przerwane przejścia nie nadpisują nowszych. */
  let token = 0;
  /** Trwa animacja kroku (Step.animate). */
  let busy = false;
  let auto = false;
  let autoRun = 0;
  let wake: (() => void) | null = null;
  let wakeTimer = 0;
  let speed = 1;
  let active = false;
  let destroyed = false;

  const paramsAt = (i: number): Params => modelParamsAt(lesson, userParams, i);
  const envAt = (i: number): Env => modelEnvAt(lesson, seed, userParams, answers, i);
  const keyOf = envKeyOf;

  let env = envAt(0);
  let envKey = keyOf(env);
  const stepper = createStepper(lesson, env);

  /** Ustawia środowisko właściwe dla pozycji i; true, gdy różni się od dotychczasowego. */
  function syncEnv(i: number): boolean {
    const next = envAt(i);
    const key = keyOf(next);
    if (key === envKey) return false;
    env = next;
    envKey = key;
    stepper.setEnv(next);
    return true;
  }

  // ───────────────────────────── DOM ─────────────────────────────

  const sceneBox = h('div', { class: 'steps-scene' });
  const card = h('aside', { class: 'steps-card', 'aria-label': 'Karta kroku' });
  let formulas: FormulaView | null = null;
  /** Podmienia widok wzorów karty; stary odłącza (jego ResizeObserver trzymałby scenę w pamięci). */
  function setFormulas(next: FormulaView | null): void {
    if (formulas && formulas !== next) formulas.destroy?.();
    formulas = next;
  }
  const stage = new Stage(sceneBox, {
    onHover: (tags) => formulas?.setActiveTags(tags),
    onOrbitChange: (orbitable) => {
      resetViewBtn.disabled = !orbitable;
    },
  });

  // Na telefonie (zwarty pasek, player.css) napisy .bar-label znikają i zostają ikony — nazwę dla czytnika
  // ekranu daje wtedy aria-label.
  const backBtn = h(
    'button',
    { type: 'button', class: 'btn', 'aria-label': 'Wstecz', onclick: () => goBack() },
    h('span', { class: 'icon', 'aria-hidden': 'true' }, '←'),
    h('span', { class: 'bar-label' }, 'Wstecz'),
  );
  const nextLabel = h('span', null, 'Dalej');
  const nextBtn = h('button', { type: 'button', class: 'btn btn-primary steps-next', onclick: () => goNext() }, nextLabel, h('span', { class: 'icon', 'aria-hidden': 'true' }, '→'));
  const playIcon = h('span', { class: 'icon', 'aria-hidden': 'true' }, '▶');
  const playLabel = h('span', { class: 'bar-label' }, 'Odtwórz');
  /** Odliczanie do następnego kroku widoczne na telefonie, gdzie napis przycisku jest ukryty. */
  const playCount = h('span', { class: 'bar-count', 'aria-hidden': 'true' });
  const playBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn',
      'aria-label': 'Odtwórz',
      title: 'Odtwarzaj kroki po kolei, z przerwą na przeczytanie karty (spacja — gdy fokus nie stoi na przycisku ani polu)',
      onclick: () => toggleAuto(),
    },
    playIcon,
    playLabel,
    playCount,
  );
  const dotsId = uid('kropki');
  const moreId = uid('pasek');
  const dots = h('ol', { class: 'dots', id: dotsId, 'aria-label': 'Kroki lekcji' });
  const speedSelect = h(
    'select',
    { class: 'field speed-field', 'aria-label': 'Prędkość animacji', title: 'Prędkość animacji' },
    h('option', { value: '0.5' }, '0,5×'),
    h('option', { value: '1', selected: true }, '1×'),
    h('option', { value: '2' }, '2×'),
    h('option', { value: 'instant' }, 'bez animacji'),
  );
  speedSelect.addEventListener('change', () => {
    const v = speedSelect.value;
    if (v === 'instant') {
      stage.setInstant(true);
    } else {
      stage.setInstant(false);
      speed = Number(v);
      stage.setSpeed(speed);
    }
  });
  const seedControl = createSeedControl(seed, (next) => {
    seed = next;
    stopAuto();
    token += 1;
    busy = false;
    syncEnv(index);
    stage.render(lesson.view(stepper.state, env), { animate: true, maxDuration: 0.35 });
    publishQuestion();
    renderCard();
    updateBar();
  });
  const resetViewBtn = h(
    'button',
    { type: 'button', class: 'btn', title: 'Wróć do widoku domyślnego (kasuje obrót i przybliżenie)', disabled: true, onclick: () => stage.resetView() },
    'Widok domyślny',
  );
  // „⋯" widać tylko w zwartym pasku na telefonie: rozwija kropki kroków, prędkość, ziarno i widok domyślny.
  const moreBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn bar-more',
      'aria-expanded': 'false',
      'aria-controls': `${dotsId} ${moreId}`,
      'aria-label': 'Więcej: lista kroków, prędkość, ziarno',
      title: 'Lista kroków, prędkość animacji, ziarno i widok domyślny',
      onclick: () => setMoreOpen(!bar.classList.contains('is-more-open')),
    },
    h('span', { class: 'icon', 'aria-hidden': 'true' }, '⋯'),
  );
  const bar = h(
    'div',
    { class: 'steps-bar', role: 'toolbar', 'aria-label': 'Sterowanie krokami' },
    h('div', { class: 'bar-group bar-main' }, backBtn, nextBtn, playBtn, moreBtn),
    dots,
    h('div', { class: 'bar-group bar-right', id: moreId }, speedSelect, seedControl.element, resetViewBtn),
  );
  function setMoreOpen(open: boolean): void {
    bar.classList.toggle('is-more-open', open);
    moreBtn.setAttribute('aria-expanded', String(open));
    if (open) revealCurrentDot();
  }
  /** Bieżąca kropka widoczna w przewijanym wierszu kropek (zwarty pasek). */
  function revealCurrentDot(): void {
    const current = dots.querySelector<HTMLElement>('.dot.is-current');
    if (current) scrollIntoStrip(dots, current);
  }
  const element = h('div', { class: 'steps' }, sceneBox, card, bar);
  root.appendChild(element);

  // ───────────────────────────── karta ─────────────────────────────

  /** Części karty zależne od stanu — odświeżane bez przebudowy (żeby suwak nie gubił fokusu). */
  let dynamic: { refresh(): void; reveal(): void } | null = null;

  function rich(text: RichText, cls = 'rich'): HTMLElement {
    return h('div', { class: cls, html: renderRichHtml(text) });
  }

  function publishQuestion(): void {
    opts.onQuestion?.(renderRichHtml(resolve(lesson.question, stepper.stateAt(0), env)));
  }

  function predictBox(task: PredictTask, state: unknown): HTMLElement | null {
    const answer = answers[task.id];
    if (answer === undefined) return null;
    const grade = gradePredict(task, answer, state, env);
    return h(
      'section',
      { class: `predict-result is-${grade.verdictKind}` },
      h('h4', null, 'Twoje przewidywanie a wynik'),
      h(
        'dl',
        { class: 'predict-compare' },
        h('div', null, h('dt', null, 'Twoje przewidywanie'), h('dd', null, formatPredictAnswer(task.input, answer))),
        h('div', null, h('dt', null, 'Naprawdę'), h('dd', null, grade.truthText)),
      ),
      h('p', { class: 'verdict' }, h('span', { class: 'verdict-icon', 'aria-hidden': 'true' }, VERDICT_ICON[grade.verdictKind]), grade.verdict),
      grade.details.map((d) => rich(d)),
      rich(task.explanation),
    );
  }

  /** Predykcja z wynikiem odłożonym (PredictTask.revealAt): na razie samo przewidywanie i zapowiedź. */
  function deferredBox(task: PredictTask): HTMLElement | null {
    const answer = answers[task.id];
    if (answer === undefined) return null;
    const at = steps.findIndex((s) => s.id === task.revealAt);
    return h(
      'section',
      { class: 'predict-result is-deferred' },
      h('h4', null, 'Twoje przewidywanie'),
      h('dl', { class: 'predict-compare' }, h('div', null, h('dt', null, 'Twoje przewidywanie'), h('dd', null, formatPredictAnswer(task.input, answer)))),
      h('p', { class: 'muted' }, `Zestawimy je z wynikiem w kroku ${at + 1} („${steps[at]?.title ?? ''}”).`),
    );
  }

  /** Ramki predykcji na karcie kroku: własna predykcja kroku i predykcje odłożone do tego kroku. */
  function predictBoxes(step: Step<any>, state: unknown): Array<HTMLElement | null> {
    const out: Array<HTMLElement | null> = [];
    const own = step.predict;
    if (own) out.push(own.revealAt && own.revealAt !== step.id ? deferredBox(own) : predictBox(own, state));
    for (const s of steps) {
      if (s !== step && s.predict?.revealAt === step.id) out.push(predictBox(s.predict, state));
    }
    return out;
  }

  function renderGate(step: Step<any>, task: PredictTask): void {
    dynamic = null;
    setFormulas(null);
    const submit = h('button', { type: 'button', class: 'btn btn-primary', disabled: true }, 'Zatwierdź i zobacz');
    const input = createPredictInput(task.input, () => {
      submit.disabled = input.value() === null;
    });
    submit.addEventListener('click', () => {
      const value = input.value();
      if (value === null) return;
      answers[task.id] = value;
      gate = false;
      void advance();
    });
    // Enter w polu liczby zatwierdza — tak jak w zadaniach liczbowych
    input.element.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (ev.key !== 'Enter' || !(ev.target instanceof HTMLInputElement) || ev.target.type !== 'text') return;
      ev.preventDefault();
      if (!submit.disabled) submit.click();
    });
    setChildren(
      card,
      h('p', { class: 'card-kicker' }, `Zanim pójdziemy dalej · krok ${index + 1} z ${count}`),
      h('h3', { class: 'card-title' }, `Zgadnij: ${task.title}`),
      rich(task.prompt),
      h('div', { class: 'gate-input' }, input.element),
      h('div', { class: 'gate-actions' }, submit),
      h(
        'p',
        { class: 'muted small' },
        task.revealAt && task.revealAt !== step.id
          ? `Najpierw pomyśl, potem zobacz. Wynik wyjdzie z rachunku w kroku ${steps.findIndex((s) => s.id === task.revealAt) + 1} — tam zestawimy go z Twoim przewidywaniem.`
          : `Najpierw pomyśl, potem zobacz. Następny krok („${step.title}”) pokaże wynik i zestawi go z Twoim przewidywaniem.`,
      ),
      createHints(task.hints).element,
    );
    card.scrollTop = 0;
    // Na ekranie dotykowym fokus w polu otwiera klawiaturę, która zasłoniłaby pół karty — tam pole czeka na stuknięcie.
    if (!isTouchScreen()) {
      const first = input.element.querySelector<HTMLElement>('input');
      first?.focus({ preventScroll: true });
    }
  }

  function renderCard(pending = false): void {
    if (gate && index < count) {
      const step = steps[index];
      if (step.predict) {
        renderGate(step, step.predict);
        return;
      }
      gate = false;
    }
    if (index === 0) {
      dynamic = null;
      setFormulas(null);
      const question = rich(resolve(lesson.question, stepper.state, env), 'card-question rich');
      setChildren(
        card,
        h('p', { class: 'card-kicker' }, 'Pytanie'),
        question,
        h('p', { class: 'muted' }, 'Naciśnij „Zacznij” albo klawisz ', h('kbd', null, '→'), ', żeby przejść do pierwszego kroku.'),
      );
      card.scrollTop = 0;
      return;
    }

    const step = steps[index - 1];
    const what = h('div', { class: 'rich' });
    const why = h('div', { class: 'rich' });
    const whatSection = h('section', { class: 'card-block' }, h('h4', null, 'Co robimy'), what);
    const whySection = h('section', { class: 'card-block' }, h('h4', null, 'Po co'), why);
    const predictSlot = h('div', { class: 'card-slot' });
    const fv = createFormulaView({ onHover: (tags) => stage.setHighlight(tags) });
    setFormulas(fv);
    const live = h('div', { class: 'card-live' }, predictSlot, fv.element);

    let controls: ParamControls | null = null;
    let controlsBlock: HTMLElement | null = null;
    const ids = step.controls ?? [];
    const defs = lesson.params.filter((d) => ids.includes(d.id));
    if (defs.length > 0) {
      controls = createParamControls(defs, paramsAt(index), (id: string, value: ParamValue) => {
        userParams[id] = value;
        applyParams();
      });
      const reset = h(
        'button',
        {
          type: 'button',
          class: 'btn btn-small',
          onclick: () => {
            for (const d of defs) delete userParams[d.id];
            controls?.setValues(paramsAt(index));
            applyParams();
          },
        },
        'Przywróć wartości domyślne',
      );
      controlsBlock = h('section', { class: 'card-block card-controls' }, h('h4', null, 'Sprawdź sam'), controls.element, reset);
    }

    let revealed = !pending;
    const refresh = (): void => {
      const state = stepper.state;
      if (!revealed) {
        // W trakcie animacji karta nie cytuje wyniku kroku, zanim pokaże go scena: zamiast „Co robimy”
        // i „Po co” (liczonych ze stanu PO kroku) — zapowiedź liczona ze stanu PRZED krokiem.
        const lead = step.animate?.lead;
        what.innerHTML = renderRichHtml(lead !== undefined ? resolve(lead, stepper.stateAt(index - 1), env) : DEFAULT_LEAD);
        whySection.hidden = true;
        return;
      }
      whySection.hidden = false;
      what.innerHTML = renderRichHtml(resolve(step.what, state, env));
      why.innerHTML = renderRichHtml(resolve(step.why, state, env));
      setChildren(predictSlot, predictBoxes(step, state));
      fv.update(step.formulas ? step.formulas(state, env) : []);
    };
    dynamic = {
      refresh,
      reveal: () => {
        revealed = true;
        live.classList.remove('is-pending');
        refresh();
      },
    };
    live.classList.toggle('is-pending', pending);

    const done =
      index === count
        ? h(
            'section',
            { class: 'card-block card-done' },
            h('h4', null, 'To już wszystkie kroki'),
            h('p', null, 'Teraz sprawdź sam, kiedy to działa, a kiedy kłamie:'),
            h(
              'div',
              { class: 'card-done-links' },
              h('button', { type: 'button', class: 'btn btn-small', onclick: () => host.navigate(`#/lekcja/${lesson.id}/piaskownica`) }, 'Piaskownica'),
              h('button', { type: 'button', class: 'btn btn-small', onclick: () => host.navigate(`#/lekcja/${lesson.id}/pulapki`) }, 'Pułapki'),
              h('button', { type: 'button', class: 'btn btn-small', onclick: () => host.navigate(`#/lekcja/${lesson.id}/zadania`) }, 'Zadania'),
            ),
          )
        : null;

    setChildren(
      card,
      h('p', { class: 'card-kicker' }, `Krok ${index} z ${count}`),
      h('h3', { class: 'card-title' }, step.title),
      whatSection,
      whySection,
      live,
      controlsBlock,
      done,
    );
    refresh();
    card.scrollTop = 0;
  }

  /** Zmiana suwaka w bieżącym kroku: przelicz stan, narysuj, odśwież liczby na karcie. */
  function applyParams(): void {
    stopAuto();
    token += 1;
    busy = false;
    syncEnv(index);
    stage.render(lesson.view(stepper.state, env), { animate: true, maxDuration: 0.2 });
    dynamic?.reveal();
    updateBar();
  }

  // ───────────────────────────── pasek ─────────────────────────────

  const needsAnswer = (i: number): boolean => modelNeedsAnswer(lesson, answers, i);

  /** Czy do pozycji i wolno przeskoczyć kropką (odwiedzona i bez pominięcia pytania-predykcji). */
  const reachable = (i: number): boolean => modelReachable(lesson, answers, index, visited, i);

  function updateBar(): void {
    backBtn.disabled = index === 0 && !gate;
    nextBtn.disabled = gate || (index >= count && !busy);
    nextLabel.textContent = busy ? 'Pomiń' : index === 0 && !gate ? 'Zacznij' : index >= count ? 'Koniec' : 'Dalej';
    nextBtn.title = busy
      ? 'Przeskocz na koniec animacji'
      : gate
        ? 'Najpierw odpowiedz na pytanie na karcie obok'
        : index >= count
          ? 'To już ostatni krok'
          : 'Następny krok (klawisz →)';
    paintPlay();
    playBtn.setAttribute('aria-pressed', String(auto));
    playBtn.disabled = gate;
    const items: HTMLElement[] = [];
    for (let i = 0; i <= count; i++) {
      const title = i === 0 ? 'Pytanie' : `Krok ${i}: ${steps[i - 1].title}`;
      const ok = reachable(i);
      const dot = h(
        'button',
        {
          type: 'button',
          class: `dot${i === index ? ' is-current' : ''}${i <= visited ? ' is-visited' : ''}`,
          'aria-label': ok ? title : `${title} (jeszcze nieodwiedzony)`,
          'aria-current': i === index ? 'step' : null,
          title: ok ? title : `${title} — najpierw przejdź wcześniejsze kroki`,
          disabled: !ok,
          onclick: () => {
            if (i !== index || gate) jump(i);
          },
        },
        i === 0 ? '?' : String(i),
      );
      items.push(h('li', null, dot));
    }
    setChildren(dots, items);
    if (bar.classList.contains('is-more-open')) revealCurrentDot();
  }

  // ───────────────────────────── nawigacja ─────────────────────────────

  function mark(): void {
    visited = Math.max(visited, index);
    host.progress.markStep(lesson.id, index, count);
  }

  function goNext(): void {
    if (busy) {
      stage.skipPlay(); // kliknięcie w trakcie animacji = przeskok na jej koniec
      return;
    }
    if (gate || index >= count) return;
    const step = steps[index];
    if (step.predict && !(step.predict.id in answers)) {
      stopAuto();
      gate = true;
      renderCard();
      updateBar();
      return;
    }
    void advance();
  }

  async function advance(): Promise<void> {
    if (index >= count) return;
    const my = ++token;
    const envChanged = syncEnv(index + 1);
    const r = stepper.next();
    if (!r) return;
    index = r.index;
    gate = false;
    mark();
    const step = steps[index - 1];
    if (step.animate && !stage.instant) {
      const anim = step.animate;
      const frameEnv = env;
      if (envChanged) stage.render(lesson.view(r.prev, frameEnv), { animate: false });
      busy = true;
      renderCard(true);
      updateBar();
      await stage.play((t) => anim.frame(r.prev, r.state, t, frameEnv), anim.duration);
      if (my !== token || destroyed) return;
      busy = false;
      stage.render(lesson.view(r.state, env), { animate: false });
      dynamic?.reveal();
      updateBar();
    } else {
      stage.render(lesson.view(r.state, env), { animate: true });
      renderCard();
      updateBar();
    }
  }

  function jump(i: number): void {
    stopAuto();
    token += 1;
    busy = false;
    gate = false;
    stepper.goTo(i);
    index = stepper.index;
    syncEnv(index);
    stage.render(lesson.view(stepper.state, env), { animate: true, maxDuration: 0.25 });
    mark();
    renderCard();
    updateBar();
  }

  function goBack(): void {
    if (gate) {
      gate = false;
      renderCard();
      updateBar();
      return;
    }
    if (index > 0) jump(index - 1);
  }

  // ───────────────────────────── odtwarzanie ─────────────────────────────

  function sleep(seconds: number): Promise<void> {
    return new Promise((resolveSleep) => {
      wake = resolveSleep;
      wakeTimer = window.setTimeout(() => {
        wake = null;
        resolveSleep();
      }, seconds * 1000);
    });
  }

  /** Ile sekund zostało do następnego kroku przy odtwarzaniu (0 = nie odliczamy). */
  let autoLeft = 0;

  function paintPlay(): void {
    playIcon.textContent = auto ? '⏸' : '▶';
    playLabel.textContent = auto ? (autoLeft > 0 ? `Zatrzymaj (${autoLeft} s)` : 'Zatrzymaj') : 'Odtwórz';
    playCount.textContent = auto && autoLeft > 0 ? `${autoLeft} s` : '';
    playBtn.setAttribute('aria-label', auto ? 'Zatrzymaj' : 'Odtwórz');
  }

  /** Czeka `seconds`, pokazując odliczanie na przycisku; przerywa się razem z odtwarzaniem. */
  async function countdown(seconds: number, run: number): Promise<void> {
    let left = Math.round(seconds * 10) / 10;
    while (left > 0 && auto && run === autoRun && !destroyed) {
      autoLeft = Math.ceil(left);
      paintPlay();
      const chunk = left - (autoLeft - 1); // do najbliższej pełnej sekundy: 0 < chunk ≤ 1
      await sleep(chunk);
      left = Math.round((left - chunk) * 10) / 10;
    }
    if (run === autoRun) {
      autoLeft = 0;
      paintPlay();
    }
  }

  function stopAuto(): void {
    if (!auto) return;
    auto = false;
    autoLeft = 0;
    autoRun += 1;
    window.clearTimeout(wakeTimer);
    wake?.();
    wake = null;
    updateBar();
  }

  function toggleAuto(): void {
    if (auto) {
      stopAuto();
      return;
    }
    if (gate) return;
    if (index >= count && !busy) jump(0);
    auto = true;
    updateBar();
    void runAuto(++autoRun);
  }

  async function runAuto(run: number): Promise<void> {
    while (auto && run === autoRun && !destroyed) {
      if (busy) {
        await sleep(0.1);
        continue;
      }
      if (index >= count) break;
      if (needsAnswer(index + 1)) {
        goNext(); // otwiera pytanie i zatrzymuje odtwarzanie
        return;
      }
      const animated = !!steps[index].animate;
      await advance();
      if (!auto || run !== autoRun) return;
      // Przerwa na przeczytanie karty: liczona z długości „Co robimy” i „Po co” (ok. 200 słów na minutę).
      const pace = stage.instant ? 1 : speed;
      const step = steps[index - 1];
      const state = stepper.state;
      const read = readingPause([resolve(step.what, state, env), resolve(step.why, state, env)]);
      await countdown((read + (animated || stage.instant ? 0 : 0.6)) / pace, run);
    }
    if (run === autoRun) {
      auto = false;
      updateBar();
    }
  }

  // ───────────────────────────── klawisze ─────────────────────────────

  const onKey = (ev: KeyboardEvent): void => {
    if (!active || ev.defaultPrevented || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (isFormField(ev.target)) return;
    if (ev.key === 'ArrowRight') {
      goNext();
      ev.preventDefault();
    } else if (ev.key === 'ArrowLeft') {
      goBack();
      ev.preventDefault();
    } else if (ev.key === ' ' || ev.code === 'Space') {
      if (isActivatable(ev.target)) return; // spacja na przycisku naciska ten przycisk
      toggleAuto();
      ev.preventDefault();
    }
  };
  window.addEventListener('keydown', onKey);

  // ───────────────────────────── start ─────────────────────────────

  stage.render(lesson.view(stepper.state, env), { animate: false });
  host.progress.markStep(lesson.id, 0, count);
  publishQuestion();
  renderCard();
  updateBar();

  return {
    element,
    setActive(next) {
      active = next;
      if (!next) stopAuto();
      else stage.refresh();
    },
    destroy() {
      destroyed = true;
      stopAuto();
      token += 1;
      window.removeEventListener('keydown', onKey);
      setFormulas(null);
      stage.destroy();
      element.remove();
    },
  };
}

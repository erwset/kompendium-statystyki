/**
 * Zakładka „Zadania": lista zadań ze stanem i widok każdego rodzaju zadania.
 *
 * Ocenianie robią czyste funkcje z tasks.ts; tu jest tylko formularz, drabinka podpowiedzi,
 * werdykt z wyjaśnieniem i zapis wyniku (host.progress.recordTask).
 * Poprawność pokazujemy ikoną i słowem, nigdy samym kolorem.
 */
import type {
  CaseStudyTask,
  ChoiceTask,
  Env,
  FindErrorTask,
  Grade,
  Lesson,
  ManipulationTask,
  MethodTask,
  NumericTask,
  OrderTask,
  PlayerHost,
  PredictAnswer,
  PredictTask,
  RichText,
  Task,
  TaskKind,
  TaskRecord,
} from './types';
import { DEFAULT_SEED, makeEnv } from './env';
import { displayOrder, gradeManipulation, gradePredict, gradeTask, type TaskAnswer, VERDICT_EMPTY, VERDICT_UNREADABLE } from './tasks';
import { renderRichHtml, richToPlain } from './rich';
import { type DemoView, mountDemo } from './demoView';
import { createPredictInput, formatPredictAnswer } from './predictInput';
import { createHints } from './hints';
import { h, setChildren, uid } from './dom';

export interface TasksView {
  readonly element: HTMLElement;
  refresh(): void;
  destroy(): void;
}

type SimpleTask = Exclude<Task, CaseStudyTask>;

const KIND_LABEL: Record<TaskKind, string> = {
  wybor: 'Wybór',
  liczbowe: 'Liczbowe',
  predykcja: 'Predykcja',
  manipulacja: 'Manipulacja',
  kolejnosc: 'Kolejność',
  'znajdz-blad': 'Znajdź błąd',
  'dobierz-metode': 'Dobierz metodę',
  studium: 'Studium przypadku',
};

function rich(text: RichText, cls = 'rich'): HTMLElement {
  return h('div', { class: cls, html: renderRichHtml(text) });
}

/** Stan zadania słowem i ikoną. */
function statusOf(record: TaskRecord | undefined): { icon: string; text: string; cls: string } {
  if (!record) return { icon: '○', text: 'nierozwiązane', cls: 'is-open' };
  if (record.correct && record.hintsUsed === 0) return { icon: '✓', text: 'rozwiązane', cls: 'is-done' };
  if (record.correct) return { icon: '◐', text: 'rozwiązane z podpowiedziami', cls: 'is-hinted' };
  return { icon: '○', text: `nierozwiązane · prób: ${record.attempts}`, cls: 'is-open' };
}

// ───────────────────────────── formularze poszczególnych rodzajów ─────────────────────────────

interface Body {
  element: HTMLElement;
  /** Odpowiedź albo null, gdy jeszcze nic nie wskazano. */
  answer(): TaskAnswer | PredictAnswer | null;
  reset(): void;
  setDisabled(disabled: boolean): void;
}

function choiceBody(task: ChoiceTask, changed: () => void): Body {
  const name = uid('task');
  const inputs = task.options.map((o) => h('input', { type: task.multiple ? 'checkbox' : 'radio', name, value: o.id }));
  for (const input of inputs) input.addEventListener('change', changed);
  const element = h(
    'fieldset',
    { class: 'task-options' },
    h('legend', { class: 'sr-only' }, task.multiple ? 'Zaznacz wszystkie pasujące odpowiedzi' : 'Zaznacz jedną odpowiedź'),
    task.multiple ? h('p', { class: 'muted small' }, 'Może pasować więcej niż jedna odpowiedź.') : null,
    task.options.map((o, i) => h('label', { class: 'opt' }, inputs[i], rich(o.text, 'rich opt-text'))),
  );
  return {
    element,
    answer: () => {
      const picked = inputs.filter((i) => i.checked).map((i) => i.value);
      return picked.length ? picked : null;
    },
    reset: () => {
      for (const i of inputs) i.checked = false;
    },
    setDisabled: (d) => {
      for (const i of inputs) i.disabled = d;
    },
  };
}

function numericBody(task: NumericTask, changed: () => void, submit: () => void): Body {
  const id = uid('task');
  const field = h('input', {
    type: 'text',
    id,
    class: 'field task-number',
    inputmode: 'decimal',
    autocomplete: 'off',
    placeholder: task.unit?.trim() === '%' ? 'np. 30' : 'np. 0,3 albo 30% albo 18/60',
  });
  field.addEventListener('input', changed);
  field.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') submit();
  });
  const element = h(
    'div',
    { class: 'task-numeric' },
    h('label', { for: id }, 'Twoja odpowiedź'),
    field,
    task.unit ? h('span', { class: 'unit' }, task.unit) : null,
  );
  return {
    element,
    answer: () => (field.value.trim() === '' ? null : field.value),
    reset: () => {
      field.value = '';
    },
    setDisabled: (d) => {
      field.disabled = d;
    },
  };
}

function orderBody(task: OrderTask, changed: () => void): Body {
  const list = h('ol', { class: 'order' });
  const byId = new Map(task.items.map((it) => [it.id, it]));
  let dragging: HTMLElement | null = null;
  let disabled = false;

  function move(li: HTMLElement, delta: -1 | 1, focusBtn: 'up' | 'down'): void {
    const sibling = delta < 0 ? li.previousElementSibling : li.nextElementSibling;
    if (!sibling) return;
    if (delta < 0) list.insertBefore(li, sibling);
    else list.insertBefore(sibling, li);
    renumber();
    li.querySelector<HTMLElement>(`[data-move="${focusBtn}"]`)?.focus();
    changed();
  }

  function renumber(): void {
    Array.from(list.children).forEach((el, i) => {
      const li = el as HTMLElement;
      const text = richToPlain(byId.get(li.dataset.id!)?.text ?? '');
      const up = li.querySelector<HTMLButtonElement>('[data-move="up"]')!;
      const down = li.querySelector<HTMLButtonElement>('[data-move="down"]')!;
      up.disabled = disabled || i === 0;
      down.disabled = disabled || i === list.children.length - 1;
      up.setAttribute('aria-label', `Przesuń wyżej: ${text}`);
      down.setAttribute('aria-label', `Przesuń niżej: ${text}`);
    });
  }

  function build(order: string[]): void {
    setChildren(
      list,
      order.map((id) => {
        const li = h(
          'li',
          { class: 'order-item', draggable: 'true', dataset: { id } },
          h('span', { class: 'order-grip', 'aria-hidden': 'true', title: 'Przeciągnij, żeby zmienić miejsce' }, '⋮⋮'),
          rich(byId.get(id)?.text ?? id, 'rich order-text'),
          h(
            'span',
            { class: 'order-btns' },
            h('button', { type: 'button', class: 'btn btn-small', dataset: { move: 'up' }, onclick: () => move(li, -1, 'up') }, '↑'),
            h('button', { type: 'button', class: 'btn btn-small', dataset: { move: 'down' }, onclick: () => move(li, 1, 'down') }, '↓'),
          ),
        );
        li.addEventListener('dragstart', (ev: DragEvent) => {
          if (disabled) {
            ev.preventDefault();
            return;
          }
          dragging = li;
          li.classList.add('is-dragging');
          ev.dataTransfer?.setData('text/plain', id);
          if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
        });
        li.addEventListener('dragend', () => {
          li.classList.remove('is-dragging');
          dragging = null;
          renumber();
          changed();
        });
        li.addEventListener('dragover', (ev: DragEvent) => {
          if (!dragging || dragging === li) return;
          ev.preventDefault();
          const r = li.getBoundingClientRect();
          const before = ev.clientY < r.top + r.height / 2;
          list.insertBefore(dragging, before ? li : li.nextSibling);
        });
        return li;
      }),
    );
    renumber();
  }
  list.addEventListener('drop', (ev) => ev.preventDefault());
  build(displayOrder(task, DEFAULT_SEED));
  return {
    element: h('div', { class: 'task-order' }, h('p', { class: 'muted small' }, 'Ułóż od pierwszego kroku do ostatniego: strzałkami albo przeciągając.'), list),
    answer: () => Array.from(list.children).map((el) => (el as HTMLElement).dataset.id!),
    reset: () => build(displayOrder(task, DEFAULT_SEED)),
    setDisabled: (d) => {
      disabled = d;
      renumber();
    },
  };
}

function findErrorBody(task: FindErrorTask, changed: () => void): Body {
  const buttons = task.segments.map((s) =>
    h('button', { type: 'button', class: 'seg-btn', 'aria-pressed': 'false', dataset: { id: s.id } }, s.text),
  );
  for (const b of buttons) {
    b.addEventListener('click', () => {
      b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
      changed();
    });
  }
  const element = h(
    'div',
    { class: 'task-find' },
    task.context ? rich(task.context, 'rich task-context') : null,
    h('p', { class: 'muted small' }, 'Kliknij fragmenty wniosku, w których rozumowanie się psuje.'),
    h('div', { class: 'segs', role: 'group', 'aria-label': 'Wniosek analityka' }, buttons.flatMap((b) => [b, ' '])),
  );
  return {
    element,
    answer: () => {
      const picked = buttons.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.id!);
      return picked.length ? picked : null;
    },
    reset: () => {
      for (const b of buttons) b.setAttribute('aria-pressed', 'false');
    },
    setDisabled: (d) => {
      for (const b of buttons) b.disabled = d;
    },
  };
}

function methodBody(task: MethodTask, changed: () => void): Body {
  const selects = task.scenarios.map((s) => {
    const id = uid('task');
    const select = h(
      'select',
      { class: 'field', id, dataset: { id: s.id } },
      h('option', { value: '' }, '— wybierz —'),
      task.options.map((o) => h('option', { value: o.id }, o.label)),
    );
    select.addEventListener('change', changed);
    return { id, select, scenario: s };
  });
  const element = h(
    'ol',
    { class: 'task-method' },
    selects.map(({ id, select, scenario }) => h('li', null, h('label', { for: id, class: 'method-text' }, rich(scenario.text)), select)),
  );
  return {
    element,
    answer: () => {
      if (selects.some(({ select }) => select.value === '')) return null;
      const out: Record<string, string> = {};
      for (const { select, scenario } of selects) out[scenario.id] = select.value;
      return out;
    },
    reset: () => {
      for (const { select } of selects) select.value = '';
    },
    setDisabled: (d) => {
      for (const { select } of selects) select.disabled = d;
    },
  };
}

// ───────────────────────────── karta jednego zadania ─────────────────────────────

interface CardContext {
  lesson: Lesson;
  host: PlayerHost;
}

interface TaskCard {
  element: HTMLElement;
  refresh(): void;
  destroy(): void;
}

interface CardOptions {
  /** Nagłówek nad tytułem (np. „Etap 2 z 3"). */
  kicker?: string;
  /** Po każdej ocenionej próbie. */
  onAttempt?(correct: boolean, hintsUsed: number): void;
}

function verdictBox(kind: 'ok' | 'near' | 'no', verdict: string, children: Array<HTMLElement | null>): HTMLElement {
  const icon = kind === 'ok' ? '✓' : kind === 'near' ? '≈' : '✗';
  return h(
    'section',
    { class: `result is-${kind}`, role: 'status', tabindex: '-1' },
    h('p', { class: 'verdict' }, h('span', { class: 'verdict-icon', 'aria-hidden': 'true' }, icon), verdict),
    children,
  );
}

function createTaskCard(task: SimpleTask, ctx: CardContext, opts: CardOptions = {}): TaskCard {
  const { lesson, host } = ctx;
  const seed = lesson.defaultSeed ?? DEFAULT_SEED;
  const resultSlot = h('div', { class: 'task-result' });
  const check = h('button', { type: 'button', class: 'btn btn-primary' }, task.kind === 'predykcja' ? 'Zatwierdź i zobacz' : 'Sprawdź');
  const retry = h('button', { type: 'button', class: 'btn', hidden: true }, 'Spróbuj ponownie');
  const revealBtn = h('button', { type: 'button', class: 'btn', hidden: true }, 'Pokaż rozwiązanie');
  const hints = createHints(task.hints);
  let demo: DemoView | null = null;
  let graded = false;
  /** Użytkownik zobaczył rozwiązanie — kolejne trafienie liczy się jak rozwiązanie z wszystkimi podpowiedziami. */
  let revealed = false;
  /** Odsłania rozwiązanie ostatniej błędnej próby (ustawiane w grade). */
  let pendingReveal: (() => void) | null = null;

  const changed = (): void => {
    if (!graded) check.disabled = body.answer() === null;
  };

  // ── manipulacja: scena od razu, status na żywo ──
  const liveStatus = h('div', { class: 'task-live rich', 'aria-live': 'polite' });
  const demoSlot = h('div', { class: 'task-demo' });

  let body: Body;
  switch (task.kind) {
    case 'wybor':
      body = choiceBody(task, changed);
      break;
    case 'liczbowe':
      body = numericBody(task, changed, () => check.click());
      break;
    case 'kolejnosc':
      body = orderBody(task, changed);
      break;
    case 'znajdz-blad':
      body = findErrorBody(task, changed);
      break;
    case 'dobierz-metode':
      body = methodBody(task, changed);
      break;
    case 'predykcja': {
      const input = createPredictInput(task.input, changed);
      body = {
        element: h('div', { class: 'task-predict' }, input.element),
        answer: () => input.value(),
        reset: () => undefined,
        setDisabled: (d) => input.setDisabled(d),
      };
      break;
    }
    case 'manipulacja':
      body = {
        element: h('div', { class: 'task-manip' }, h('p', { class: 'muted small' }, 'Ustaw suwaki w scenie poniżej, a potem naciśnij „Sprawdź”.')),
        answer: () => 'stan',
        reset: () => undefined,
        setDisabled: () => undefined,
      };
      break;
  }

  /** Podpowiedzi do zapisu: podejrzane rozwiązanie liczy się jak cała drabinka podpowiedzi. */
  const hintsForRecord = (): number => (revealed ? Math.max(hints.used(), task.hints.length) : hints.used());

  function record(correct: boolean): void {
    const used = hintsForRecord();
    host.progress.recordTask(lesson.id, task.id, { correct, hintsUsed: used });
    // kolejka powtórek: błędna odpowiedź dodaje zadanie, poprawna je usuwa (magazyn może tego nie umieć)
    host.progress.noteAnswer?.(lesson.id, task.id, { correct, title: task.title, excerpt: richToPlain(task.prompt) });
    opts.onAttempt?.(correct, used);
  }

  function show(box: HTMLElement): void {
    setChildren(resultSlot, box);
    box.focus({ preventScroll: true });
    box.scrollIntoView({ block: 'nearest' });
  }

  function explanation(extra: HTMLElement | null = null): HTMLElement {
    return h('div', { class: 'result-expl' }, h('h5', null, 'Wyjaśnienie'), rich(task.explanation), extra);
  }

  function predictResult(t: PredictTask, answer: PredictAnswer, state: unknown, env: Env): { box: HTMLElement; correct: boolean } {
    const g = gradePredict(t, answer, state, env);
    const kind = g.verdictKind === 'trafione' ? 'ok' : g.verdictKind === 'blisko' ? 'near' : 'no';
    const box = verdictBox(kind, g.verdict, [
      h(
        'dl',
        { class: 'predict-compare' },
        h('div', null, h('dt', null, 'Twoje przewidywanie'), h('dd', null, formatPredictAnswer(t.input, answer))),
        h('div', null, h('dt', null, 'Naprawdę'), h('dd', null, g.truthText)),
      ),
      ...g.details.map((d) => rich(d)),
      explanation(),
    ]);
    return { box, correct: g.verdictKind !== 'daleko' };
  }

  function grade(): void {
    const answer = body.answer();
    if (answer === null) return;

    if (task.kind === 'predykcja') {
      const predictAnswer = answer as PredictAnswer;
      let first = true;
      const paint = (state: unknown, env: Env): void => {
        const r = predictResult(task, predictAnswer, state, env);
        if (first) {
          first = false;
          show(r.box);
          record(r.correct);
        } else {
          setChildren(resultSlot, r.box); // zmiana ziarna/suwaków po odpowiedzi: prawda liczona od nowa
        }
      };
      if (task.demo) {
        demoSlot.hidden = false;
        demo = mountDemo(demoSlot, task.demo, { seed, onState: paint });
      } else {
        paint(undefined, makeEnv(seed, {}));
      }
    } else if (task.kind === 'manipulacja') {
      if (!demo) return;
      const g = gradeManipulation(task, demo.getState(), demo.getEnv());
      show(verdictBox(g.ok ? 'ok' : 'no', g.ok ? 'Dobrze' : 'Jeszcze nie', [rich(g.status), g.ok ? explanation() : null]));
      record(g.ok);
      if (!g.ok) {
        // przy manipulacji próbujemy dalej na tej samej scenie — bez blokowania
        retry.hidden = true;
        return;
      }
    } else {
      const g: Grade = gradeTask(task, answer as TaskAnswer);
      if (g.verdict === VERDICT_EMPTY || g.verdict === VERDICT_UNREADABLE) {
        // to nie była próba: tylko podpowiadamy, jak wpisać odpowiedź
        show(verdictBox('no', g.verdict, g.details.map((d) => rich(d))));
        return;
      }
      // Pełne rozumowanie, wyjaśnienie i rozwiązanie od razu tylko po trafieniu. Po błędnej próbie —
      // sama informacja zwrotna, a rozwiązanie na życzenie (przycisk „Pokaż rozwiązanie”), żeby zostało coś do myślenia.
      const reasoning = (): HTMLElement | null =>
        task.kind === 'znajdz-blad'
          ? h('div', { class: 'result-reasoning' }, h('h5', null, 'Poprawne rozumowanie'), rich((task as FindErrorTask).correctReasoning))
          : null;
      if (g.correct) {
        show(verdictBox('ok', g.verdict, [...g.details.map((d) => rich(d)), ...(g.solution ?? []).map((d) => rich(d)), explanation(reasoning())]));
      } else {
        const box = verdictBox('no', g.verdict, g.details.map((d) => rich(d)));
        show(box);
        pendingReveal = () => {
          box.append(
            h('div', { class: 'result-solution' }, h('h5', null, 'Rozwiązanie'), (g.solution ?? []).map((d) => rich(d))),
            explanation(reasoning()),
          );
          box.focus({ preventScroll: true });
        };
        revealBtn.hidden = false;
      }
      record(g.correct);
    }
    graded = true;
    body.setDisabled(true);
    check.hidden = true;
    retry.hidden = false;
  }

  check.addEventListener('click', grade);
  revealBtn.addEventListener('click', () => {
    if (!pendingReveal) return;
    pendingReveal();
    pendingReveal = null;
    revealBtn.hidden = true;
    if (!revealed) {
      revealed = true;
      // zapis od razu (bez liczenia próby), żeby podejrzenie przetrwało przejście do innego zadania
      host.progress.recordTask(lesson.id, task.id, { correct: false, hintsUsed: hintsForRecord(), countAttempt: false });
    }
  });
  retry.addEventListener('click', () => {
    graded = false;
    pendingReveal = null;
    revealBtn.hidden = true;
    setChildren(resultSlot);
    body.setDisabled(false);
    if (task.kind !== 'predykcja' || !task.demo) body.reset();
    if (task.kind === 'predykcja' && demo) {
      demo.destroy();
      demo = null;
      demoSlot.hidden = true;
    }
    check.hidden = false;
    retry.hidden = true;
    changed();
  });

  // W zadaniu liczbowym scena (z której się odczytuje) stoi nad polem odpowiedzi, a pole tuż nad „Sprawdź”.
  const numericDemo = task.kind === 'liczbowe' && !!task.demo;
  const element = h(
    'article',
    { class: 'task-card' },
    h('p', { class: 'card-kicker' }, opts.kicker ? `${opts.kicker} · ${KIND_LABEL[task.kind]}` : KIND_LABEL[task.kind]),
    h('h3', { class: 'card-title' }, task.title),
    rich(task.prompt, 'rich task-prompt'),
    numericDemo ? demoSlot : null,
    body.element,
    task.kind === 'manipulacja' || (task.kind === 'predykcja' && task.demo) ? demoSlot : null,
    h('div', { class: 'task-actions' }, check, retry, revealBtn),
    resultSlot,
    hints.element,
  );

  if (task.kind === 'manipulacja') {
    const t: ManipulationTask = task;
    demo = mountDemo(demoSlot, t.demo, {
      seed,
      header: h('div', { class: 'task-live-box' }, h('span', { class: 'task-live-label' }, 'Teraz'), liveStatus),
      onState: (state, env) => {
        const g = gradeManipulation(t, state, env);
        liveStatus.innerHTML = renderRichHtml(g.status);
        liveStatus.parentElement?.classList.toggle('is-ok', g.ok);
      },
    });
  } else if (task.kind === 'predykcja' && task.demo) {
    demoSlot.hidden = true; // scena zdradziłaby odpowiedź — pokazujemy ją dopiero po przewidywaniu
  } else if (task.kind === 'liczbowe' && task.demo) {
    // rysunek do odczytania przed odpowiedzią; odpowiedź jest stała, więc bez zmiany ziarna
    demo = mountDemo(demoSlot, task.demo, { seed, showSeed: false });
  }
  changed();

  return {
    element,
    refresh: () => demo?.refresh(),
    destroy() {
      demo?.destroy();
      demo = null;
    },
  };
}

// ───────────────────────────── studium przypadku ─────────────────────────────

function createStudyCard(task: CaseStudyTask, ctx: CardContext, onChange: () => void): TaskCard {
  const { lesson, host } = ctx;
  const stagesBox = h('div', { class: 'study-stages' });
  const summary = h('div', { class: 'study-summary' });
  const cards: TaskCard[] = [];
  const total = task.stages.length;
  const hints = createHints(task.hints);

  function attempted(i: number): boolean {
    return host.progress.get(lesson.id).tasks[task.stages[i].id] !== undefined;
  }

  function finishIfDone(): void {
    const records = host.progress.get(lesson.id).tasks;
    const all = task.stages.map((s) => records[s.id]);
    if (all.some((r) => r === undefined)) return;
    const correct = all.every((r) => r!.correct);
    const hintsUsed = all.reduce((sum, r) => sum + r!.hintsUsed, 0) + hints.used();
    const before = records[task.id];
    if (!before || before.correct !== correct) host.progress.recordTask(lesson.id, task.id, { correct, hintsUsed });
    setChildren(
      summary,
      h(
        'section',
        { class: `result ${correct ? 'is-ok' : 'is-near'}` },
        h(
          'p',
          { class: 'verdict' },
          h('span', { class: 'verdict-icon', 'aria-hidden': 'true' }, correct ? '✓' : '≈'),
          correct ? 'Studium ukończone — wszystkie etapy rozwiązane' : 'Wszystkie etapy za Tobą — do niektórych warto wrócić',
        ),
        h('div', { class: 'result-expl' }, h('h5', null, 'Podsumowanie'), rich(task.explanation)),
      ),
    );
    onChange();
  }

  function addStage(i: number, scroll: boolean): void {
    if (i >= total || cards[i]) return;
    const card = createTaskCard(task.stages[i], ctx, {
      kicker: `Etap ${i + 1} z ${total}`,
      onAttempt: () => {
        onChange();
        if (i + 1 < total && !cards[i + 1]) addStage(i + 1, false);
        finishIfDone();
      },
    });
    cards[i] = card;
    stagesBox.appendChild(card.element);
    if (scroll) card.element.scrollIntoView({ block: 'nearest' });
  }

  // odblokowane są etapy już próbowane i pierwszy jeszcze nietknięty
  let i = 0;
  for (;;) {
    addStage(i, false);
    if (i + 1 >= total || !attempted(i)) break;
    i += 1;
  }
  const locked = h('p', { class: 'muted small study-locked' });
  const paintLocked = (): void => {
    const left = total - cards.filter(Boolean).length;
    locked.textContent = left > 0 ? `Kolejne etapy (${left}) odblokują się po odpowiedzi na bieżący.` : '';
    locked.hidden = left === 0;
  };
  const observer = new MutationObserver(paintLocked);
  observer.observe(stagesBox, { childList: true });
  paintLocked();

  const element = h(
    'article',
    { class: 'task-card study' },
    h('p', { class: 'card-kicker' }, KIND_LABEL.studium),
    h('h3', { class: 'card-title' }, task.title),
    rich(task.prompt, 'rich task-prompt'),
    rich(task.intro, 'rich study-intro'),
    hints.element,
    stagesBox,
    locked,
    summary,
  );
  finishIfDone();

  return {
    element,
    refresh: () => cards.forEach((c) => c.refresh()),
    destroy() {
      observer.disconnect();
      cards.forEach((c) => c.destroy());
    },
  };
}

// ───────────────────────────── zakładka ─────────────────────────────

export function mountTasks(root: HTMLElement, lesson: Lesson, host: PlayerHost): TasksView {
  const list = h('div', { class: 'side-list', role: 'tablist', 'aria-label': 'Zadania', 'aria-orientation': 'horizontal' });
  const detail = h('div', { class: 'task-detail', role: 'tabpanel' });
  const element = h('div', { class: 'tasks' }, list, detail);
  root.appendChild(element);
  const ctx: CardContext = { lesson, host };
  let card: TaskCard | null = null;
  let current = -1;

  const items = lesson.tasks.map((task, i) => {
    const icon = h('span', { class: 'side-num', 'aria-hidden': 'true' });
    const status = h('span', { class: 'side-status' });
    const item = h(
      'button',
      { type: 'button', class: 'side-item', role: 'tab', onclick: () => select(i) },
      icon,
      h('span', { class: 'side-title' }, h('span', null, `${i + 1}. ${task.title}`), h('span', { class: 'side-kind' }, KIND_LABEL[task.kind], ' · ', status)),
    );
    list.appendChild(item);
    return { item, icon, status };
  });

  function paintList(): void {
    const records = host.progress.get(lesson.id).tasks;
    lesson.tasks.forEach((task, i) => {
      const s = statusOf(records[task.id]);
      items[i].icon.textContent = s.icon;
      items[i].status.textContent = s.text;
      items[i].item.classList.remove('is-open', 'is-done', 'is-hinted');
      items[i].item.classList.add(s.cls);
    });
  }

  function select(i: number): void {
    if (i === current) return;
    current = i;
    card?.destroy();
    card = null;
    items.forEach(({ item }, k) => {
      item.setAttribute('aria-selected', String(k === i));
      item.tabIndex = k === i ? 0 : -1;
    });
    const task = lesson.tasks[i];
    if (!task) {
      setChildren(detail, h('p', { class: 'muted' }, 'Ta lekcja nie ma jeszcze zadań.'));
      return;
    }
    card = task.kind === 'studium' ? createStudyCard(task, ctx, paintList) : createTaskCard(task, ctx, { onAttempt: paintList });
    setChildren(detail, card.element);
    detail.scrollTop = 0;
    card.refresh();
  }

  list.addEventListener('keydown', (ev) => {
    // pasek jest poziomy; strzałki pionowe zostają dla przyzwyczajonych do dawnej listy bocznej
    const forward = ev.key === 'ArrowRight' || ev.key === 'ArrowDown';
    if (!forward && ev.key !== 'ArrowLeft' && ev.key !== 'ArrowUp') return;
    const n = lesson.tasks.length;
    if (n === 0) return;
    const next = (current + (forward ? 1 : n - 1)) % n;
    select(next);
    items[next].item.focus();
    ev.preventDefault();
  });

  const unsubscribe = host.progress.subscribe(paintList);
  paintList();
  select(0);

  return {
    element,
    refresh: () => card?.refresh(),
    destroy() {
      unsubscribe();
      card?.destroy();
      element.remove();
    },
  };
}

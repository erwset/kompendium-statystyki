/**
 * Narzędzie „Kalkulator liczebności”: pięć trybów (średnia, odsetek, percentyl, rzadkie zdarzenie, różnica dwóch grup),
 * wzór słowny z podstawionymi liczbami, wynik zaokrąglony w górę, symulacja z ziarnem i odnośniki do lekcji.
 * Widok budowany przez h() i textContent — żadnego innerHTML z danymi. Rachunki w model.ts.
 */
import './style.css';
import { Disposer, h, setChildren, uid } from '../../engine/dom';
import { fmtInt } from '../../engine/format';
import type { Tool, ToolContext } from '../types';
import {
  DEFAULT_SEED,
  DEFAULT_SIMS,
  MODES,
  SIM_COUNTS,
  SPECS,
  calculate,
  defaultRaw,
  fieldVisible,
  parseSeed,
  pct,
  readInputs,
  simPlan,
  simulate,
  type Calc,
  type Mode,
} from './model';

function isMode(x: string | undefined): x is Mode {
  return x !== undefined && (MODES as readonly string[]).includes(x);
}

function mount(el: HTMLElement, ctx: ToolContext): () => void {
  const disposer = new Disposer();
  let mode: Mode = isMode(ctx.arg) ? ctx.arg : 'srednia';
  const raws: Record<Mode, Record<string, string>> = {
    srednia: defaultRaw('srednia'),
    odsetek: defaultRaw('odsetek'),
    percentyl: defaultRaw('percentyl'),
    rzadkie: defaultRaw('rzadkie'),
    roznica: defaultRaw('roznica'),
  };
  let seed = DEFAULT_SEED;
  let sims = DEFAULT_SIMS;
  let calc: Calc | null = null;
  let timer: number | undefined;
  let alive = true;

  const lessonLink = (lessonId: string, why: string): HTMLElement => {
    const title = ctx.lessonTitle(lessonId) ?? '';
    const label = `${lessonId} ${title}`.trim();
    const link = ctx.lessonAvailable(lessonId)
      ? h(
          'a',
          {
            class: 'kl-ref',
            href: `#/lekcja/${lessonId}`,
            onclick: (e: MouseEvent) => {
              e.preventDefault();
              ctx.navigate(`#/lekcja/${lessonId}`);
            },
          },
          label,
        )
      : h('span', { class: 'kl-ref kl-ref-off' }, label);
    return h('li', { class: 'kl-lesson' }, link, h('span', { class: 'kl-why' }, ` — ${why}`));
  };

  // ── przełącznik trybów ──
  const modeButtons = new Map<Mode, HTMLButtonElement>();
  const modeBar = h(
    'div',
    { class: 'kl-modes', role: 'group', 'aria-label': 'Tryb kalkulatora' },
    MODES.map((m) => {
      const b = h('button', { type: 'button', class: 'kl-mode', onclick: () => setMode(m) }, SPECS[m].title);
      modeButtons.set(m, b);
      return b;
    }),
  );

  const question = h('p', { class: 'kl-question' });
  const fieldsBox = h('div', { class: 'kl-fields' });
  const errorBox = h('p', { class: 'kl-error', role: 'alert' });

  const headline = h('p', { class: 'kl-headline', 'aria-live': 'polite' });
  const wordFormula = h('p', { class: 'kl-formula kl-formula-words' });
  const substituted = h('p', { class: 'kl-formula kl-formula-nums' });
  const notes = h('ul', { class: 'kl-notes' });
  const promise = h('p', { class: 'kl-promise' });
  const resultBox = h(
    'section',
    { class: 'kl-panel kl-result' },
    h('h3', { class: 'kl-sub' }, 'Wynik'),
    headline,
    h('p', { class: 'kl-label' }, 'Wzór słownie'),
    wordFormula,
    h('p', { class: 'kl-label' }, 'Z podstawionymi liczbami'),
    substituted,
    promise,
    notes,
  );

  // ── symulacja ──
  const seedId = uid('kl-seed');
  const seedInput = h('input', { id: seedId, class: 'kl-input kl-seed', type: 'text', inputmode: 'numeric', autocomplete: 'off', value: String(seed) });
  const seedMsg = h('p', { class: 'kl-muted', 'aria-live': 'polite' });
  const simsId = uid('kl-sims');
  const simsSelect = h(
    'select',
    { id: simsId, class: 'kl-input kl-select-small' },
    SIM_COUNTS.map((c) => h('option', { value: String(c), selected: c === sims }, fmtInt(c))),
  );
  const simButton = h('button', { type: 'button', class: 'kl-btn' }, 'Sprawdź symulacją');
  const simOut = h('div', { class: 'kl-sim-out', 'aria-live': 'polite' });
  const simBox = h(
    'section',
    { class: 'kl-panel' },
    h('h3', { class: 'kl-sub' }, 'Sprawdź symulacją'),
    h('p', { class: 'kl-muted' }, 'Komputer wiele razy losuje dane ze świata o podanych parametrach, stosuje wyliczoną liczbę sesji i liczy, jak często metoda zadziałała. Ziarno (seed) ustala losowanie — to samo ziarno daje ten sam wynik.'),
    h(
      'div',
      { class: 'kl-row' },
      h('div', { class: 'kl-field kl-field-inline' }, h('label', { class: 'kl-label', for: seedId }, 'Ziarno'), seedInput),
      h('div', { class: 'kl-field kl-field-inline' }, h('label', { class: 'kl-label', for: simsId }, 'Powtórzeń'), simsSelect),
      simButton,
    ),
    seedMsg,
    simOut,
  );

  const lessonsList = h('ul', { class: 'kl-lessons' });
  const lessonsBox = h('section', { class: 'kl-panel' }, h('h3', { class: 'kl-sub' }, 'Lekcje, które tego uczą'), lessonsList);

  const root = h(
    'div',
    { class: 'kl' },
    h('h2', { class: 'kl-title' }, 'Kalkulator liczebności'),
    h('p', { class: 'kl-lead' }, 'Ile sesji trzeba zebrać, żeby wynik był dość dokładny albo żeby test wykrył różnicę. Każdy wynik ma wzór słowny z liczbami i symulację, która go sprawdza.'),
    modeBar,
    h('section', { class: 'kl-panel' }, question, fieldsBox, errorBox),
    resultBox,
    simBox,
    lessonsBox,
  );

  // ── pola trybu ──
  const inputs = new Map<string, HTMLInputElement | HTMLSelectElement>();

  let fieldsDisposer = new Disposer();
  disposer.add(() => fieldsDisposer.dispose());

  function buildFields(): void {
    fieldsDisposer.dispose();
    fieldsDisposer = new Disposer();
    inputs.clear();
    const raw = raws[mode];
    const rows = SPECS[mode].fields
      .filter((f) => fieldVisible(f, raw))
      .map((f) => {
        const id = uid('kl-f');
        const hintId = uid('kl-h');
        let control: HTMLInputElement | HTMLSelectElement;
        if (f.kind === 'select') {
          control = h(
            'select',
            { id, class: 'kl-input', 'aria-describedby': hintId },
            (f.options ?? []).map((o) => h('option', { value: o.value, selected: o.value === raw[f.key] }, o.label)),
          );
          fieldsDisposer.listen(control, 'change', () => {
            raws[mode][f.key] = control.value;
            // pola wyboru mogą pokazać albo schować inne pola
            if (SPECS[mode].fields.some((x) => x.showIf && f.key in x.showIf)) {
              buildFields();
              const again = inputs.get(f.key);
              if (again) again.focus();
            }
            update();
          });
        } else {
          control = h('input', {
            id,
            class: 'kl-input',
            type: 'text',
            inputmode: f.kind === 'int' ? 'numeric' : 'decimal',
            autocomplete: 'off',
            spellcheck: 'false',
            value: raw[f.key] ?? f.def,
            'aria-describedby': hintId,
          });
          fieldsDisposer.listen(control, 'input', () => {
            raws[mode][f.key] = control.value;
            update();
          });
        }
        inputs.set(f.key, control);
        return h('div', { class: 'kl-field' }, h('label', { class: 'kl-label', for: id }, f.label), control, h('p', { id: hintId, class: 'kl-hint' }, f.hint));
      });
    setChildren(fieldsBox, rows);
  }

  function setMode(m: Mode): void {
    mode = m;
    for (const [k, b] of modeButtons) {
      b.setAttribute('aria-pressed', k === m ? 'true' : 'false');
      b.classList.toggle('kl-mode-on', k === m);
    }
    question.textContent = SPECS[m].question;
    setChildren(lessonsList, SPECS[m].lessons.map((l) => lessonLink(l.id, l.why)));
    buildFields();
    update();
  }

  function clearSim(): void {
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timer = undefined;
    }
    setChildren(simOut);
    simButton.disabled = calc === null || !Number.isFinite(calc.simTarget);
  }

  function update(): void {
    for (const c of inputs.values()) c.removeAttribute('aria-invalid');
    const r = readInputs(mode, raws[mode]);
    if (!r.ok) {
      calc = null;
      errorBox.textContent = r.error;
      errorBox.hidden = false;
      inputs.get(r.key)?.setAttribute('aria-invalid', 'true');
      resultBox.hidden = true;
      clearSim();
      return;
    }
    errorBox.hidden = true;
    let c: Calc;
    try {
      c = calculate(mode, r.v);
    } catch (err) {
      calc = null;
      errorBox.textContent = `Nie da się policzyć dla tych wartości: ${err instanceof Error ? err.message : String(err)}`;
      errorBox.hidden = false;
      resultBox.hidden = true;
      clearSim();
      return;
    }
    calc = c;
    resultBox.hidden = false;
    headline.textContent = c.headline;
    wordFormula.textContent = c.wordFormula;
    substituted.textContent = c.substituted;
    promise.textContent = c.promise;
    promise.hidden = c.promise === '';
    setChildren(notes, c.notes.map((n) => h('li', null, n)));
    clearSim();
  }

  function runSim(): void {
    const s = parseSeed(seedInput.value);
    if (s === null) {
      seedMsg.textContent = 'Ziarno: wpisz liczbę całkowitą bez znaku (np. 2026).';
      seedInput.setAttribute('aria-invalid', 'true');
      return;
    }
    seedInput.removeAttribute('aria-invalid');
    seedMsg.textContent = '';
    seed = s;
    const c = calc;
    if (!c) return;
    const plan = simPlan(c, sims);
    if (plan.blocked) {
      setChildren(simOut, h('p', { class: 'kl-muted' }, 'Ta symulacja jest za duża, żeby policzyć ją w przeglądarce (za dużo sesji na powtórzenie). Rachunek wyżej wystarczy; sprawdź mniejszy przypadek.'));
      return;
    }
    simButton.disabled = true;
    setChildren(simOut, h('p', { class: 'kl-muted' }, `Liczę ${fmtInt(plan.trials)} powtórzeń…`));
    // oddajemy przeglądarce klatkę, żeby napis „Liczę…” zdążył się pokazać
    timer = window.setTimeout(() => {
      timer = undefined;
      if (!alive || calc !== c) return;
      const out = simulate(c, seed, plan.trials);
      const bar = h('div', { class: 'kl-bar', role: 'img', 'aria-label': `Osiągnięto ${pct(out.share, 1)}, cel ${pct(out.target, 1)}` });
      const fill = h('div', { class: 'kl-bar-fill' });
      fill.style.width = `${Math.max(0, Math.min(100, out.share * 100))}%`;
      const mark = h('div', { class: 'kl-bar-target' });
      mark.style.left = `${Math.max(0, Math.min(100, out.target * 100))}%`;
      bar.append(fill, mark);
      setChildren(
        simOut,
        h('p', { class: 'kl-sim-main' }, out.text),
        bar,
        h('p', { class: 'kl-legend' }, h('span', { class: 'kl-key kl-key-fill' }), ' osiągnięte w symulacji  ', h('span', { class: 'kl-key kl-key-target' }), ' obietnica rachunku'),
        h('p', { class: `kl-verdict kl-verdict-${out.verdict}` }, out.verdictText),
        plan.reduced ? h('p', { class: 'kl-muted' }, `Liczba powtórzeń zmniejszona do ${fmtInt(plan.trials)}, żeby nie przeciążyć telefonu.`) : null,
        h('p', { class: 'kl-muted' }, `Ziarno ${fmtInt(seed)}. Inne ziarno — inne losowanie, ten sam rachunek.`),
      );
      simButton.disabled = false;
    }, 30);
  }

  disposer.listen(simButton, 'click', runSim);
  disposer.listen(simsSelect, 'change', () => {
    sims = Number(simsSelect.value);
    clearSim();
  });
  disposer.listen(seedInput, 'input', () => clearSim());

  errorBox.hidden = true;
  setChildren(el, root);
  setMode(mode);

  return () => {
    alive = false;
    if (timer !== undefined) window.clearTimeout(timer);
    disposer.dispose();
    inputs.clear();
    setChildren(el);
  };
}

const tool: Tool = {
  id: 'kalkulator-liczebnosci',
  title: 'Kalkulator liczebności',
  summary: 'Ile sesji potrzeba — z symulacją, która to sprawdza.',
  mount,
};

export default tool;

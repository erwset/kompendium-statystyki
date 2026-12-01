/**
 * Narzędzie „Drzewo wyboru testu”: pytania po kolei → karta części 8, ścieżka z cofaniem,
 * wyszukiwarka kart po nazwie testu i ćwiczenie z losową sytuacją ze Stacji (ziarno widoczne i zmienialne).
 * Widok budowany przez h() i textContent — żadnego innerHTML z danymi.
 */
import './style.css';
import { clear, h, setChildren } from '../../engine/dom';
import { fmtCount, fmtInt } from '../../engine/format';
import type { Tool, ToolContext } from '../types';
import {
  DEFAULT_SEED,
  LEVELS,
  WHY,
  drawScenario,
  levelTitle,
  nextLevel,
  optionsFor,
  pathOf,
  resultFor,
  scenarioVerdict,
  searchCards,
  showsSmallCountsCalc,
  smallCounts,
  smallCountsHint,
  textSegments,
  type CardInfo,
  type Choice,
  type DrawnScenario,
  type LevelId,
} from './model';
import { SECOND } from '../../lessons/7.14/model';

const TREE_LESSON = '7.14';
const SEARCH_LIMIT = 30;

function mount(el: HTMLElement, ctx: ToolContext): () => void {
  let choices: Choice[] = [];
  let seed = DEFAULT_SEED;
  let drawn: DrawnScenario | null = null;
  let disposed = false;

  const lessonLink = (id: string, label?: string): HTMLElement => {
    const text = label ?? id;
    if (!ctx.lessonAvailable(id)) return h('span', { class: 'dt-ref dt-ref-off', title: 'Lekcja jeszcze niedostępna' }, text);
    return h(
      'a',
      {
        class: 'dt-ref',
        href: `#/lekcja/${id}`,
        onclick: (e: MouseEvent) => {
          e.preventDefault();
          ctx.navigate(`#/lekcja/${id}`);
        },
      },
      text,
    );
  };

  /** Tekst z numerami lekcji zamienionymi na odnośniki. */
  const richText = (text: string): Array<Node | string> =>
    textSegments(text).map((s) => ('ref' in s ? lessonLink(s.ref) : s.text));

  const titleOf = (c: CardInfo): string => ctx.lessonTitle(c.id) ?? c.title;

  const cardView = (c: CardInfo, main: boolean): HTMLElement =>
    h(
      'div',
      { class: main ? 'dt-card dt-card-main' : 'dt-card' },
      h('div', { class: 'dt-card-head' }, lessonLink(c.id, `${c.id} ${titleOf(c)}`)),
      h('p', { class: 'dt-card-q' }, `Na co odpowiada: ${c.question}`),
    );

  // ── szkielet ──
  const pathBox = h('div', { class: 'dt-path' });
  const stepBox = h('div', { class: 'dt-step' });
  const scenarioBox = h('div', { class: 'dt-scenario-body' });
  const seedInput = h('input', {
    class: 'dt-input dt-seed',
    type: 'number',
    min: '0',
    step: '1',
    inputmode: 'numeric',
    value: String(seed),
    'aria-label': 'Ziarno losowania',
  });
  const searchInput = h('input', {
    class: 'dt-input dt-search-input',
    type: 'search',
    placeholder: 'np. Welch, Mann-Whitney, fisher_exact, 8.B7',
    autocomplete: 'off',
    'aria-label': 'Szukaj testu po nazwie',
  });
  const searchOut = h('div', { class: 'dt-search-out', 'aria-live': 'polite' });

  const go = (next: Choice[]): void => {
    choices = next;
    render();
  };

  function renderPath(): void {
    if (choices.length === 0) {
      setChildren(pathBox, h('p', { class: 'dt-muted' }, 'Ścieżka wyborów pojawi się tutaj. Każdy wybór można zmienić.'));
      return;
    }
    const items = choices.map((c, i) =>
      h(
        'li',
        { class: 'dt-path-item' },
        h(
          'div',
          { class: 'dt-path-row' },
          h('span', { class: 'dt-path-q' }, `${levelTitle(c.level)}:`),
          h('strong', { class: 'dt-path-a' }, LEVELS[c.level].options.find((o) => o.id === c.option)?.label ?? c.option),
          h('button', { class: 'dt-btn dt-btn-small', type: 'button', onclick: () => go(choices.slice(0, i)) }, 'Zmień'),
        ),
        h('p', { class: 'dt-why' }, `Dlaczego to pytanie: ${WHY[c.level]}`),
      ),
    );
    setChildren(
      pathBox,
      h('ol', { class: 'dt-path-list' }, items),
      h(
        'div',
        { class: 'dt-row' },
        h('button', { class: 'dt-btn', type: 'button', onclick: () => go(choices.slice(0, -1)) }, 'Cofnij'),
        h('button', { class: 'dt-btn', type: 'button', onclick: () => go([]) }, 'Od nowa'),
      ),
    );
  }

  function smallCountsBox(): HTMLElement {
    const vals = [SECOND.crashesBefore, SECOND.perGroup, SECOND.crashesAfter, SECOND.perGroup];
    const labels = ['awarie przed', 'sesje przed', 'awarie po', 'sesje po'];
    const out = h('div', { class: 'dt-calc-out', 'aria-live': 'polite' });
    const inputs = vals.map((v, i) =>
      h('input', { class: 'dt-input dt-num', type: 'number', min: '0', step: '1', inputmode: 'numeric', value: String(v), 'aria-label': labels[i] }),
    );
    const update = (): void => {
      const nums = inputs.map((x) => Number(x.value));
      const r = smallCounts(nums[0], nums[1], nums[2], nums[3]);
      if (!r) {
        setChildren(out, h('p', { class: 'dt-muted' }, 'Wpisz liczby całkowite: awarii nie więcej niż sesji, każda grupa co najmniej jedna sesja.'));
        return;
      }
      setChildren(
        out,
        h('p', null, `Razem ${fmtCount(r.total, 'sesja', 'sesje', 'sesji')}, w tym ${fmtInt(r.events)} z awarią.`),
        h('p', { class: 'dt-formula' }, r.formula),
        h('p', { class: r.small ? 'dt-verdict dt-warn' : 'dt-verdict dt-good' }, r.verdict),
      );
    };
    for (const x of inputs) x.addEventListener('input', update);
    update();
    return h(
      'details',
      { class: 'dt-calc' },
      h('summary', null, 'Małe czy duże liczby? Policz oczekiwaną liczbę w komórce'),
      h('p', { class: 'dt-muted' }, 'Oczekiwana liczba (expected count) to tyle zdarzeń, ile byłoby w komórce tabeli, gdyby grupy się nie różniły.'),
      h('div', { class: 'dt-calc-grid' }, inputs.map((x, i) => h('label', { class: 'dt-field' }, h('span', null, labels[i]), x))),
      out,
    );
  }

  function renderStep(): void {
    const p = pathOf(choices);
    const level: LevelId | null = nextLevel(p);
    if (level) {
      const opts = optionsFor(level, p);
      setChildren(
        stepBox,
        h('h3', { class: 'dt-q' }, LEVELS[level].title),
        h('p', { class: 'dt-why' }, `Dlaczego to pytanie: ${WHY[level]}`),
        h(
          'div',
          { class: 'dt-options' },
          opts.map((o) =>
            h(
              'button',
              { class: o.reachable ? 'dt-option' : 'dt-option dt-option-dead', type: 'button', onclick: () => go([...choices, { level, option: o.id }]) },
              h('span', { class: 'dt-option-label' }, o.label),
              o.hint ? h('span', { class: 'dt-option-hint' }, o.hint) : null,
              o.reachable ? null : h('span', { class: 'dt-option-hint' }, 'w tym drzewie bez karty — zobaczysz dlaczego'),
            ),
          ),
        ),
        level === 'miara' && showsSmallCountsCalc(p) ? smallCountsBox() : null,
        level === 'miara' && smallCountsHint(p) ? h('p', { class: 'dt-muted dt-hint-small' }, smallCountsHint(p)) : null,
      );
      return;
    }
    const r = resultFor(p);
    const verdict = drawn ? scenarioVerdict(drawn.scenario, p) : null;
    setChildren(
      stepBox,
      h('h3', { class: 'dt-q' }, r.main ? 'Twoja karta' : 'Brak karty dla tej ścieżki'),
      r.main ? cardView(r.main, true) : h('p', { class: 'dt-reason' }, richText(r.leaf.reason)),
      r.related.length ? h('h4', { class: 'dt-sub' }, r.main ? 'Też warto zajrzeć' : 'Zajrzyj do') : null,
      r.related.map((c) => cardView(c, false)),
      r.leaf.notes.length
        ? h('div', { class: 'dt-notes' }, h('h4', { class: 'dt-sub' }, 'Uwagi'), h('ul', null, r.leaf.notes.map((n) => h('li', null, richText(n)))))
        : null,
      r.lessons.length
        ? h(
            'div',
            { class: 'dt-lessons' },
            h('h4', { class: 'dt-sub' }, 'Lekcje z uwag'),
            h('ul', { class: 'dt-lesson-list' }, r.lessons.map((c) => h('li', null, lessonLink(c.id, `${c.id} ${titleOf(c)}`)))),
          )
        : null,
      verdict && drawn
        ? h(
            'div',
            { class: verdict.ok ? 'dt-verdict dt-good' : 'dt-verdict dt-warn' },
            verdict.ok
              ? `Zgadza się z lekcją 7.14: ${verdict.want}. `
              : `Lekcja 7.14 dla tej sytuacji wskazuje ${verdict.want}, Twoja ścieżka — ${verdict.got ?? 'brak karty'}. `,
            h('span', null, richText(drawn.scenario.why)),
          )
        : null,
      h('div', { class: 'dt-row' }, h('button', { class: 'dt-btn', type: 'button', onclick: () => go(choices.slice(0, -1)) }, 'Cofnij'), h('button', { class: 'dt-btn', type: 'button', onclick: () => go([]) }, 'Od nowa')),
    );
  }

  function renderScenario(): void {
    if (!drawn) {
      setChildren(scenarioBox, h('p', { class: 'dt-muted' }, 'Wylosuj sytuację, przejdź drzewo i porównaj kartę z odpowiedzią lekcji 7.14.'));
      return;
    }
    setChildren(scenarioBox, h('p', { class: 'dt-scenario-text' }, drawn.text));
  }

  function render(): void {
    if (disposed) return;
    renderPath();
    renderStep();
    renderScenario();
  }

  function draw(): void {
    const v = Number(seedInput.value);
    seed = Number.isFinite(v) && v >= 0 ? Math.floor(v) : DEFAULT_SEED;
    seedInput.value = String(seed);
    drawn = drawScenario(seed);
    choices = [];
    render();
  }

  function renderSearch(): void {
    const q = searchInput.value;
    if (!q.trim()) {
      setChildren(searchOut, h('p', { class: 'dt-muted' }, 'Szukaj po polskiej lub angielskiej nazwie, funkcji z Pythona albo numerze karty.'));
      return;
    }
    const hits = searchCards(q);
    if (!hits.length) {
      setChildren(searchOut, h('p', { class: 'dt-muted' }, 'Nic nie pasuje. Spróbuj krótszego słowa, np. „median” albo „chi”.'));
      return;
    }
    const shown = hits.slice(0, SEARCH_LIMIT);
    setChildren(
      searchOut,
      h('p', { class: 'dt-muted' }, `Pasuje: ${fmtCount(hits.length, 'karta', 'karty', 'kart')}${hits.length > shown.length ? ` (pokazane ${fmtInt(shown.length)})` : ''}.`),
      h(
        'ul',
        { class: 'dt-hits' },
        shown.map((c) =>
          h(
            'li',
            { class: 'dt-hit' },
            h('div', { class: 'dt-card-head' }, lessonLink(c.id, `${c.id} ${titleOf(c)}`)),
            h('p', { class: 'dt-card-q' }, c.question),
            h('p', { class: 'dt-en' }, c.en, c.py ? h('code', { class: 'dt-py' }, c.py) : null),
          ),
        ),
      ),
    );
  }
  searchInput.addEventListener('input', renderSearch);

  const newSeed = (): void => {
    seedInput.value = String((seed * 7919 + 13) % 100000);
    draw();
  };

  setChildren(
    el,
    h(
      'div',
      { class: 'dt' },
      h('h2', { class: 'dt-title' }, 'Drzewo wyboru testu'),
      h(
        'p',
        { class: 'dt-lead' },
        'Odpowiadaj na pytania o swoją sytuację — drzewo decyzyjne (decision tree) z lekcji ',
        lessonLink(TREE_LESSON, `${TREE_LESSON} ${ctx.lessonTitle(TREE_LESSON) ?? ''}`.trim()),
        ' zaprowadzi Cię do karty testu z części 8.',
      ),
      h(
        'details',
        { class: 'dt-scenario' },
        h('summary', null, 'Ćwiczenie: losowa sytuacja ze Stacji'),
        h(
          'div',
          { class: 'dt-row' },
          h('label', { class: 'dt-field dt-field-inline' }, h('span', null, 'Ziarno'), seedInput),
          h('button', { class: 'dt-btn', type: 'button', onclick: draw }, 'Losuj z tym ziarnem'),
          h('button', { class: 'dt-btn', type: 'button', onclick: newSeed }, 'Nowe ziarno'),
        ),
        scenarioBox,
      ),
      h('section', { class: 'dt-panel' }, h('h3', { class: 'dt-sub' }, 'Twoja ścieżka'), pathBox),
      h('section', { class: 'dt-panel dt-panel-step' }, stepBox),
      h(
        'section',
        { class: 'dt-panel' },
        h('h3', { class: 'dt-sub' }, 'Wyszukiwarka kart części 8'),
        h('label', { class: 'dt-field' }, h('span', null, 'Nazwa testu'), searchInput),
        searchOut,
      ),
    ),
  );
  if (ctx.arg) searchInput.value = decodeArg(ctx.arg);
  render();
  renderSearch();

  return () => {
    disposed = true;
    searchInput.removeEventListener('input', renderSearch);
    clear(el);
  };
}

/** Argument adresu (#/narzedzie/drzewo-testow/<zapytanie>) jako tekst zapytania — tylko do pola wyszukiwania. */
function decodeArg(arg: string): string {
  try {
    return decodeURIComponent(arg).slice(0, 100);
  } catch {
    return '';
  }
}

const tool: Tool = {
  id: 'drzewo-testow',
  title: 'Drzewo wyboru testu',
  summary: 'Od opisu sytuacji do właściwej karty testu.',
  mount,
};

export default tool;

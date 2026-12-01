/**
 * Spis treści całego kompendium (części 0–14) z src/lessons/registry.ts, a nad nim zwijana sekcja
 * „Narzędzia i słownik” (src/tools/registry.ts).
 * Lekcje zbudowane są klikalne i wyróżnione, reszta wyszarzona — po najechaniu widać,
 * co pokaże scena i jakie będzie główne zadanie. Części da się zwijać.
 */
import type { Level, ProgressStore } from '../engine/types';
import { entriesOfPart, groups, parts, type RegistryEntry } from '../lessons/registry';
import { h } from '../engine/dom';
import { hasTool, TOOLS } from '../tools/registry';
import { glossaryHash, lessonHash, TOOLS_HASH, toolHash } from './router';
import { readSetting, writeSetting } from './prefs';

export interface Toc {
  readonly element: HTMLElement;
  /** Zaznacza bieżącą lekcję (i rozwija jej część). */
  setCurrent(lessonId: string | null): void;
  /**
   * Zaznacza bieżącą pozycję sekcji „Narzędzia i słownik”: identyfikator narzędzia,
   * TOC_TOOLS (lista narzędzi) albo TOC_GLOSSARY (słownik). Zdejmuje zaznaczenie lekcji.
   */
  setCurrentTool(key: string | null): void;
  /** Przewija listę do bieżącej lekcji (po wysunięciu panelu na wąskim ekranie). */
  revealCurrent(): void;
  /** Fokus na początek panelu: bieżąca lekcja, a gdy jej nie ma — przycisk zamykania. */
  focusStart(): void;
}

export interface TocOptions {
  progress: ProgressStore;
  /** Czy lekcja jest zbudowana (istniejący moduł lekcji i pozycja w spisie). */
  isAvailable(lessonId: string): boolean;
  /** Przycisk „Zamknij” w nagłówku spisu (widoczny tylko, gdy spis jest wysuwanym panelem). */
  onClose?(): void;
}

const LEVEL_CODE: Record<Level, string> = { rdzeń: 'R', pogłębienie: 'P', dodatek: 'D' };
const OPEN_KEY = 'spis.czesci';
/** Zapamiętane rozwinięcie sekcji „Narzędzia i słownik” ('1' = rozwinięta; domyślnie zwinięta). */
const TOOLS_OPEN_KEY = 'spis.narzedzia';
/** Klucze setCurrentTool dla pozycji, które nie są narzędziem. */
export const TOC_TOOLS = '#narzedzia';
export const TOC_GLOSSARY = '#slownik';

function readOpenParts(): Set<number> | null {
  const raw = readSetting(OPEN_KEY);
  if (raw === null) return null;
  return new Set(
    raw
      .split(',')
      .filter((s) => s !== '')
      .map(Number)
      .filter((n) => Number.isInteger(n)),
  );
}

export function createToc(opts: TocOptions): Toc {
  const { progress, isAvailable } = opts;
  const partsWithPilot = new Set(parts.filter((p) => entriesOfPart(p.id).some((e) => isAvailable(e.id))).map((p) => p.id));
  const open = readOpenParts() ?? new Set(partsWithPilot);
  const detailsByPart = new Map<number, HTMLDetailsElement>();
  const linkById = new Map<string, HTMLElement>();
  const markById = new Map<string, HTMLElement>();

  function saveOpen(): void {
    writeSetting(OPEN_KEY, Array.from(open).join(','));
  }

  function badges(entry: RegistryEntry): HTMLElement {
    return h(
      'span',
      { class: 'toc-badges' },
      h('span', { class: 'badge', title: `poziom: ${entry.level}` }, LEVEL_CODE[entry.level]),
      entry.scene3d ? h('span', { class: 'badge badge-3d', title: 'scena przestrzenna (3D)' }, '3D') : null,
    );
  }

  function item(entry: RegistryEntry): HTMLElement {
    const inner = [h('span', { class: 'toc-id' }, entry.id), h('span', { class: 'toc-title' }, entry.title), badges(entry)];
    if (isAvailable(entry.id)) {
      const mark = h('span', { class: 'toc-progress' });
      markById.set(entry.id, mark);
      const link = h('a', { class: 'toc-item is-pilot', href: lessonHash(entry.id) }, inner, mark);
      linkById.set(entry.id, link);
      return h('li', null, link);
    }
    const tip = `${entry.id} ${entry.title}\n\nScena: ${entry.scene}${entry.task ? `\n\nGłówne zadanie: ${entry.task}` : ''}\n\n${
      'Lekcja zaplanowana — jeszcze niezbudowana.'
    }`;
    return h('li', null, h('div', { class: 'toc-item is-planned', 'data-tip': tip, 'data-tip-side': '' }, inner));
  }

  function partSection(part: (typeof parts)[number]): HTMLElement {
    const entries = entriesOfPart(part.id);
    const partGroups = groups.filter((g) => g.part === part.id);
    const blocks: HTMLElement[] = [];
    const loose = entries.filter((e) => !e.group);
    if (loose.length) blocks.push(h('ul', { class: 'toc-list' }, loose.map(item)));
    for (const g of partGroups) {
      const inGroup = entries.filter((e) => e.group === g.id);
      if (!inGroup.length) continue;
      blocks.push(h('p', { class: 'toc-group' }, g.title), h('ul', { class: 'toc-list' }, inGroup.map(item)));
    }
    const details = h(
      'details',
      { class: `toc-part${partsWithPilot.has(part.id) ? ' has-pilot' : ''}` },
      h(
        'summary',
        { class: 'toc-part-head' },
        h('span', { class: 'toc-part-num' }, `Część ${part.id}`),
        h('span', { class: 'toc-part-title' }, part.title),
        h('span', { class: 'toc-part-count', title: 'liczba lekcji' }, String(entries.length)),
      ),
      h('p', { class: 'toc-blurb' }, part.blurb),
      blocks,
    );
    details.open = open.has(part.id);
    details.addEventListener('toggle', () => {
      if (details.open) open.add(part.id);
      else open.delete(part.id);
      saveOpen();
    });
    detailsByPart.set(part.id, details);
    return details;
  }

  function paintProgress(): void {
    for (const [id, mark] of markById) {
      const p = progress.get(id);
      const solved = Object.values(p.tasks).filter((t) => t.correct).length;
      const stepsDone = p.stepCount > 0 && p.maxStep >= p.stepCount;
      let text = '';
      let label = 'nie zaczęta';
      if (p.maxStep > 0 || solved > 0) {
        const stepsText = stepsDone ? 'kroki ✓' : `krok ${p.maxStep}/${p.stepCount}`;
        text = solved > 0 ? `${stepsText} · zad. ${solved}` : stepsText;
        label = `${stepsDone ? 'wszystkie kroki ukończone' : `krok ${p.maxStep} z ${p.stepCount}`}, rozwiązane zadania: ${solved}`;
      }
      mark.textContent = text;
      mark.hidden = text === '';
      mark.setAttribute('aria-label', `postęp: ${label}`);
      mark.title = `Postęp: ${label}`;
    }
  }

  const legend = h(
    'p',
    { class: 'toc-legend' },
    h('span', { class: 'badge' }, 'R'),
    ' rdzeń ',
    h('span', { class: 'badge' }, 'P'),
    ' pogłębienie ',
    h('span', { class: 'badge' }, 'D'),
    ' dodatek ',
    h('span', { class: 'badge badge-3d' }, '3D'),
    ' scena przestrzenna',
  );
  const closeBtn = h(
    'button',
    { type: 'button', class: 'btn btn-quiet toc-close', 'aria-label': 'Zamknij spis treści', title: 'Zamknij spis treści (Esc)', onclick: () => opts.onClose?.() },
    h('span', { class: 'icon', 'aria-hidden': 'true' }, '✕'),
  );
  // ── narzędzia przekrojowe i słownik: zwijana sekcja nad częściami ──
  const toolLinkByKey = new Map<string, HTMLElement>();
  function toolItem(key: string, href: string, title: string, summary: string): HTMLElement {
    const link = h(
      'a',
      { class: 'toc-item is-pilot toc-tool', href },
      h('span', { class: 'toc-title' }, title),
      h('span', { class: 'toc-progress toc-tool-sum' }, summary),
    );
    toolLinkByKey.set(key, link);
    return h('li', null, link);
  }
  const tools = TOOLS.filter((t) => hasTool(t.id));
  const toolsDetails = h(
    'details',
    { class: 'toc-part toc-tools has-pilot' },
    h(
      'summary',
      { class: 'toc-part-head' },
      h('span', { class: 'toc-part-title' }, 'Narzędzia i słownik'),
      h('span', { class: 'toc-part-count', title: 'liczba pozycji' }, String(tools.length + 1)),
    ),
    h(
      'ul',
      { class: 'toc-list' },
      toolItem(TOC_TOOLS, TOOLS_HASH, 'Wszystkie narzędzia', 'lista z opisami'),
      tools.map((t) => toolItem(t.id, toolHash(t.id), t.title, t.summary)),
      toolItem(TOC_GLOSSARY, glossaryHash(), 'Słownik', 'terminy po polsku i po angielsku'),
    ),
  );
  toolsDetails.open = readSetting(TOOLS_OPEN_KEY) === '1';
  toolsDetails.addEventListener('toggle', () => writeSetting(TOOLS_OPEN_KEY, toolsDetails.open ? '1' : '0'));

  const element = h(
    'nav',
    { class: 'toc', 'aria-label': 'Spis treści kompendium' },
    h('div', { class: 'toc-head' }, h('div', { class: 'toc-head-row' }, h('h2', { class: 'toc-heading' }, 'Spis treści'), closeBtn), legend),
    h('div', { class: 'toc-scroll' }, toolsDetails, parts.map(partSection)),
  );
  progress.subscribe(paintProgress);
  paintProgress();
  let currentId: string | null = null;
  let currentToolKey: string | null = null;

  function markTool(key: string | null): void {
    currentToolKey = key;
    for (const [k, link] of toolLinkByKey) {
      if (k === key) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }

  function markLesson(lessonId: string | null): void {
    currentId = lessonId;
    for (const [id, link] of linkById) {
      if (id === lessonId) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }

  function currentLink(): HTMLElement | undefined {
    if (currentId !== null) return linkById.get(currentId);
    if (currentToolKey !== null) return toolLinkByKey.get(currentToolKey);
    return undefined;
  }

  return {
    element,
    setCurrent(lessonId) {
      markTool(null);
      markLesson(lessonId);
      if (lessonId === null) return;
      const link = linkById.get(lessonId);
      if (!link) return;
      const details = link.closest('details');
      if (details && !details.open) details.open = true;
      link.scrollIntoView({ block: 'nearest' });
    },
    setCurrentTool(key) {
      markLesson(null);
      markTool(key);
    },
    revealCurrent() {
      const link = currentLink();
      // pozycja w zwiniętej sekcji: rozwijamy ją, żeby było widać, gdzie jesteśmy
      const details = link?.closest('details');
      if (details && !details.open) details.open = true;
      link?.scrollIntoView({ block: 'center' });
    },
    focusStart() {
      (currentLink() ?? closeBtn).focus({ preventScroll: true });
    },
  };
}

/**
 * Narzędzie „Własne dane”: wklejony CSV albo plik z dysku → podgląd → opis, bootstrap, test permutacyjny,
 * przed/po w parach. Plik czyta FileReader w przeglądarce — dane nie opuszczają urządzenia.
 * Widok budowany wyłącznie przez h() i textContent (żadnego innerHTML: dane pochodzą od użytkownika).
 * Obliczenia: model.ts (czyste funkcje, testy w tests/narzedzia/wlasne-dane.test.ts).
 */
import './style.css';
import { Disposer, h, setChildren, uid } from '../../engine/dom';
import { fmtCount, fmtInt, fmtNum, fmtPct, plural } from '../../engine/format';
import type { Tool, ToolContext } from '../types';
import {
  DEFAULT_RESAMPLES,
  DEFAULT_SEED,
  DELIMITER_NAMES,
  LEVEL,
  MAX_FILE_BYTES,
  MAX_ROWS,
  PREVIEW_ROWS,
  RESAMPLE_CHOICES,
  STAT_NAMES,
  binValues,
  bootstrapFormula,
  bootstrapStat,
  ciSentence,
  columnInfo,
  describeSentence,
  describeValues,
  differenceFormula,
  effectiveResamples,
  resamplesWords,
  exampleCsv,
  fmtSignedWith,
  groupValues,
  iqrFormula,
  makeFormatter,
  meanFormula,
  medianFormula,
  numericColumn,
  pValueFormula,
  pSentence,
  pairedAnalysis,
  pairedFormula,
  pairedValues,
  parseCsv,
  percentileFormula,
  sdFormula,
  signFlipSteps,
  twoGroupTest,
  type ColumnInfo,
  type Fmt,
  type PairedMethod,
  type ParsedTable,
  type Stat,
} from './model';

type Mode = 'one' | 'groups' | 'paired';

/** Tekst z pliku wpisujemy do pola tylko do tej wielkości — większy zostaje w pamięci (pole by zamarzło). */
const TEXTAREA_LIMIT = 200_000;
const RECOMPUTE_DELAY_MS = 120;
const BINS = 30;
const SVG_NS = 'http://www.w3.org/2000/svg';

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text !== undefined) el.textContent = text;
  return el;
}

function fmtBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${fmtNum(bytes / (1024 * 1024), 1)} MB`;
  if (bytes >= 1024) return `${fmtNum(bytes / 1024, 1)} kB`;
  return `${fmtInt(bytes)} B`;
}

interface Marker {
  value: number;
  label: string;
  tone: 'orange' | 'ink';
}

/**
 * Histogram wyników z powtórzeń (SVG skalowany do szerokości). `highlight(środek koszyka)` — czy koszyk wyróżnić
 * (np. tasowania co najmniej tak skrajne albo wyniki poza przedziałem).
 */
function histogramSvg(values: Float64Array, markers: Marker[], highlight: (x: number) => boolean, caption: string, f: Fmt): HTMLElement {
  const W = 320;
  const H = 150;
  const PAD = 8;
  /** Odstęp między wierszami podpisów (jednostki viewBox; czcionka podpisu 12 — patrz .wd-mark-label). */
  const LINE = 14;
  const BASE = H - 8 - LINE * markers.length;
  const bins = binValues(values, BINS, markers.map((m) => m.value));
  const top = Math.max(1, ...bins.counts);
  const bw = (W - 2 * PAD) / BINS;
  const x = (v: number): number => PAD + ((v - bins.lo) / (bins.hi - bins.lo)) * (W - 2 * PAD);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'wd-hist', 'aria-hidden': 'true' });
  bins.counts.forEach((c, i) => {
    if (c === 0) return;
    const hgt = (c / top) * (BASE - 14);
    const mid = bins.lo + (i + 0.5) * ((bins.hi - bins.lo) / BINS);
    root.appendChild(svg('rect', { x: PAD + i * bw + 0.5, y: BASE - hgt, width: Math.max(1, bw - 1), height: hgt, class: highlight(mid) ? 'wd-bar wd-bar-hi' : 'wd-bar' }));
  });
  root.appendChild(svg('line', { x1: PAD, x2: W - PAD, y1: BASE, y2: BASE, class: 'wd-axis' }));
  markers.forEach((m, i) => {
    const xm = x(m.value);
    root.appendChild(svg('line', { x1: xm, x2: xm, y1: 6, y2: BASE, class: `wd-mark wd-mark-${m.tone}` }));
    const anchor = xm < W * 0.2 ? 'start' : xm > W * 0.8 ? 'end' : 'middle';
    root.appendChild(svg('text', { x: xm, y: BASE + 12 + i * LINE, 'text-anchor': anchor, class: `wd-mark-label wd-mark-${m.tone}` }, `${m.label} ${f(m.value)}`));
  });
  return h('figure', { class: 'wd-fig' }, root, h('figcaption', { class: 'wd-hint' }, caption));
}

function mount(el: HTMLElement, ctx: ToolContext): () => void {
  const disposer = new Disposer();
  let disposed = false;
  let timer = 0;
  let reader: FileReader | null = null;

  let table: ParsedTable | null = null;
  let info: ColumnInfo[] = [];
  let mode: Mode = 'one';
  let valueCol = -1;
  let groupCol = -1;
  let groupA = '';
  let groupB = '';
  let afterCol = -1;
  let stat: Stat = 'mean';
  let pairedMethod: PairedMethod = 'sign-flip';
  let resamples: number = DEFAULT_RESAMPLES;
  let seed = DEFAULT_SEED;

  const lessonLink = (id: string): HTMLElement => {
    const text = `${id} ${ctx.lessonTitle(id) ?? ''}`.trim();
    if (!ctx.lessonAvailable(id)) return h('span', { class: 'wd-ref wd-ref-off' }, text);
    return h(
      'a',
      {
        class: 'wd-ref',
        href: `#/lekcja/${id}`,
        onclick: (e: MouseEvent) => {
          e.preventDefault();
          ctx.navigate(`#/lekcja/${id}`);
        },
      },
      text,
    );
  };
  const links = (ids: string[]): HTMLElement => h('p', { class: 'wd-links' }, 'Lekcje: ', ids.flatMap((id, i) => (i > 0 ? [' · ', lessonLink(id)] : [lessonLink(id)])));

  // ───────────── dane wejściowe ─────────────
  const textId = uid('wd-text');
  const textarea = h('textarea', {
    id: textId,
    class: 'wd-textarea',
    rows: 8,
    spellcheck: 'false',
    autocomplete: 'off',
    placeholder: exampleCsv(DEFAULT_SEED, 2),
  });
  const fileId = uid('wd-file');
  const fileInput = h('input', { id: fileId, class: 'wd-file-input', type: 'file', accept: '.csv,.tsv,.txt,text/csv,text/plain' });
  const parseBtn = h('button', { class: 'wd-btn wd-btn-primary', type: 'button' }, 'Wczytaj wklejony tekst');
  const exampleBtn = h('button', { class: 'wd-btn', type: 'button' }, 'Przykład ze Stacji');
  const clearBtn = h('button', { class: 'wd-btn', type: 'button' }, 'Wyczyść');
  const loadMsg = h('div', { class: 'wd-msgs', 'aria-live': 'polite' });
  const previewBox = h('div', { class: 'wd-preview' });
  const settingsBox = h('div', { class: 'wd-settings' });
  const resultsBox = h('div', { class: 'wd-results', 'aria-live': 'polite' });

  // ───────────── wczytywanie ─────────────
  const loadText = (text: string, source: string): void => {
    let parsed: ParsedTable;
    try {
      parsed = parseCsv(text);
    } catch (err) {
      console.error(err);
      setChildren(loadMsg, h('p', { class: 'wd-warn' }, 'Nie udało się odczytać tekstu jako CSV.'));
      return;
    }
    if (parsed.headers.length === 0 || parsed.rows.length === 0) {
      table = null;
      info = [];
      setChildren(loadMsg, h('p', { class: 'wd-warn' }, 'Brak wierszy z danymi. Pierwszy wiersz to nagłówek (nazwy kolumn), dane zaczynają się od drugiego.'));
      setChildren(previewBox);
      setChildren(settingsBox);
      setChildren(resultsBox);
      return;
    }
    table = parsed;
    info = columnInfo(parsed);
    const numeric = info.filter((c) => c.numeric);
    valueCol = numeric.length ? numeric[0].index : -1;
    const second = numeric.find((c) => c.index !== valueCol);
    afterCol = second ? second.index : -1;
    const grp = info.find((c) => !c.numeric && c.distinct >= 2 && c.distinct <= 50);
    groupCol = grp ? grp.index : info.find((c) => c.index !== valueCol)?.index ?? -1;
    groupA = '';
    groupB = '';
    showLoadMessages(parsed, source);
    renderPreview();
    renderSettings();
    schedule();
  };

  const showLoadMessages = (t: ParsedTable, source: string): void => {
    const msgs: HTMLElement[] = [];
    const sep = t.delimiter === null ? 'brak (jedna kolumna)' : DELIMITER_NAMES[t.delimiter];
    msgs.push(h('p', { class: 'wd-ok' }, `${source}: ${fmtCount(t.rows.length, 'wiersz', 'wiersze', 'wierszy')} danych, ${fmtCount(t.headers.length, 'kolumna', 'kolumny', 'kolumn')}, separator: ${sep}.`));
    if (t.headerFromData) msgs.push(h('p', { class: 'wd-note' }, 'Pierwszy wiersz zawiera same liczby, więc potraktowano go jako dane, a kolumny nazwano „kolumna 1”, „kolumna 2”…'));
    if (t.truncated) msgs.push(h('p', { class: 'wd-warn' }, `Limit: wczytano pierwsze ${fmtInt(MAX_ROWS)} wierszy, reszta została pominięta (telefon i tak liczyłby to bardzo długo).`));
    if (t.ragged > 0) msgs.push(h('p', { class: 'wd-note' }, `${fmtCount(t.ragged, 'wiersz miał', 'wiersze miały', 'wierszy miało')} inną liczbę pól niż nagłówek — brakujące pola uznano za puste, nadmiarowe pominięto.`));
    if (t.blankLines > 0) msgs.push(h('p', { class: 'wd-note' }, `Pominięto ${fmtCount(t.blankLines, 'pustą linię', 'puste linie', 'pustych linii')}.`));
    if (t.unclosedQuote) msgs.push(h('p', { class: 'wd-warn' }, 'Tekst kończy się w środku pola w cudzysłowie — sprawdź, czy każdy cudzysłów " ma parę.'));
    if (!info.some((c) => c.numeric)) msgs.push(h('p', { class: 'wd-warn' }, 'Żadna kolumna nie wygląda na liczbową. Liczby mogą mieć przecinek albo kropkę dziesiętną, bez jednostek (np. „17,2”, a nie „17,2 ms”).'));
    setChildren(loadMsg, msgs);
  };

  const readFile = (file: File): void => {
    if (file.size > MAX_FILE_BYTES) {
      setChildren(loadMsg, h('p', { class: 'wd-warn' }, `Plik ma ${fmtBytes(file.size)} — limit to ${fmtBytes(MAX_FILE_BYTES)}. Wybierz mniejszy plik albo wytnij potrzebne kolumny.`));
      return;
    }
    reader?.abort();
    const r = new FileReader();
    reader = r;
    setChildren(loadMsg, h('p', { class: 'wd-note' }, `Czytam plik ${file.name} (${fmtBytes(file.size)}) w przeglądarce…`));
    r.onload = () => {
      if (disposed || reader !== r) return;
      reader = null;
      const text = typeof r.result === 'string' ? r.result : '';
      textarea.value = text.length <= TEXTAREA_LIMIT ? text : '';
      if (text.length > TEXTAREA_LIMIT) textarea.placeholder = `Plik ${file.name} jest wczytany (za duży, żeby go tu pokazać).`;
      loadText(text, `Plik ${file.name}`);
    };
    r.onerror = () => {
      if (disposed || reader !== r) return;
      reader = null;
      setChildren(loadMsg, h('p', { class: 'wd-warn' }, 'Nie udało się przeczytać pliku.'));
    };
    r.readAsText(file);
  };

  disposer.listen(parseBtn, 'click', () => loadText(textarea.value, 'Wklejony tekst'));
  disposer.listen(exampleBtn, 'click', () => {
    textarea.value = exampleCsv(seed);
    loadText(textarea.value, `Przykład ze Stacji (ziarno ${fmtInt(seed)})`);
  });
  disposer.listen(clearBtn, 'click', () => {
    textarea.value = '';
    fileInput.value = '';
    table = null;
    info = [];
    setChildren(loadMsg);
    setChildren(previewBox);
    setChildren(settingsBox);
    setChildren(resultsBox);
  });
  disposer.listen(fileInput, 'change', () => {
    const file = fileInput.files?.[0];
    if (file) readFile(file);
  });

  // ───────────── podgląd ─────────────
  const renderPreview = (): void => {
    if (!table) return setChildren(previewBox);
    const t = table;
    const shown = t.rows.slice(0, PREVIEW_ROWS);
    setChildren(
      previewBox,
      h('h3', { class: 'wd-sub' }, `Podgląd: ${shown.length < t.rows.length ? `pierwsze ${fmtInt(shown.length)} z ${fmtInt(t.rows.length)} wierszy` : fmtCount(shown.length, 'wiersz', 'wiersze', 'wierszy')}`),
      h(
        'div',
        { class: 'wd-scroll', tabindex: 0, role: 'region', 'aria-label': 'Podgląd tabeli (przewijany w bok)' },
        h(
          'table',
          { class: 'wd-table' },
          h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'nr'), t.headers.map((name) => h('th', { scope: 'col' }, name)))),
          h('tbody', null, shown.map((row, i) => h('tr', null, h('td', { class: 'wd-rownum' }, fmtInt(i + 1)), row.map((cell) => h('td', null, cell))))),
        ),
      ),
    );
  };

  // ───────────── ustawienia ─────────────
  const field = (label: string, control: HTMLElement, hint?: string): HTMLElement => {
    const id = control.id || uid('wd-f');
    control.id = id;
    return h('div', { class: 'wd-field' }, h('label', { class: 'wd-label', for: id }, label), control, hint ? h('p', { class: 'wd-hint' }, hint) : null);
  };
  const selectEl = (options: Array<[string, string]>, current: string, onChange: (v: string) => void): HTMLSelectElement => {
    const s = h('select', { class: 'wd-select' }, options.map(([v, text]) => h('option', { value: v, selected: v === current }, text)));
    disposer.listen(s, 'change', () => onChange(s.value));
    return s;
  };
  const colLabel = (c: ColumnInfo): string => {
    const missing = c.empty + c.text;
    return missing > 0 ? `${c.name} (${fmtInt(c.numbers)} liczb, ${fmtInt(missing)} pominiętych)` : `${c.name} (${fmtInt(c.numbers)} liczb)`;
  };

  const renderSettings = (): void => {
    if (!table) return setChildren(settingsBox);
    const numeric = info.filter((c) => c.numeric);
    if (numeric.length === 0) return setChildren(settingsBox);
    const controls: HTMLElement[] = [];
    controls.push(
      field(
        'Kolumna liczbowa',
        selectEl(numeric.map((c) => [String(c.index), colLabel(c)]), String(valueCol), (v) => {
          valueCol = Number(v);
          groupA = groupB = '';
          renderSettings();
          schedule();
        }),
      ),
    );
    controls.push(
      field(
        'Co policzyć',
        selectEl(
          [
            ['one', 'Opis i bootstrap tej kolumny'],
            ['groups', 'Porównanie dwóch grup (kolumna grup)'],
            ['paired', 'Przed/po w parach (druga kolumna „po”)'],
          ],
          mode,
          (v) => {
            mode = v as Mode;
            renderSettings();
            schedule();
          },
        ),
      ),
    );
    if (mode === 'groups') {
      const others = info.filter((c) => c.index !== valueCol);
      if (others.length === 0) {
        controls.push(h('p', { class: 'wd-warn' }, 'Potrzebna druga kolumna z nazwą grupy (np. „wersja”: A/B).'));
      } else {
        if (!others.some((c) => c.index === groupCol)) groupCol = others[0].index;
        controls.push(
          field(
            'Kolumna grup',
            selectEl(others.map((c) => [String(c.index), `${c.name} (${c.distinct > 50 ? 'ponad 50' : fmtInt(c.distinct)} różnych)`]), String(groupCol), (v) => {
              groupCol = Number(v);
              groupA = groupB = '';
              renderSettings();
              schedule();
            }),
          ),
        );
        const split = groupValues(table, valueCol, groupCol);
        const labels = split.groups.map((g) => g.label);
        if (!labels.includes(groupA)) groupA = labels[0] ?? '';
        if (!labels.includes(groupB) || groupB === groupA) groupB = labels.find((l) => l !== groupA) ?? '';
        if (labels.length >= 2) {
          const opts = split.groups.map((g): [string, string] => [g.label, `${g.label} (${fmtInt(g.values.length)})`]);
          controls.push(
            h(
              'div',
              { class: 'wd-pair' },
              field('Grupa A (punkt odniesienia)', selectEl(opts, groupA, (v) => { groupA = v; renderSettings(); schedule(); })),
              field('Grupa B (porównywana)', selectEl(opts, groupB, (v) => { groupB = v; renderSettings(); schedule(); })),
            ),
          );
        }
      }
    }
    if (mode === 'paired') {
      const others = numeric.filter((c) => c.index !== valueCol);
      if (others.length === 0) {
        controls.push(h('p', { class: 'wd-warn' }, 'Potrzebna druga kolumna liczbowa z wartościami „po” (ten sam wiersz = ta sama jednostka, np. gracz).'));
      } else {
        if (!others.some((c) => c.index === afterCol)) afterCol = others[0].index;
        controls.push(
          field(
            'Kolumna „po”',
            selectEl(others.map((c) => [String(c.index), colLabel(c)]), String(afterCol), (v) => { afterCol = Number(v); schedule(); }),
            'Kolumna liczbowa wybrana wyżej to „przed”. Różnica w wierszu = po − przed.',
          ),
        );
        controls.push(
          field(
            'Metoda',
            selectEl(
              [
                ['sign-flip', 'Test: losowe odwracanie znaków różnic'],
                ['bootstrap', 'Przedział: bootstrap różnic'],
              ],
              pairedMethod,
              (v) => { pairedMethod = v as PairedMethod; schedule(); },
            ),
          ),
        );
      }
    }
    controls.push(
      field(
        'Miara',
        selectEl(
          [
            ['mean', 'średnia (mean)'],
            ['median', 'mediana (median)'],
          ],
          stat,
          (v) => { stat = v as Stat; schedule(); },
        ),
      ),
    );
    controls.push(
      field(
        'Liczba powtórzeń',
        selectEl(RESAMPLE_CHOICES.map((r): [string, string] => [String(r), fmtInt(r)]), String(resamples), (v) => { resamples = Number(v); schedule(); }),
        'Więcej powtórzeń — stabilniejsze granice i wartość p, ale dłuższe liczenie.',
      ),
    );
    const seedInput = h('input', { class: 'wd-input wd-seed', type: 'text', inputmode: 'numeric', value: String(seed), autocomplete: 'off' });
    const seedMsg = h('p', { class: 'wd-hint', 'aria-live': 'polite' }, 'To samo ziarno → te same losowania i te same wyniki.');
    const applySeed = (): void => {
      const v = seedInput.value.trim();
      if (!/^\d{1,9}$/.test(v)) {
        seedMsg.textContent = 'Ziarno to liczba całkowita od 0 (same cyfry, najwyżej 9).';
        return;
      }
      seed = Number(v);
      seedMsg.textContent = 'To samo ziarno → te same losowania i te same wyniki.';
      schedule();
    };
    disposer.listen(seedInput, 'change', applySeed);
    const nextSeed = h('button', { class: 'wd-btn', type: 'button' }, 'Następne ziarno');
    disposer.listen(nextSeed, 'click', () => {
      seed += 1;
      seedInput.value = String(seed);
      applySeed();
    });
    const seedField = field('Ziarno losowania (seed)', seedInput);
    seedField.append(h('div', { class: 'wd-row' }, nextSeed), seedMsg);
    controls.push(seedField);
    setChildren(settingsBox, h('h3', { class: 'wd-sub' }, 'Ustawienia'), controls);
  };

  // ───────────── wyniki ─────────────
  const schedule = (): void => {
    window.clearTimeout(timer);
    if (!table) return;
    setChildren(resultsBox, h('p', { class: 'wd-note' }, 'Liczę…'));
    timer = window.setTimeout(() => {
      if (disposed) return;
      try {
        renderResults();
      } catch (err) {
        console.error(err);
        setChildren(resultsBox, h('p', { class: 'wd-warn' }, 'Nie udało się policzyć wyniku dla tych ustawień.'));
      }
    }, RECOMPUTE_DELAY_MS);
  };

  const card = (title: string, ...children: Array<Node | Node[] | null>): HTMLElement =>
    h('section', { class: 'wd-card' }, h('h3', { class: 'wd-card-title' }, title), children.flat());
  const formulas = (lines: string[]): HTMLElement => h('ul', { class: 'wd-formulas' }, lines.map((l) => h('li', null, l)));
  const para = (text: string, cls = 'wd-text'): HTMLElement => h('p', { class: cls }, text);
  const resamplesNote = (used: number): HTMLElement | null => {
    const words = resamplesWords(resamples, used);
    return words ? para(words, 'wd-note') : null;
  };
  const independenceNote = (): HTMLElement =>
    para('Założenie: wiersze są niezależne (np. jedna sesja = jeden wiersz). Jeśli wiele wierszy pochodzi z tej samej sesji albo od tego samego gracza, przedziały i wartości p wyjdą zbyt optymistyczne — wtedy losuje się całe sesje (lekcja 6.9).', 'wd-note');

  const renderResults = (): void => {
    if (!table || valueCol < 0) return setChildren(resultsBox);
    const t = table;
    const col = numericColumn(t, valueCol);
    const name = t.headers[valueCol];
    const out: HTMLElement[] = [];
    out.push(describeCard(name, col.values, col.empty, col.text, col.textExamples));
    if (col.values.length >= 2) out.push(bootstrapCard(name, col.values));
    if (mode === 'groups' && groupCol >= 0) out.push(groupsCard());
    if (mode === 'paired' && afterCol >= 0) out.push(pairedCard());
    setChildren(resultsBox, out);
  };

  const describeCard = (name: string, values: number[], empty: number, text: number, examples: string[]): HTMLElement => {
    const skipped: HTMLElement[] = [];
    if (empty > 0) skipped.push(para(`Pominięto ${fmtCount(empty, 'pustą komórkę', 'puste komórki', 'pustych komórek')} (puste, „NA”, „brak”…).`, 'wd-note'));
    if (text > 0) skipped.push(para(`Pominięto ${fmtCount(text, 'wpis nieliczbowy', 'wpisy nieliczbowe', 'wpisów nieliczbowych')}, np. ${examples.map((e) => `„${e}”`).join(', ')}.`, 'wd-note'));
    if (values.length === 0) return card(`Opis kolumny „${name}”`, skipped, para('Brak liczb do opisania.', 'wd-warn'));
    const d = describeValues(values);
    const f = makeFormatter(values);
    const rows: Array<[string, string]> = [
      ['liczba wartości', fmtInt(d.n)],
      ['średnia (mean)', f(d.mean)],
      ['mediana (median)', f(d.median)],
      ['odchylenie standardowe (standard deviation)', d.n >= 2 ? f(d.sd) : '—'],
      ['minimum', f(d.min)],
      ['p5 — 5. percentyl (percentile)', f(d.p5)],
      ['p25 — kwartyl dolny', f(d.p25)],
      ['p75 — kwartyl górny', f(d.p75)],
      ['p95 — 95. percentyl', f(d.p95)],
      ['maksimum', f(d.max)],
    ];
    return card(
      `Opis kolumny „${name}”`,
      skipped,
      h('dl', { class: 'wd-dl' }, rows.map(([k, v]) => h('div', { class: 'wd-dl-row' }, h('dt', null, k), h('dd', null, v)))),
      para(describeSentence(d, f)),
      h('h4', { class: 'wd-h4' }, 'Wzory słownie'),
      formulas([meanFormula(d, f), medianFormula(d, f), sdFormula(d, f), percentileFormula(d, 95, f), iqrFormula(d, f)]),
      links(['1.1', '1.2', '1.4', '1.6']),
    );
  };

  const bootstrapCard = (name: string, values: number[]): HTMLElement => {
    const used = effectiveResamples(resamples, values.length, stat);
    const b = bootstrapStat(values, stat, { seed, resamples: used });
    const f = makeFormatter(values);
    const what = `${STAT_NAMES[stat].gen} kolumny „${name}”`;
    const hist = histogramSvg(
      b.distribution,
      [
        { value: b.lower, label: 'od', tone: 'ink' },
        { value: b.upper, label: 'do', tone: 'ink' },
        { value: b.estimate, label: STAT_NAMES[stat].nom, tone: 'orange' },
      ],
      (x) => x < b.lower || x > b.upper,
      `Histogram ${fmtInt(b.resamples)} wyników z losowań bootstrapowych; pomarańczowe słupki poza przedziałem`,
      f,
    );
    const extra: Node[] = [];
    if (b.tInterval) {
      extra.push(
        para(
          `Dla porównania klasyczny przedział t (z wzoru: średnia ± mnożnik × odchylenie / pierwiastek z liczby): od ${f(b.tInterval.lower)} do ${f(b.tInterval.upper)}. Przy dużej próbie i niezbyt długim ogonie oba przedziały są podobne.`,
          'wd-note',
        ),
      );
    }
    return card(
      `Bootstrap: przedział ufności dla ${STAT_NAMES[stat].gen}`,
      para(`Bootstrap (bootstrap) udaje wiele nowych prób, losując ze zwracaniem z Twoich danych. Rozrzut ${STAT_NAMES[stat].gen} w tych losowaniach pokazuje, jak bardzo mogłaby się zmienić przy innej próbie.`),
      resamplesNote(used),
      formulas(bootstrapFormula(b, values.length, f)),
      hist,
      para(ciSentence(what, b.lower, b.upper, b.level, f).replace('Przedział ufności', 'Przedział ufności (confidence interval)')),
      extra,
      independenceNote(),
      links(['6.5', '6.8', '6.9']),
    );
  };

  const groupsCard = (): HTMLElement => {
    const t = table!;
    const split = groupValues(t, valueCol, groupCol);
    const notes: HTMLElement[] = [];
    if (split.noLabel > 0) notes.push(para(`Pominięto ${fmtCount(split.noLabel, 'wiersz', 'wiersze', 'wierszy')} bez nazwy grupy.`, 'wd-note'));
    if (split.noValue > 0) notes.push(para(`Pominięto ${fmtCount(split.noValue, 'wiersz', 'wiersze', 'wierszy')} bez liczby w kolumnie „${t.headers[valueCol]}”.`, 'wd-note'));
    if (split.tooMany) notes.push(para('Grup jest ponad 50 — do wyboru pokazano pierwsze 50.', 'wd-note'));
    const a = split.groups.find((g) => g.label === groupA);
    const b = split.groups.find((g) => g.label === groupB);
    const title = 'Test permutacyjny: dwie grupy';
    if (!a || !b || a === b) return card(title, notes, para('Potrzebne są co najmniej dwie różne grupy w wybranej kolumnie.', 'wd-warn'), links(['7.1']));
    if (a.values.length < 2 || b.values.length < 2) return card(title, notes, para('Każda grupa musi mieć co najmniej dwie liczby.', 'wd-warn'), links(['7.1']));
    const n = a.values.length + b.values.length;
    const used = effectiveResamples(resamples, n, stat);
    const r = twoGroupTest(a, b, stat, { seed, resamples: used });
    const f = makeFormatter([...a.values, ...b.values]);
    const nm = STAT_NAMES[stat].nom;
    const obsText = fmtSignedWith(r.observed, f);
    const hist = histogramSvg(
      r.diffs,
      [
        { value: 0, label: 'zero', tone: 'ink' },
        { value: r.observed, label: 'nasza różnica', tone: 'orange' },
      ],
      (x) => Math.abs(x) >= Math.abs(r.observed),
      `Histogram ${fmtInt(r.resamples)} różnic z tasowań etykiet; pomarańczowe słupki co najmniej tak daleko od zera jak nasza różnica`,
      f,
    );
    return card(
      title,
      notes,
      h(
        'dl',
        { class: 'wd-dl' },
        [
          [`grupa A „${r.labelA}”`, `${fmtInt(r.nA)} ${plural(r.nA, 'wartość', 'wartości', 'wartości')}, ${nm} ${f(r.statA)}`],
          [`grupa B „${r.labelB}”`, `${fmtInt(r.nB)} ${plural(r.nB, 'wartość', 'wartości', 'wartości')}, ${nm} ${f(r.statB)}`],
        ].map(([k, v]) => h('div', { class: 'wd-dl-row' }, h('dt', null, k), h('dd', null, v))),
      ),
      para(`Test permutacyjny (permutation test) pyta, czy taka różnica mogła wyjść z samego przypadku. Sceptyk mówi: „etykiety grup nic nie znaczą”. Jeśli ma rację, wolno je przetasować — liczebności grup zostają, wartości losowo zmieniają grupę.`),
      resamplesNote(used),
      formulas([
        differenceFormula(r, f),
        `${fmtInt(r.resamples)} razy: przetasuj etykiety A/B między wszystkimi ${fmtInt(n)} wartościami i policz różnicę od nowa`,
        `co najmniej tak skrajne = |różnica z tasowania| ≥ |${obsText}|; takich tasowań: ${fmtInt(r.extreme)}`,
        pValueFormula(r.extreme, r.resamples, 'tasowań'),
      ]),
      hist,
      para(pSentence(r.pValue, 'etykiety grup nic nie znaczyły', obsText, r.extreme, r.resamples, 'tasowań')),
      para(ciSentence(`różnicy ${STAT_NAMES[stat].genPl} (B − A; bootstrap, każda grupa losowana osobno)`, r.ci.lower, r.ci.upper, r.ci.level, f)),
      independenceNote(),
      links(['7.1', '6.8']),
    );
  };

  const pairedCard = (): HTMLElement => {
    const t = table!;
    const p = pairedValues(t, valueCol, afterCol);
    const title = `Przed/po w parach: „${t.headers[valueCol]}” → „${t.headers[afterCol]}”`;
    const notes: HTMLElement[] = [];
    if (p.incomplete > 0) notes.push(para(`Pominięto ${fmtCount(p.incomplete, 'wiersz', 'wiersze', 'wierszy')} bez liczby w jednej z dwóch kolumn — para musi być pełna.`, 'wd-note'));
    if (p.diffs.length < 2) return card(title, notes, para('Potrzebne są co najmniej dwie pełne pary.', 'wd-warn'), links(['8.C4']));
    const used = effectiveResamples(resamples, p.diffs.length, stat);
    const s = pairedAnalysis(p, stat, pairedMethod, { seed, resamples: used });
    const f = makeFormatter(p.diffs.concat(p.before));
    const nm = STAT_NAMES[stat];
    const obsText = fmtSignedWith(s.observed, f);
    const body: Node[] = [
      para(`Każdy wiersz to ta sama jednostka zmierzona dwa razy, więc liczymy różnicę w wierszu (po − przed). Porównanie par usuwa różnice między jednostkami (szybki i wolny sprzęt), zostaje sama zmiana.`),
      resamplesNote(used) ?? h('span'),
    ];
    if (s.test) {
      const test = s.test;
      body.push(
        formulas([pairedFormula(s, p, f), ...signFlipSteps(s)]),
        histogramSvg(
          test.distribution,
          [
            { value: 0, label: 'zero', tone: 'ink' },
            { value: s.observed, label: `${nm.nom} różnic`, tone: 'orange' },
          ],
          (x) => Math.abs(x) >= Math.abs(s.observed),
          `Histogram ${fmtInt(test.resamples)} wyników z losowego odwracania znaków; pomarańczowe słupki co najmniej tak daleko od zera jak wynik zaobserwowany`,
          f,
        ),
        para(pSentence(test.pValue, 'zmiana nie miała kierunku (każda różnica równie dobrze mogła mieć przeciwny znak)', obsText, test.extreme, test.resamples, 'losowań')),
        para(`Sam przedział dla tej zmiany pokaże metoda „bootstrap różnic”.`, 'wd-note'),
      );
    } else if (s.boot) {
      const b = s.boot;
      const excludes = b.lower > 0 || b.upper < 0;
      body.push(
        formulas([pairedFormula(s, p, f), ...bootstrapFormula(b, s.n, f)]),
        histogramSvg(
          b.distribution,
          [
            { value: 0, label: 'zero', tone: 'ink' },
            { value: s.observed, label: nm.nom, tone: 'orange' },
          ],
          (x) => x < b.lower || x > b.upper,
          `Histogram ${fmtInt(b.resamples)} wyników bootstrapu różnic; pomarańczowe słupki poza przedziałem`,
          f,
        ),
        para(ciSentence(`${nm.gen} różnic po − przed`, b.lower, b.upper, b.level, f)),
        para(
          excludes
            ? `Przedział nie obejmuje zera: zmiana w tę stronę jest zgodna z danymi, brak zmiany — słabo zgodny.`
            : `Przedział obejmuje zero: dane są zgodne zarówno z brakiem zmiany, jak i ze zmianą w każdą stronę w tych granicach.`,
        ),
      );
    }
    body.push(
      para(
        `Uwaga: „przed” i „po” to zwykle dwa różne okresy. Test mówi tylko, czy zmiana jest większa niż przypadek — nie, czy spowodowała ją aktualizacja. W tym samym czasie mogło się zmienić coś innego (trend, sezon, skład graczy) — patrz część 11.`,
        'wd-note',
      ),
      links(['8.C4', '8.C1', '6.8', '11.4', '11.6']),
    );
    return card(title, notes, body);
  };

  // ───────────── składanie widoku ─────────────
  el.append(
    h(
      'div',
      { class: 'wd' },
      h('h2', { class: 'wd-title' }, 'Własne dane'),
      h('p', { class: 'wd-lead' }, 'Wklej tabelę CSV albo wybierz plik z dysku i policz opis, bootstrap, test permutacyjny albo porównanie przed/po.'),
      h('p', { class: 'wd-privacy' }, 'Twoje dane nie opuszczają przeglądarki: plik czyta się na tym urządzeniu, nic nie jest wysyłane do sieci ani zapisywane.'),
      h(
        'section',
        { class: 'wd-input-box' },
        h('label', { class: 'wd-label', for: textId }, 'Tekst CSV (pierwszy wiersz to nazwy kolumn)'),
        textarea,
        h('p', { class: 'wd-hint' }, `Separator: średnik, przecinek albo tabulator — wykrywany sam. Liczby z przecinkiem albo kropką dziesiętną. Najwyżej ${fmtInt(MAX_ROWS)} wierszy, plik do ${fmtBytes(MAX_FILE_BYTES)}.`),
        h('div', { class: 'wd-row' }, parseBtn, h('label', { class: 'wd-btn wd-file-label', for: fileId }, 'Wybierz plik z dysku', fileInput), exampleBtn, clearBtn),
        loadMsg,
      ),
      previewBox,
      settingsBox,
      resultsBox,
      h('p', { class: 'wd-hint wd-footer' }, `Poziom ufności przedziałów: ${fmtPct(LEVEL)}. Wartość p z tasowań nigdy nie wychodzi zero: najmniejsza możliwa to 1 / (liczba powtórzeń + 1).`),
    ),
  );

  return () => {
    disposed = true;
    window.clearTimeout(timer);
    if (reader) {
      reader.onload = null;
      reader.onerror = null;
      reader.abort();
      reader = null;
    }
    disposer.dispose();
    setChildren(el);
  };
}

const tool: Tool = {
  id: 'wlasne-dane',
  title: 'Własne dane',
  summary: 'Wklej CSV i policz opis, bootstrap albo test permutacyjny — wszystko w przeglądarce.',
  mount,
};

export default tool;

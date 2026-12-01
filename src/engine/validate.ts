/**
 * Kontrole poprawności używane przez testy dymne (tests/lessons.smoke.test.ts):
 *   validateScene  — czy opis obrazu (SceneSpec) da się narysować: skończone liczby, unikalne klucze…
 *   validateLesson — statyczna kontrola lekcji: komplet kroków, zadań z podpowiedziami, ściągi…
 * Obie zwracają listę problemów po polsku (pusta lista = w porządku). Niczego nie rzucają.
 */
import { normalizeParam } from './env';
import { parseNumber } from './format';
import type {
  ActorSpec,
  AxisSpec,
  BlocksSpec,
  CodeSnippet,
  Demo,
  LabelsSpec,
  Lesson,
  LinesSpec,
  OverlaySpec,
  ParamDef,
  PlaneSpec,
  PredictTask,
  SceneSpec,
  Task,
  Trap,
  TreeNode,
} from './types';

/** Powyżej tylu problemów lista jest ucinana (2000 klocków z NaN to wciąż jeden błąd). */
const MAX_PROBLEMS = 40;

const COLOR_ROLES = new Set([
  'blue',
  'orange',
  'blueSoft',
  'orangeSoft',
  'neutral',
  'muted',
  'ink',
  'grid',
  'floor',
  'accent',
  'highlight',
]);
const LEVELS = new Set(['rdzeń', 'pogłębienie', 'dodatek']);
const LABEL_STYLES = new Set(['normal', 'value', 'title', 'muted']);
const LABEL_ANCHORS = new Set(['center', 'left', 'right', 'top', 'bottom']);

/** Zbieracz problemów z limitem. */
class Problems {
  private readonly list: string[] = [];
  private extra = 0;

  add(message: string): void {
    if (this.list.length < MAX_PROBLEMS) this.list.push(message);
    else this.extra += 1;
  }

  result(): string[] {
    return this.extra > 0 ? [...this.list, `… i jeszcze ${this.extra} dalszych problemów`] : [...this.list];
  }
}

// ───────────────────────────── drobne sprawdzenia ─────────────────────────────

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const isFiniteNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isNonEmptyString = (x: unknown): x is string => typeof x === 'string' && x.trim() !== '';
const isVec3 = (x: unknown): x is [number, number, number] =>
  Array.isArray(x) && x.length === 3 && x.every(isFiniteNumber);
const isFn = (x: unknown): boolean => typeof x === 'function';
const isDynText = (x: unknown): boolean => isFn(x) || isNonEmptyString(x);

/** Ślady nieudanego formatowania liczby w tekście pokazywanym na ekranie. */
const BROKEN_TEXT = /\bNaN\b|\bundefined\b|\bInfinity\b|\[object /;

function isColor(x: unknown): boolean {
  return typeof x === 'string' && (COLOR_ROLES.has(x) || /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(x));
}

/** Zwraca powtórzone wartości (każdą raz). Klucze 1 i '1' uznajemy za ten sam; brak klucza zgłaszany jest osobno. */
function duplicates(keys: Array<string | number>): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const k of keys) {
    if (k === undefined || k === null || k === '') continue;
    const s = String(k);
    if (seen.has(s)) dup.add(s);
    seen.add(s);
  }
  return [...dup];
}

function listSome(items: string[], max = 5): string {
  return items.length > max ? `${items.slice(0, max).join(', ')} … (razem ${items.length})` : items.join(', ');
}

// ───────────────────────────── scena ─────────────────────────────

function checkText(p: Problems, where: string, text: unknown, required: boolean): void {
  if (text === undefined && !required) return;
  if (typeof text !== 'string') {
    p.add(`${where}: tekst nie jest napisem`);
    return;
  }
  if (required && text.trim() === '') p.add(`${where}: pusty tekst`);
  if (BROKEN_TEXT.test(text)) p.add(`${where}: tekst wygląda na nieudane formatowanie liczby („${text}”)`);
}

function checkOpacity(p: Problems, where: string, opacity: unknown): void {
  if (opacity === undefined) return;
  if (!isFiniteNumber(opacity) || opacity < 0 || opacity > 1) {
    p.add(`${where}: opacity = ${String(opacity)} poza zakresem 0…1`);
  }
}

function checkTags(p: Problems, where: string, tags: unknown): void {
  if (tags === undefined) return;
  if (!Array.isArray(tags) || tags.some((t) => !isNonEmptyString(t))) {
    p.add(`${where}: tags ma być listą niepustych napisów`);
  }
}

function checkKeys(p: Problems, where: string, items: Array<{ key: string | number }>): void {
  const bad = items.filter((it) => typeof it.key !== 'string' && !isFiniteNumber(it.key)).length;
  if (bad > 0) p.add(`${where}: ${bad} elementów bez klucza (key)`);
  const dup = duplicates(items.map((it) => it.key));
  if (dup.length > 0) p.add(`${where}: powtórzone klucze elementów: ${listSome(dup)}`);
}

function checkBlocks(p: Problems, where: string, a: BlocksSpec): void {
  if (!['box', 'sphere', 'cylinder'].includes(a.shape)) p.add(`${where}: nieznany kształt „${String(a.shape)}”`);
  if (!Array.isArray(a.items)) {
    p.add(`${where}: brak listy items`);
    return;
  }
  checkKeys(p, where, a.items);
  if (a.glowMinSize !== undefined && !(isFiniteNumber(a.glowMinSize) && a.glowMinSize >= 0)) {
    p.add(`${where}: glowMinSize musi być skończone i nieujemne`);
  }
  for (const it of a.items) {
    const at = `${where}, klocek ${String(it.key)}`;
    if (!isVec3(it.pos)) p.add(`${at}: pozycja nie jest trójką skończonych liczb`);
    const sizeOk = Array.isArray(it.size)
      ? isVec3(it.size) && it.size.every((s) => s >= 0)
      : isFiniteNumber(it.size) && it.size >= 0;
    if (!sizeOk) p.add(`${at}: rozmiar musi być skończony i nieujemny`);
    if (!isColor(it.color)) p.add(`${at}: nieznany kolor „${String(it.color)}”`);
    checkOpacity(p, at, it.opacity);
    checkTags(p, at, it.tags);
    checkText(p, `${at}, opis`, it.info, false);
  }
}

function checkLines(p: Problems, where: string, a: LinesSpec): void {
  if (!Array.isArray(a.series)) {
    p.add(`${where}: brak listy series`);
    return;
  }
  checkKeys(p, where, a.series);
  for (const s of a.series) {
    const at = `${where}, linia ${String(s.key)}`;
    if (!Array.isArray(s.points)) {
      p.add(`${at}: brak listy punktów`);
    } else {
      const bad = s.points.filter((pt) => !isVec3(pt)).length;
      if (bad > 0) p.add(`${at}: ${bad} punktów z nieskończoną lub brakującą współrzędną`);
    }
    if (!isColor(s.color)) p.add(`${at}: nieznany kolor „${String(s.color)}”`);
    if (s.width !== undefined && !(isFiniteNumber(s.width) && s.width > 0)) p.add(`${at}: grubość musi być dodatnia`);
    checkOpacity(p, at, s.opacity);
    checkTags(p, at, s.tags);
  }
}

function checkAxis(p: Problems, where: string, a: AxisSpec): void {
  if (!isVec3(a.from) || !isVec3(a.to)) {
    p.add(`${where}: końce osi (from, to) muszą być trójkami skończonych liczb`);
  } else if (a.from.every((v, i) => v === a.to[i])) {
    p.add(`${where}: oś o zerowej długości (from = to)`);
  }
  if (!Array.isArray(a.ticks)) {
    p.add(`${where}: brak listy ticks`);
  } else {
    a.ticks.forEach((tick, i) => {
      if (!isFiniteNumber(tick.t) || tick.t < 0 || tick.t > 1) {
        p.add(`${where}, kreska ${i + 1}: tick.t = ${String(tick.t)} poza zakresem 0…1`);
      }
      checkText(p, `${where}, kreska ${i + 1}`, tick.label, false);
    });
  }
  checkText(p, `${where}, tytuł`, a.title, false);
  if (a.tickDir !== undefined && !isVec3(a.tickDir)) p.add(`${where}: tickDir nie jest trójką skończonych liczb`);
  if (a.grid !== undefined) {
    if (!isVec3(a.grid.dir)) p.add(`${where}: grid.dir nie jest trójką skończonych liczb`);
    if (!isFiniteNumber(a.grid.length) || a.grid.length < 0) p.add(`${where}: grid.length musi być skończone i nieujemne`);
  }
  checkOpacity(p, where, a.opacity);
}

function checkLabels(p: Problems, where: string, a: LabelsSpec): void {
  if (!Array.isArray(a.items)) {
    p.add(`${where}: brak listy items`);
    return;
  }
  checkKeys(p, where, a.items);
  for (const it of a.items) {
    const at = `${where}, podpis ${String(it.key)}`;
    if (!isVec3(it.pos)) p.add(`${at}: pozycja nie jest trójką skończonych liczb`);
    checkText(p, at, it.text, true);
    if (it.style !== undefined && !LABEL_STYLES.has(it.style)) p.add(`${at}: nieznany styl „${String(it.style)}”`);
    if (it.anchor !== undefined && !LABEL_ANCHORS.has(it.anchor)) p.add(`${at}: nieznane zakotwiczenie „${String(it.anchor)}”`);
    if (it.color !== undefined && !isColor(it.color)) p.add(`${at}: nieznany kolor „${String(it.color)}”`);
    checkTags(p, at, it.tags);
    checkOpacity(p, at, it.opacity);
  }
}

function checkPlane(p: Problems, where: string, a: PlaneSpec): void {
  if (!isVec3(a.center)) p.add(`${where}: środek nie jest trójką skończonych liczb`);
  if (!(Array.isArray(a.size) && a.size.length === 2 && a.size.every((s) => isFiniteNumber(s) && s >= 0))) {
    p.add(`${where}: rozmiar musi być parą skończonych, nieujemnych liczb`);
  }
  if (!['x', 'y', 'z'].includes(a.normal)) p.add(`${where}: normal musi być 'x', 'y' albo 'z'`);
  if (!isColor(a.color)) p.add(`${where}: nieznany kolor „${String(a.color)}”`);
  checkOpacity(p, where, a.opacity);
  checkTags(p, where, a.tags);
}

function checkActor(p: Problems, where: string, a: ActorSpec): void {
  switch (a.kind) {
    case 'blocks':
      return checkBlocks(p, where, a);
    case 'lines':
      return checkLines(p, where, a);
    case 'axis':
      return checkAxis(p, where, a);
    case 'labels':
      return checkLabels(p, where, a);
    case 'plane':
      return checkPlane(p, where, a);
    default:
      p.add(`${where}: nieznany rodzaj aktora „${String((a as { kind?: unknown }).kind)}”`);
  }
}

function checkTree(p: Problems, where: string, node: TreeNode, depth: number): void {
  if (!isObject(node)) {
    p.add(`${where}: węzeł drzewa nie jest obiektem`);
    return;
  }
  checkText(p, `${where}, węzeł`, node.label, true);
  checkText(p, `${where}, węzeł „${String(node.label)}”, wartość`, node.value, false);
  checkText(p, `${where}, węzeł „${String(node.label)}”, gałąź`, node.edge, false);
  if (node.color !== undefined && !isColor(node.color)) p.add(`${where}, węzeł „${node.label}”: nieznany kolor`);
  if (depth > 20) {
    p.add(`${where}: drzewo głębsze niż 20 poziomów`);
    return;
  }
  for (const child of node.children ?? []) checkTree(p, where, child, depth + 1);
}

function checkOverlay(p: Problems, where: string, o: OverlaySpec): void {
  checkText(p, `${where}, tytuł`, o.title, false);
  if (o.placement !== undefined && !['corner', 'corner-left', 'bottom', 'full'].includes(o.placement)) {
    p.add(`${where}: placement musi być 'corner', 'corner-left', 'bottom' albo 'full'`);
  }
  if (o.kind === 'table') {
    if (!Array.isArray(o.columns) || !Array.isArray(o.rows)) {
      p.add(`${where}: tabela musi mieć columns i rows`);
      return;
    }
    o.columns.forEach((c, i) => checkText(p, `${where}, kolumna ${i + 1}`, c, false));
    o.rows.forEach((row, i) => {
      const at = `${where}, wiersz ${i + 1}`;
      checkText(p, `${at}, nagłówek`, row.header, false);
      if (!Array.isArray(row.cells)) {
        p.add(`${at}: brak komórek`);
        return;
      }
      // Lista kolumn może, ale nie musi, zawierać kolumnę nagłówków wierszy.
      if (row.cells.length !== o.columns.length && row.cells.length !== o.columns.length - 1) {
        p.add(`${at}: ${row.cells.length} komórek przy ${o.columns.length} kolumnach`);
      }
      row.cells.forEach((cell, j) => checkText(p, `${at}, komórka ${j + 1}`, cell?.text, false));
    });
  } else if (o.kind === 'tree') {
    checkTree(p, where, o.root, 0);
  } else {
    p.add(`${where}: nieznany rodzaj panelu „${String((o as { kind?: unknown }).kind)}”`);
  }
}

/**
 * Sprawdza, czy opis obrazu da się narysować. Zwraca listę problemów (pusta = dobrze):
 * brak kamery, powtórzone id aktorów lub klucze elementów, NaN / nieskończoność we współrzędnych,
 * opacity poza 0…1, tick.t poza 0…1, nieznane kolory, teksty z „NaN" itp.
 */
export function validateScene(spec: SceneSpec): string[] {
  const p = new Problems();
  if (!isObject(spec)) return ['scena: view nie zwróciło obiektu SceneSpec'];

  // kamera
  const cam = spec.camera;
  if (!isObject(cam)) {
    p.add('kamera: brak kamery');
  } else {
    if (cam.mode !== 'ortho' && cam.mode !== 'persp') p.add(`kamera: nieznany tryb „${String(cam.mode)}”`);
    if (!isVec3(cam.position)) p.add('kamera: pozycja nie jest trójką skończonych liczb');
    if (!isVec3(cam.target)) p.add('kamera: cel nie jest trójką skończonych liczb');
    if (isVec3(cam.position) && isVec3(cam.target) && cam.position.every((v, i) => v === cam.target[i])) {
      p.add('kamera: pozycja i cel to ten sam punkt');
    }
    if (cam.viewHeight !== undefined && !(isFiniteNumber(cam.viewHeight) && cam.viewHeight > 0)) {
      p.add('kamera: viewHeight musi być dodatnie');
    }
    if (cam.fov !== undefined && !(isFiniteNumber(cam.fov) && cam.fov > 0 && cam.fov < 180)) {
      p.add('kamera: fov musi być między 0 a 180 stopni');
    }
  }

  // aktorzy
  if (!Array.isArray(spec.actors)) {
    p.add('scena: brak listy aktorów (actors)');
  } else {
    const ids = spec.actors.map((a) => (isObject(a) ? (a.id as string) : ''));
    for (const id of duplicates(ids)) p.add(`aktor »${id}«: powtórzone id aktora`);
    spec.actors.forEach((a, i) => {
      if (!isObject(a)) {
        p.add(`aktor nr ${i + 1}: nie jest obiektem`);
        return;
      }
      if (!isNonEmptyString(a.id)) p.add(`aktor nr ${i + 1}: brak id`);
      checkActor(p, `aktor »${String(a.id)}«`, a);
    });
  }

  // panele HTML
  if (spec.overlays !== undefined) {
    if (!Array.isArray(spec.overlays)) {
      p.add('scena: overlays ma być listą');
    } else {
      for (const id of duplicates(spec.overlays.map((o) => o?.id ?? ''))) p.add(`panel »${id}«: powtórzone id panelu`);
      spec.overlays.forEach((o, i) => {
        if (!isObject(o)) {
          p.add(`panel nr ${i + 1}: nie jest obiektem`);
          return;
        }
        if (!isNonEmptyString(o.id)) p.add(`panel nr ${i + 1}: brak id`);
        checkOverlay(p, `panel »${String(o.id)}«`, o);
      });
    }
  }

  checkTags(p, 'scena: emphasize', spec.emphasize);
  checkText(p, 'scena: podpis (caption)', spec.caption, false);
  if (spec.transition !== undefined) {
    const { duration, stagger } = spec.transition;
    if (duration !== undefined && !(isFiniteNumber(duration) && duration >= 0)) {
      p.add('scena: transition.duration musi być skończone i nieujemne');
    }
    if (stagger !== undefined && !(isFiniteNumber(stagger) && stagger >= 0)) {
      p.add('scena: transition.stagger musi być skończone i nieujemne');
    }
  }
  return p.result();
}

// ───────────────────────────── lekcja ─────────────────────────────

function checkParams(p: Problems, where: string, defs: unknown): Set<string> {
  const ids = new Set<string>();
  if (!Array.isArray(defs)) {
    p.add(`${where}: params ma być listą`);
    return ids;
  }
  for (const id of duplicates(defs.map((d: ParamDef) => d?.id ?? ''))) p.add(`${where}: powtórzone id parametru „${id}”`);
  for (const def of defs as ParamDef[]) {
    if (!isObject(def) || !isNonEmptyString(def.id)) {
      p.add(`${where}: parametr bez id`);
      continue;
    }
    ids.add(def.id);
    const at = `${where}, parametr ${def.id}`;
    if (!isNonEmptyString(def.label)) p.add(`${at}: brak etykiety (label)`);
    if (def.kind === 'slider') {
      if (!isFiniteNumber(def.default)) {
        p.add(`${at}: wartość domyślna suwaka musi być liczbą`);
        continue;
      }
      if (def.values !== undefined) {
        if (!Array.isArray(def.values) || def.values.length < 2 || !def.values.every(isFiniteNumber)) {
          p.add(`${at}: values ma być listą co najmniej dwóch liczb`);
          continue;
        }
      } else {
        if (!isFiniteNumber(def.min) || !isFiniteNumber(def.max) || !(def.min < def.max)) {
          p.add(`${at}: suwak potrzebuje min < max (albo listy values)`);
          continue;
        }
        if (def.step !== undefined && !(isFiniteNumber(def.step) && def.step > 0)) p.add(`${at}: step musi być dodatni`);
      }
      if (def.scale === 'log') {
        const lowest = def.values ? Math.min(...def.values) : (def.min as number);
        if (!(lowest > 0)) p.add(`${at}: skala logarytmiczna wymaga wartości dodatnich`);
      }
      if (normalizeParam(def, def.default) !== def.default) {
        p.add(`${at}: wartość domyślna ${String(def.default)} nie leży na suwaku (zakres, krok lub values)`);
      }
    } else if (def.kind === 'toggle') {
      if (typeof def.default !== 'boolean') p.add(`${at}: wartość domyślna przełącznika musi być true albo false`);
    } else if (def.kind === 'choice') {
      const options = def.options;
      if (!Array.isArray(options) || options.length < 2) {
        p.add(`${at}: lista wyboru potrzebuje co najmniej dwóch opcji`);
        continue;
      }
      for (const v of duplicates(options.map((o) => o.value))) p.add(`${at}: powtórzona opcja „${v}”`);
      if (options.some((o) => !isNonEmptyString(o.value) || !isNonEmptyString(o.label))) {
        p.add(`${at}: każda opcja potrzebuje value i label`);
      }
      if (!options.some((o) => o.value === def.default)) p.add(`${at}: wartość domyślna nie jest żadną z opcji`);
    } else {
      p.add(`${at}: nieznany rodzaj „${String((def as { kind?: unknown }).kind)}”`);
    }
  }
  return ids;
}

function checkDemo(p: Problems, where: string, demo: Demo<unknown>): Set<string> {
  if (!isObject(demo)) {
    p.add(`${where}: brak sceny (demo)`);
    return new Set();
  }
  const ids = checkParams(p, where, demo.params);
  if (!isFn(demo.init)) p.add(`${where}: brak funkcji init`);
  if (!isFn(demo.view)) p.add(`${where}: brak funkcji view`);
  if (demo.formulas !== undefined && !isFn(demo.formulas)) p.add(`${where}: formulas ma być funkcją`);
  if (demo.readouts !== undefined && !isFn(demo.readouts)) p.add(`${where}: readouts ma być funkcją`);
  if (demo.intro !== undefined && !isNonEmptyString(demo.intro)) p.add(`${where}: pusta instrukcja (intro)`);
  if (demo.actions !== undefined) {
    if (!Array.isArray(demo.actions)) {
      p.add(`${where}: actions ma być listą`);
    } else {
      for (const id of duplicates(demo.actions.map((a) => a?.id ?? ''))) p.add(`${where}: powtórzone id akcji „${id}”`);
      for (const action of demo.actions) {
        const at = `${where}, akcja ${String(action?.id)}`;
        if (!isNonEmptyString(action?.id)) p.add(`${where}: akcja bez id`);
        if (!isNonEmptyString(action?.label)) p.add(`${at}: brak etykiety przycisku (label)`);
        if (!isFn(action?.run)) p.add(`${at}: brak funkcji run`);
      }
    }
  }
  return ids;
}

const HINT_NAMES = ['pierwszej', 'drugiej', 'trzeciej'];

/** Czy lista id jest podzbiorem znanych (i jest listą napisów). */
function idsWithin(list: unknown, known: Set<string>): boolean {
  return Array.isArray(list) && list.every((id) => typeof id === 'string' && known.has(id));
}

function checkPredictSample(task: PredictTask, sample: unknown): string | null {
  const input = task.input;
  switch (input.type) {
    case 'number':
    case 'slider':
      return isFiniteNumber(sample) ? null : 'ma być liczbą';
    case 'range':
      return Array.isArray(sample) && sample.length === 2 && sample.every(isFiniteNumber) && sample[0] <= sample[1]
        ? null
        : 'ma być parą liczb [od, do]';
    case 'choice':
      return typeof sample === 'string' && input.options.some((o) => o.id === sample) ? null : 'ma być id jednej z opcji';
    default:
      return null;
  }
}

/** Kontrola jednego zadania (także etapu studium i predykcji z kroku). `seenIds` pilnuje unikalności id w całej lekcji. */
function checkTask(p: Problems, task: Task, seenIds: Set<string>, origin: string): void {
  if (!isObject(task)) {
    p.add(`${origin}: zadanie nie jest obiektem`);
    return;
  }
  const at = `zadanie ${isNonEmptyString(task.id) ? task.id : `(bez id, ${origin})`}`;
  if (!isNonEmptyString(task.id)) p.add(`${origin}: zadanie bez id`);
  else if (seenIds.has(task.id)) p.add(`${at}: powtórzone id zadania`);
  else seenIds.add(task.id);

  if (!isNonEmptyString(task.title)) p.add(`${at}: brak tytułu`);
  if (!isNonEmptyString(task.prompt)) p.add(`${at}: brak treści (prompt)`);
  if (!Array.isArray(task.hints)) {
    p.add(`${at}: brak podpowiedzi (potrzebne trzy)`);
  } else {
    for (let i = 0; i < 3; i++) {
      if (!isNonEmptyString(task.hints[i])) p.add(`${at}: brak ${HINT_NAMES[i]} podpowiedzi`);
    }
    if (task.hints.length > 3) p.add(`${at}: więcej niż trzy podpowiedzi`);
  }
  if (!isNonEmptyString(task.explanation)) p.add(`${at}: brak wyjaśnienia (explanation)`);
  if (task.kind !== 'studium' && !isObject(task.samples)) {
    p.add(`${at}: brak przykładowych odpowiedzi (samples)`);
    return;
  }

  switch (task.kind) {
    case 'wybor': {
      if (!Array.isArray(task.options) || task.options.length < 2) {
        p.add(`${at}: potrzebne co najmniej dwie opcje`);
        break;
      }
      const ids = new Set(task.options.map((o) => o.id));
      for (const id of duplicates(task.options.map((o) => o.id))) p.add(`${at}: powtórzone id opcji „${id}”`);
      const right = task.options.filter((o) => o.correct === true).length;
      if (right === 0) p.add(`${at}: żadna opcja nie jest poprawna`);
      if (!task.multiple && right > 1) p.add(`${at}: kilka poprawnych opcji, a zadanie nie ma multiple: true`);
      for (const o of task.options) {
        if (!isNonEmptyString(o.id)) p.add(`${at}: opcja bez id`);
        if (!isNonEmptyString(o.text)) p.add(`${at}, opcja ${o.id}: brak tekstu`);
        if (!isNonEmptyString(o.why)) p.add(`${at}, opcja ${o.id}: brak wyjaśnienia (why)`);
      }
      if (!idsWithin(task.samples.correct, ids) || task.samples.correct.length === 0) p.add(`${at}: samples.correct ma być listą id opcji`);
      if (!idsWithin(task.samples.wrong, ids) || task.samples.wrong.length === 0) p.add(`${at}: samples.wrong ma być niepustą listą id opcji`);
      break;
    }
    case 'liczbowe': {
      if (!isFiniteNumber(task.answer)) p.add(`${at}: odpowiedź (answer) musi być skończoną liczbą`);
      if (!isFiniteNumber(task.tolerance) || task.tolerance < 0) p.add(`${at}: tolerancja musi być nieujemna`);
      if (!isNonEmptyString(task.answerText)) p.add(`${at}: brak answerText`);
      if (task.mistakes !== undefined) {
        if (!Array.isArray(task.mistakes)) p.add(`${at}: mistakes ma być listą`);
        else {
          task.mistakes.forEach((m, i) => {
            const mAt = `${at}, pomyłka ${i + 1}`;
            if (!isObject(m) || !isFiniteNumber(m.value)) {
              p.add(`${mAt}: value musi być skończoną liczbą`);
              return;
            }
            const tol = m.tolerance ?? task.tolerance;
            if (!isFiniteNumber(tol) || tol < 0) p.add(`${mAt}: tolerancja musi być nieujemna`);
            if (!isNonEmptyString(m.message)) p.add(`${mAt}: brak komunikatu (message)`);
            else if (isNonEmptyString(task.answerText) && m.message.includes(task.answerText)) {
              p.add(`${mAt}: komunikat zdradza poprawną odpowiedź (zawiera answerText)`);
            }
            // przedziały pomyłki i poprawnej odpowiedzi nie mogą się stykać — inaczej ta sama liczba byłaby i dobra, i „pomyłką"
            if (isFiniteNumber(task.answer) && isFiniteNumber(task.tolerance) && isFiniteNumber(tol) && Math.abs(m.value - task.answer) <= tol + task.tolerance) {
              p.add(`${mAt}: wartość ${m.value} ± ${tol} zachodzi na poprawną odpowiedź ${task.answer} ± ${task.tolerance}`);
            }
          });
        }
      }
      if (!Array.isArray(task.solution) || task.solution.length === 0 || !task.solution.every(isNonEmptyString)) {
        p.add(`${at}: rozwiązanie (solution) ma być niepustą listą kroków`);
      }
      for (const key of ['correct', 'wrong'] as const) {
        const sample = task.samples[key];
        if (typeof sample !== 'string' || parseNumber(sample) === null) {
          p.add(`${at}: samples.${key} ma być tekstem dającym się odczytać jako liczba`);
        }
      }
      if (task.demo !== undefined) checkDemo(p, `${at}, scena`, task.demo);
      break;
    }
    case 'predykcja': {
      if (!isFn(task.reveal)) p.add(`${at}: brak funkcji reveal`);
      const input = task.input;
      if (!isObject(input)) {
        p.add(`${at}: brak opisu pola odpowiedzi (input)`);
        break;
      }
      if (input.type === 'slider' || input.type === 'range') {
        if (!isFiniteNumber(input.min) || !isFiniteNumber(input.max) || !(input.min < input.max)) p.add(`${at}: input potrzebuje min < max`);
        if (!(isFiniteNumber(input.step) && input.step > 0)) p.add(`${at}: input.step musi być dodatni`);
      } else if (input.type === 'number') {
        if (input.min !== undefined && input.max !== undefined && !(input.min < input.max)) p.add(`${at}: input potrzebuje min < max`);
      } else if (input.type === 'choice') {
        if (!Array.isArray(input.options) || input.options.length < 2) {
          p.add(`${at}: predykcja z wyborem potrzebuje co najmniej dwóch opcji`);
          break;
        }
        for (const id of duplicates(input.options.map((o) => o.id))) p.add(`${at}: powtórzone id opcji „${id}”`);
        if (input.options.some((o) => !isNonEmptyString(o.id) || !isNonEmptyString(o.text))) p.add(`${at}: każda opcja potrzebuje id i tekstu`);
      } else {
        p.add(`${at}: nieznany rodzaj pola „${String((input as { type?: unknown }).type)}”`);
        break;
      }
      for (const key of ['correct', 'wrong'] as const) {
        const problem = checkPredictSample(task, task.samples[key]);
        if (problem) p.add(`${at}: samples.${key} ${problem}`);
      }
      if (task.demo !== undefined) checkDemo(p, `${at}, scena`, task.demo);
      break;
    }
    case 'manipulacja': {
      if (!isFn(task.check)) p.add(`${at}: brak funkcji check`);
      const paramIds = checkDemo(p, `${at}, scena`, task.demo);
      for (const key of ['correct', 'wrong'] as const) {
        const sample = task.samples[key];
        if (!isObject(sample)) {
          p.add(`${at}: samples.${key} ma być zestawem ustawień suwaków`);
          continue;
        }
        const unknown = Object.keys(sample).filter((id) => !paramIds.has(id));
        if (unknown.length > 0) p.add(`${at}: samples.${key} ustawia nieistniejące suwaki: ${listSome(unknown)}`);
      }
      break;
    }
    case 'kolejnosc': {
      if (!Array.isArray(task.items) || task.items.length < 2) {
        p.add(`${at}: potrzebne co najmniej dwa kroki do ułożenia`);
        break;
      }
      const order = task.items.map((it) => it.id);
      for (const id of duplicates(order)) p.add(`${at}: powtórzone id kroku „${id}”`);
      for (const it of task.items) {
        if (!isNonEmptyString(it.id)) p.add(`${at}: krok bez id`);
        if (!isNonEmptyString(it.text)) p.add(`${at}, krok ${it.id}: brak tekstu`);
        if (!isNonEmptyString(it.why)) p.add(`${at}, krok ${it.id}: brak wyjaśnienia (why)`);
      }
      const isPermutation = (list: unknown): list is string[] =>
        Array.isArray(list) && list.length === order.length && order.every((id) => list.includes(id));
      if (!isPermutation(task.samples.correct) || !task.samples.correct.every((id, i) => id === order[i])) {
        p.add(`${at}: samples.correct ma powtarzać kolejność z items`);
      }
      if (!isPermutation(task.samples.wrong) || task.samples.wrong.every((id, i) => id === order[i])) {
        p.add(`${at}: samples.wrong ma być innym ułożeniem tych samych kroków`);
      }
      break;
    }
    case 'znajdz-blad': {
      if (!Array.isArray(task.segments) || task.segments.length < 2) {
        p.add(`${at}: potrzebne co najmniej dwa fragmenty`);
        break;
      }
      const ids = new Set(task.segments.map((s) => s.id));
      for (const id of duplicates(task.segments.map((s) => s.id))) p.add(`${at}: powtórzone id fragmentu „${id}”`);
      if (!task.segments.some((s) => s.isError === true)) p.add(`${at}: żaden fragment nie jest błędny`);
      for (const s of task.segments) {
        if (!isNonEmptyString(s.id)) p.add(`${at}: fragment bez id`);
        if (!isNonEmptyString(s.text)) p.add(`${at}, fragment ${s.id}: brak tekstu`);
        if (!isNonEmptyString(s.why)) p.add(`${at}, fragment ${s.id}: brak wyjaśnienia (why)`);
      }
      if (task.context !== undefined && !isNonEmptyString(task.context)) p.add(`${at}: pusty kontekst`);
      if (!isNonEmptyString(task.correctReasoning)) p.add(`${at}: brak poprawnego rozumowania (correctReasoning)`);
      if (!idsWithin(task.samples.correct, ids) || task.samples.correct.length === 0) p.add(`${at}: samples.correct ma być listą id fragmentów`);
      if (!idsWithin(task.samples.wrong, ids) || task.samples.wrong.length === 0) p.add(`${at}: samples.wrong ma być niepustą listą id fragmentów`);
      break;
    }
    case 'dobierz-metode': {
      if (!Array.isArray(task.options) || task.options.length < 2) {
        p.add(`${at}: potrzebne co najmniej dwie pozycje do wyboru`);
        break;
      }
      if (!Array.isArray(task.scenarios) || task.scenarios.length === 0) {
        p.add(`${at}: potrzebny co najmniej jeden scenariusz`);
        break;
      }
      const optionIds = new Set(task.options.map((o) => o.id));
      const scenarioIds = new Set(task.scenarios.map((s) => s.id));
      for (const id of duplicates(task.options.map((o) => o.id))) p.add(`${at}: powtórzone id pozycji „${id}”`);
      for (const id of duplicates(task.scenarios.map((s) => s.id))) p.add(`${at}: powtórzone id scenariusza „${id}”`);
      if (task.options.some((o) => !isNonEmptyString(o.id) || !isNonEmptyString(o.label))) p.add(`${at}: każda pozycja potrzebuje id i label`);
      for (const s of task.scenarios) {
        if (!isNonEmptyString(s.id)) p.add(`${at}: scenariusz bez id`);
        if (!isNonEmptyString(s.text)) p.add(`${at}, scenariusz ${s.id}: brak tekstu`);
        if (!optionIds.has(s.correct)) p.add(`${at}, scenariusz ${s.id}: poprawna odpowiedź „${String(s.correct)}” nie jest na liście`);
        if (!isNonEmptyString(s.why)) p.add(`${at}, scenariusz ${s.id}: brak wyjaśnienia (why)`);
      }
      for (const key of ['correct', 'wrong'] as const) {
        const sample = task.samples[key];
        const ok =
          isObject(sample) &&
          Object.entries(sample).every(([sid, oid]) => scenarioIds.has(sid) && typeof oid === 'string' && optionIds.has(oid));
        if (!ok) p.add(`${at}: samples.${key} ma być zestawem { id scenariusza: id pozycji }`);
      }
      break;
    }
    case 'studium': {
      if (!isNonEmptyString(task.intro)) p.add(`${at}: brak wprowadzenia (intro)`);
      if (!Array.isArray(task.stages) || task.stages.length === 0) {
        p.add(`${at}: studium bez etapów`);
        break;
      }
      for (const stage of task.stages) {
        if ((stage as Task)?.kind === 'studium') p.add(`${at}: etap studium nie może być kolejnym studium`);
        checkTask(p, stage, seenIds, `etap studium ${task.id}`);
      }
      break;
    }
    default:
      p.add(`${at}: nieznany rodzaj zadania „${String((task as { kind?: unknown }).kind)}”`);
  }
}

function checkTrap(p: Problems, trap: Trap): void {
  const at = `pułapka ${isNonEmptyString(trap?.id) ? trap.id : '(bez id)'}`;
  if (!isObject(trap)) {
    p.add('pułapka: nie jest obiektem');
    return;
  }
  if (!isNonEmptyString(trap.id)) p.add('pułapka: brak id');
  if (!isNonEmptyString(trap.title)) p.add(`${at}: brak tytułu`);
  if (!isNonEmptyString(trap.claim)) p.add(`${at}: brak kuszącej myśli (claim)`);
  if (!isNonEmptyString(trap.body)) p.add(`${at}: brak wyjaśnienia (body)`);
  if (trap.watch !== undefined && !isNonEmptyString(trap.watch)) p.add(`${at}: puste pole watch`);
  if (trap.demo !== undefined) checkDemo(p, `${at}, pokaz`, trap.demo);
  if (trap.fix !== undefined && (!isNonEmptyString(trap.fix.lessonId) || !isNonEmptyString(trap.fix.text))) {
    p.add(`${at}: odnośnik fix potrzebuje lessonId i text`);
  }
}

function checkSnippets(p: Problems, name: string, snippets: CodeSnippet[]): void {
  if (!Array.isArray(snippets) || snippets.length === 0) {
    p.add(`ściąga: brak przykładu kodu (${name})`);
    return;
  }
  snippets.forEach((s, i) => {
    if (!isNonEmptyString(s?.title)) p.add(`ściąga, ${name} nr ${i + 1}: brak tytułu`);
    if (!isNonEmptyString(s?.code)) p.add(`ściąga, ${name} nr ${i + 1}: pusty kod`);
    if (s?.note !== undefined && !isNonEmptyString(s.note)) p.add(`ściąga, ${name} nr ${i + 1}: pusta uwaga`);
  });
}

/**
 * Statyczna kontrola lekcji (bez uruchamiania kroków). Zwraca listę problemów z identyfikatorem miejsca,
 * np. „zadanie 2.1-z3: brak trzeciej podpowiedzi". Pusta lista = lekcja kompletna według kontraktu.
 */
export function validateLesson(lesson: Lesson): string[] {
  const p = new Problems();
  if (!isObject(lesson)) return ['lekcja: brak obiektu lekcji (eksport domyślny)'];

  // nagłówek
  if (!isNonEmptyString(lesson.id)) p.add('lekcja: brak id');
  if (!isNonEmptyString(lesson.title)) p.add('lekcja: brak tytułu');
  if (!isFiniteNumber(lesson.part)) p.add('lekcja: brak numeru części (part)');
  if (!LEVELS.has(lesson.level)) p.add(`lekcja: nieznany poziom „${String(lesson.level)}”`);
  if (!Array.isArray(lesson.requires) || lesson.requires.some((r) => !isNonEmptyString(r))) {
    p.add('lekcja: requires ma być listą id lekcji');
  }
  if (lesson.defaultSeed !== undefined && !(Number.isInteger(lesson.defaultSeed) && lesson.defaultSeed >= 0)) {
    p.add('lekcja: defaultSeed musi być nieujemną liczbą całkowitą');
  }
  if (!isDynText(lesson.question)) p.add('lekcja: brak pytania (question)');
  if (!isFn(lesson.setup)) p.add('lekcja: brak funkcji setup');
  if (!isFn(lesson.view)) p.add('lekcja: brak funkcji view');

  const paramIds = checkParams(p, 'lekcja', lesson.params);
  const taskIds = new Set<string>();

  // kroki
  if (!Array.isArray(lesson.steps) || lesson.steps.length === 0) {
    p.add('lekcja: potrzebny co najmniej jeden krok');
  } else {
    for (const id of duplicates(lesson.steps.map((s) => s?.id ?? ''))) p.add(`krok ${id}: powtórzone id kroku`);
    lesson.steps.forEach((step, i) => {
      const at = `krok ${isNonEmptyString(step?.id) ? step.id : `nr ${i + 1}`}`;
      if (!isObject(step)) {
        p.add(`${at}: nie jest obiektem`);
        return;
      }
      if (!isNonEmptyString(step.id)) p.add(`${at}: brak id`);
      if (!isNonEmptyString(step.title)) p.add(`${at}: brak tytułu`);
      if (!isDynText(step.what)) p.add(`${at}: brak pola „Co robimy” (what)`);
      if (!isDynText(step.why)) p.add(`${at}: brak pola „Po co” (why)`);
      if (!isFn(step.apply)) p.add(`${at}: brak funkcji apply`);
      if (step.formulas !== undefined && !isFn(step.formulas)) p.add(`${at}: formulas ma być funkcją`);
      if (step.animate !== undefined) {
        if (!(isFiniteNumber(step.animate.duration) && step.animate.duration > 0)) p.add(`${at}: animate.duration musi być dodatnie`);
        if (!isFn(step.animate.frame)) p.add(`${at}: brak funkcji animate.frame`);
        if (step.animate.lead !== undefined && !isDynText(step.animate.lead)) p.add(`${at}: animate.lead ma być napisem albo funkcją`);
      }
      if (step.controls !== undefined) {
        if (!Array.isArray(step.controls)) {
          p.add(`${at}: controls ma być listą id parametrów`);
        } else {
          for (const id of step.controls) {
            if (!paramIds.has(id)) p.add(`${at}: controls wskazuje nieistniejący parametr „${String(id)}”`);
          }
        }
      }
      if (step.predict !== undefined) {
        if (step.predict.kind !== 'predykcja') p.add(`${at}: predict musi być zadaniem rodzaju „predykcja”`);
        checkTask(p, step.predict, taskIds, `predykcja w kroku ${String(step.id)}`);
        const revealAt = step.predict.revealAt;
        if (revealAt !== undefined) {
          const target = lesson.steps.findIndex((s) => s?.id === revealAt);
          if (target < i) p.add(`${at}: predict.revealAt „${String(revealAt)}” musi wskazywać ten sam albo późniejszy krok`);
        }
      }
    });
  }

  // piaskownica
  checkDemo(p, 'piaskownica', lesson.sandbox);

  // pułapki
  if (!Array.isArray(lesson.traps)) {
    p.add('lekcja: traps ma być listą');
  } else {
    for (const id of duplicates(lesson.traps.map((t) => t?.id ?? ''))) p.add(`pułapka ${id}: powtórzone id pułapki`);
    for (const trap of lesson.traps) checkTrap(p, trap);
  }

  // zadania
  if (!Array.isArray(lesson.tasks)) {
    p.add('lekcja: tasks ma być listą');
  } else {
    lesson.tasks.forEach((task, i) => checkTask(p, task, taskIds, `zadanie nr ${i + 1}`));
  }

  // ściąga
  const sheet = lesson.sheet;
  if (!isObject(sheet)) {
    p.add('ściąga: brak');
  } else {
    if (!Array.isArray(sheet.words) || sheet.words.length === 0) {
      p.add('ściąga: brak wzorów słownych (words)');
    } else {
      sheet.words.forEach((w, i) => {
        if (!isNonEmptyString(w?.name) || !isNonEmptyString(w?.formula)) p.add(`ściąga, wzór nr ${i + 1}: potrzebne name i formula`);
      });
    }
    if (sheet.symbols !== undefined) {
      if (!Array.isArray(sheet.symbols)) p.add('ściąga: symbols ma być listą');
      else {
        sheet.symbols.forEach((s, i) => {
          if (!isNonEmptyString(s?.tex) || !isNonEmptyString(s?.words)) p.add(`ściąga, symbol nr ${i + 1}: potrzebne tex i words`);
        });
      }
    }
    if (!Array.isArray(sheet.english) || sheet.english.length === 0) {
      p.add('ściąga: brak słowniczka angielskiego (english)');
    } else {
      sheet.english.forEach((e, i) => {
        if (!isNonEmptyString(e?.pl) || !isNonEmptyString(e?.en)) p.add(`ściąga, termin nr ${i + 1}: potrzebne pl i en`);
      });
    }
    checkSnippets(p, 'python', sheet.python);
    checkSnippets(p, 'sql', sheet.sql);
    if (sheet.csharp !== undefined) checkSnippets(p, 'csharp', sheet.csharp);
    if (!Array.isArray(sheet.links)) {
      p.add('ściąga: links ma być listą (może być pusta)');
    } else {
      sheet.links.forEach((l, i) => {
        if (!isNonEmptyString(l?.label)) p.add(`ściąga, odnośnik nr ${i + 1}: brak etykiety`);
        if (!isNonEmptyString(l?.lessonId) && !isNonEmptyString(l?.url)) p.add(`ściąga, odnośnik nr ${i + 1}: potrzebne lessonId albo url`);
      });
    }
  }

  return p.result();
}

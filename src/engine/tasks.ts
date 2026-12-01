/**
 * Ocenianie zadań — czyste funkcje: (definicja zadania, odpowiedź) → werdykt z wyjaśnieniami.
 * Nic tu nie rysuje ani nie pamięta; wynik zapisuje powłoka (src/shell/progress.ts).
 */
import { Rng } from '../stats/rng';
import { fmtInt, fmtNum, parseNumber, plural, stripUnit } from './format';
import type {
  CaseStudyTask,
  ChoiceTask,
  Env,
  FindErrorTask,
  Grade,
  ManipulationTask,
  MethodTask,
  NumericTask,
  OrderTask,
  PredictAnswer,
  PredictTask,
  RichText,
  Task,
} from './types';

/**
 * Odpowiedź użytkownika:
 *   wybór — id zaznaczonych opcji; liczbowe — wpisany tekst; kolejność — id w ułożonej kolejności;
 *   znajdź błąd — id wskazanych fragmentów; dobierz metodę — { id scenariusza → id opcji }.
 */
export type TaskAnswer = string | string[] | Record<string, string>;

/** Zadania oceniane przez gradeTask (pozostałe: predykcja → gradePredict, manipulacja → gradeManipulation). */
export type GradableTask = ChoiceTask | NumericTask | OrderTask | FindErrorTask | MethodTask;

export const VERDICT_OK = 'Dobrze';
export const VERDICT_NOT_YET = 'Jeszcze nie';
export const VERDICT_EMPTY = 'Brak odpowiedzi';
export const VERDICT_UNREADABLE = 'Nie umiem odczytać tej liczby';

const PREDICT_VERDICTS = {
  trafione: 'Trafione',
  blisko: 'Blisko',
  daleko: 'Daleko od wyniku',
} as const;

// ───────────────────────────── pomocnicze ─────────────────────────────

/** Odpowiedź jako lista id: bez powtórek, tylko id z listy znanych, w kolejności podania. */
function asIdList(answer: TaskAnswer, known: ReadonlySet<string>): string[] {
  const raw = Array.isArray(answer) ? answer : typeof answer === 'string' && answer !== '' ? [answer] : [];
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id === 'string' && known.has(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x));
}

function empty(hint: RichText): Grade {
  return { correct: false, verdict: VERDICT_EMPTY, details: [hint] };
}

/** Skrót tekstu do cytowania w wyjaśnieniu (długie opcje nie powinny zalewać karty). */
export function quote(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const short = flat.length > 140 ? `${flat.slice(0, 137)}…` : flat;
  // Tekst sam jest cytatem („…”) — nie dokładamy drugiego cudzysłowu (wychodziło „„…””).
  if (flat.startsWith('„') && flat.endsWith('”')) return short === flat ? flat : `${short}”`;
  return `„${short}”`;
}

/**
 * Cytat kończący zdanie: kropka po cudzysłowie tylko wtedy, gdy cytat sam nie kończy się kropką,
 * wykrzyknikiem, pytajnikiem albo wielokropkiem (bez tego wychodziło „…ma problem.”.).
 */
export function quoteEnd(text: string): string {
  const q = quote(text);
  return /[.!?…]”$/.test(q) ? q : `${q}.`;
}

/** Stały skrót napisu (FNV-1a, 32 bity) — do wyboru strumienia generatora dla danego zadania. */
function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// ───────────────────────────── poszczególne rodzaje ─────────────────────────────

function gradeChoice(task: ChoiceTask, answer: TaskAnswer): Grade {
  const known = new Set(task.options.map((o) => o.id));
  const picked = asIdList(answer, known);
  if (picked.length === 0) {
    return empty(task.multiple ? 'Zaznacz przynajmniej jedną odpowiedź.' : 'Zaznacz jedną odpowiedź.');
  }
  const right = task.options.filter((o) => o.correct).map((o) => o.id);
  const correct = sameSet(picked, right);

  const details: RichText[] = [];
  // Opcje zaznaczone (w kolejności z zadania), każda z własnym wyjaśnieniem.
  for (const o of task.options) {
    if (!picked.includes(o.id)) continue;
    details.push(`${quote(o.text)} — ${o.correct ? 'dobrze' : 'to nie ta odpowiedź'}. ${o.why}`);
  }
  if (correct) return { correct, verdict: VERDICT_OK, details };

  // Przy błędzie nie zdradzamy od razu, która opcja jest dobra — to idzie do `solution`
  // (widok pokazuje je dopiero na życzenie, przyciskiem „Pokaż rozwiązanie”).
  const missing = task.options.filter((o) => o.correct && !picked.includes(o.id));
  if (task.multiple && missing.length > 0) {
    details.push(
      `Brakuje jeszcze ${fmtInt(missing.length)} ${plural(missing.length, 'poprawnej odpowiedzi', 'poprawnych odpowiedzi', 'poprawnych odpowiedzi')}.`,
    );
  }
  details.push('Spróbuj jeszcze raz albo sięgnij po podpowiedź.');

  const rightOptions = task.options.filter((o) => o.correct);
  const solution: RichText[] =
    task.multiple && rightOptions.length > 1
      ? [
          `Poprawne odpowiedzi: ${rightOptions.map((o) => quote(o.text)).join(', ')}.`,
          ...rightOptions.map((o) => `${quote(o.text)} — ${o.why}`),
        ]
      : rightOptions.map((o) => `Poprawna odpowiedź: ${quoteEnd(o.text)} ${o.why}`);
  return { correct, verdict: VERDICT_NOT_YET, details, solution };
}

/** Jak pokazać liczbę z jednostką zadania: „30%", „1,8 ms", „1200". */
function withUnit(value: number, unit: string | undefined): string {
  const u = unit?.trim();
  const num = fmtNum(value, 6);
  if (!u) return num;
  return u === '%' ? `${num}%` : `${num} ${u}`;
}

/** Przykład zapisu odpowiedzi dla zadania (zależy od jednostki). */
function inputExample(unit: string | undefined): string {
  return unit?.trim() === '%' ? 'liczbę procentów, na przykład 30 albo 30%' : 'samą liczbę, na przykład 0,3 albo 30% albo 18/60';
}

/** Mały zapas na niedokładność zapisu dwójkowego (0,305 − 0,3 to w komputerze odrobinę więcej niż 0,005). */
function slackOf(tolerance: number): number {
  return tolerance * 1e-9 + 1e-12;
}

/** Znana pomyłka (NumericTask.mistakes), w którą trafia wpisana wartość — pierwsza pasująca albo null. */
export function numericMistake(task: NumericTask, value: number): { value: number; tolerance?: number; message: RichText } | null {
  for (const m of task.mistakes ?? []) {
    const tol = m.tolerance ?? task.tolerance;
    if (Math.abs(value - m.value) <= tol + slackOf(tol)) return m;
  }
  return null;
}

function gradeNumeric(task: NumericTask, answer: TaskAnswer): Grade {
  const text = typeof answer === 'string' ? answer : '';
  const percentUnit = task.unit?.trim() === '%';
  if (text.trim() === '') {
    return empty(
      percentUnit
        ? 'Wpisz liczbę procentów, na przykład 30.'
        : 'Wpisz liczbę. Może być ułamek dziesiętny (0,3), procent (30%) albo dzielenie (18/60).',
    );
  }
  const value = parseNumber(stripUnit(text, task.unit));
  if (value === null) {
    return {
      correct: false,
      verdict: VERDICT_UNREADABLE,
      details: [`Nie umiem odczytać ${quote(text)} jako liczby. Wpisz ${inputExample(task.unit)}.`],
    };
  }

  const slack = slackOf(task.tolerance);
  const within = (v: number): boolean => Math.abs(v - task.answer) <= task.tolerance + slack;
  const correct = within(value);

  if (correct) {
    return { correct, verdict: VERDICT_OK, details: [`Poprawna odpowiedź: **${task.answerText}**.`, ...task.solution] };
  }

  // Przy błędzie: co wpisano i diagnoza częstej pomyłki, ale bez wyniku — wynik i rachunek idą do `solution`.
  const details: RichText[] = [`Wpisana wartość to ${withUnit(value, task.unit)}.`];
  const mistake = numericMistake(task, value);
  if (mistake) {
    // znana pomyłka opisana przez autora zadania (NumericTask.mistakes)
    details.push(mistake.message);
  } else if (within(value / 100)) {
    // Częsta pomyłka: procenty wpisane bez znaku % (30 zamiast 30% albo 0,3).
    details.push(
      percentUnit
        ? 'Wygląda na to, że wynik jest 100 razy za duży — sprawdź, czy nie pomnożono przez 100 dwa razy.'
        : `Wygląda na procenty wpisane bez znaku %. ${fmtNum(value, 6)} to co innego niż ${fmtNum(value, 6)}% — dopisz znak % albo podaj ułamek.`,
    );
  } else if (within(value * 100)) {
    details.push(
      percentUnit
        ? 'Wygląda na to, że wynik jest 100 razy za mały — tu odpowiedź podajemy w procentach (0,3 to 30%).'
        : 'Wygląda na to, że wynik jest 100 razy za mały — sprawdź, czy pytanie jest o procenty, czy o ułamek.',
    );
  }
  details.push('Spróbuj jeszcze raz albo sięgnij po podpowiedź.');
  return {
    correct,
    verdict: VERDICT_NOT_YET,
    details,
    solution: [`Poprawna odpowiedź: **${task.answerText}**.`, ...task.solution],
  };
}

function gradeOrder(task: OrderTask, answer: TaskAnswer): Grade {
  const expected = task.items.map((it) => it.id);
  const given = asIdList(answer, new Set(expected));
  if (given.length === 0) return empty('Ułóż kroki w kolejności, w jakiej trzeba je wykonać.');
  if (given.length !== expected.length) {
    return {
      correct: false,
      verdict: VERDICT_NOT_YET,
      details: [`Ułóż wszystkie kroki — jest ich ${fmtInt(expected.length)}, a w odpowiedzi ${fmtInt(given.length)}.`],
    };
  }

  const firstBad = expected.findIndex((id, i) => given[i] !== id);
  const details: RichText[] = [];
  if (firstBad === -1) {
    details.push('Kolejność się zgadza. Po co jest każdy krok:');
    task.items.forEach((it, i) => details.push(`${i + 1}. ${quote(it.text)} — ${it.why}`));
    return { correct: true, verdict: VERDICT_OK, details };
  }

  // Wskazujemy pierwsze miejsce, w którym kolejność się rozjeżdża. Nie mówimy, co powinno tam stać (to byłoby
  // rozwiązanie) — tylko że stojący tam krok przychodzi później: wszystkie wcześniejsze miejsca są dobre,
  // więc jego właściwe miejsce jest zawsze dalej.
  const is = task.items.find((it) => it.id === given[firstBad]);
  details.push(
    firstBad === 0
      ? 'Kolejność rozjeżdża się już na pierwszym miejscu.'
      : `${plural(firstBad, 'Pierwszy krok jest', `Pierwsze ${firstBad} kroki są`, `Pierwszych ${firstBad} kroków jest`)} na miejscu. Kolejność rozjeżdża się na miejscu ${firstBad + 1}.`,
  );
  details.push(`Na miejscu ${firstBad + 1} stoi ${quote(is?.text ?? '')} — ten krok przychodzi później. Co trzeba zrobić wcześniej?`);
  for (let i = 0; i < firstBad; i++) {
    details.push(`${i + 1}. ${quote(task.items[i].text)} — ${task.items[i].why}`);
  }
  // Pokazujemy tylko pierwsze rozjechane miejsce; całą kolejność widok odsłania na życzenie.
  const solution: RichText[] = [
    'Cała kolejność:',
    ...task.items.map((it, i) => `${i + 1}. ${quote(it.text)} — ${it.why}`),
  ];
  return { correct: false, verdict: VERDICT_NOT_YET, details, solution };
}

function gradeFindError(task: FindErrorTask, answer: TaskAnswer): Grade {
  const known = new Set(task.segments.map((s) => s.id));
  const picked = asIdList(answer, known);
  if (picked.length === 0) return empty('Wskaż fragment, w którym rozumowanie się psuje.');
  const errors = task.segments.filter((s) => s.isError).map((s) => s.id);
  const correct = sameSet(picked, errors);

  const details: RichText[] = [];
  for (const s of task.segments) {
    if (!picked.includes(s.id)) continue;
    details.push(`${quote(s.text)} — ${s.isError ? 'tak, tu jest błąd' : 'ten fragment jest w porządku'}. ${s.why}`);
  }
  const missed = errors.filter((id) => !picked.includes(id)).length;
  if (missed > 0) {
    details.push(
      `${plural(missed, 'Został', 'Zostały', 'Zostało')} jeszcze ${missed} ${plural(missed, 'błędny fragment', 'błędne fragmenty', 'błędnych fragmentów')} bez wskazania.`,
    );
  }
  if (correct) return { correct, verdict: VERDICT_OK, details };
  const solution: RichText[] = task.segments
    .filter((s) => s.isError)
    .map((s) => `Błąd jest tu: ${quoteEnd(s.text)} ${s.why}`);
  return { correct, verdict: VERDICT_NOT_YET, details, solution };
}

function gradeMethod(task: MethodTask, answer: TaskAnswer): Grade {
  const given: Record<string, string> =
    answer !== null && typeof answer === 'object' && !Array.isArray(answer) ? answer : {};
  const optionIds = new Set(task.options.map((o) => o.id));
  const labelOf = (id: string): string => task.options.find((o) => o.id === id)?.label ?? id;
  const chosen = (scenarioId: string): string | undefined => {
    const v = Object.prototype.hasOwnProperty.call(given, scenarioId) ? given[scenarioId] : undefined;
    return typeof v === 'string' && optionIds.has(v) ? v : undefined;
  };

  if (task.scenarios.every((s) => chosen(s.id) === undefined)) {
    return empty('Do każdego scenariusza dobierz jedną pozycję z listy.');
  }

  const details: RichText[] = [];
  let wrong = 0;
  for (const s of task.scenarios) {
    const pick = chosen(s.id);
    if (pick === s.correct) continue;
    wrong += 1;
    // Bez `why`: uzasadnienie mówi, co pasuje, więc zdradzałoby odpowiedź. Pokazujemy je przy trafieniu
    // i w rozwiązaniu (na życzenie).
    details.push(pick === undefined ? `${quote(s.text)} — brak wyboru.` : `${quote(s.text)} — „${labelOf(pick)}” tu nie pasuje.`);
  }
  if (wrong === 0) {
    for (const s of task.scenarios) details.push(`${quote(s.text)} — „${labelOf(s.correct)}”. ${s.why}`);
    return { correct: true, verdict: VERDICT_OK, details };
  }
  const hit = task.scenarios.length - wrong;
  details.unshift(`Trafione scenariusze: ${hit} z ${task.scenarios.length}.`);
  details.push('Spróbuj jeszcze raz albo sięgnij po podpowiedź.');
  const solution: RichText[] = task.scenarios.map((s) => `${quote(s.text)} — „${labelOf(s.correct)}”. ${s.why}`);
  return { correct: false, verdict: VERDICT_NOT_YET, details, solution };
}

// ───────────────────────────── API ─────────────────────────────

/**
 * Ocena odpowiedzi w zadaniu z gotowym kluczem (wybór, liczbowe, kolejność, znajdź błąd, dobierz metodę).
 * `details` to gotowe akapity (RichText) do pokazania pod werdyktem.
 */
export function gradeTask(task: GradableTask, answer: TaskAnswer): Grade {
  switch (task.kind) {
    case 'wybor':
      return gradeChoice(task, answer);
    case 'liczbowe':
      return gradeNumeric(task, answer);
    case 'kolejnosc':
      return gradeOrder(task, answer);
    case 'znajdz-blad':
      return gradeFindError(task, answer);
    case 'dobierz-metode':
      return gradeMethod(task, answer);
  }
}

/**
 * Predykcja: zestawia przewidywanie z prawdą policzoną ze stanu (po kroku albo ze sceny zadania).
 * `truthText` — prawdziwy wynik już sformatowany; `details` — komentarz, skąd rozbieżność.
 */
export function gradePredict(
  task: PredictTask,
  answer: PredictAnswer,
  state: unknown,
  env: Env,
): Grade & { truthText: string; verdictKind: 'trafione' | 'blisko' | 'daleko' } {
  const { truthText, verdict, comment } = task.reveal(answer, state, env);
  return {
    correct: verdict === 'trafione',
    verdict: PREDICT_VERDICTS[verdict],
    details: [comment],
    truthText,
    verdictKind: verdict,
  };
}

/** Manipulacja: warunek sprawdzany na żywo na stanie sceny zadania. */
export function gradeManipulation(
  task: ManipulationTask,
  state: unknown,
  env: Env,
): { ok: boolean; status: RichText } {
  const { ok, status } = task.check(state, env);
  return { ok: ok === true, status };
}

/**
 * Kolejność, w jakiej pokazać kroki do ułożenia: potasowana naszym generatorem (to samo ziarno →
 * to samo ułożenie) i nigdy nie równa kolejności poprawnej, o ile kroki są co najmniej dwa.
 */
export function displayOrder(task: OrderTask, seed: number): string[] {
  const correct = task.items.map((it) => it.id);
  if (correct.length < 2) return correct;
  const cleanSeed = Number.isFinite(seed) ? Math.floor(Math.abs(seed)) : 0;
  const rng = new Rng(cleanSeed, hashString(task.id));
  for (let attempt = 0; attempt < 50; attempt++) {
    const order = rng.shuffle([...correct]);
    if (order.some((id, i) => id !== correct[i])) return order;
  }
  // Praktycznie nieosiągalne; na wszelki wypadek przesunięcie o jedno miejsce.
  return [...correct.slice(1), correct[0]];
}

/** Lista zadań „na płasko": studium przypadku zastąpione swoimi etapami (w kolejności). */
export function flattenTasks(tasks: Task[]): Array<Exclude<Task, CaseStudyTask>> {
  const out: Array<Exclude<Task, CaseStudyTask>> = [];
  for (const task of tasks) {
    if (task.kind === 'studium') out.push(...flattenTasks(task.stages));
    else out.push(task);
  }
  return out;
}

/** Czy zadanie ocenia gradeTask (ma gotowy klucz odpowiedzi). */
export function isGradable(task: Task): task is GradableTask {
  return (
    task.kind === 'wybor' ||
    task.kind === 'liczbowe' ||
    task.kind === 'kolejnosc' ||
    task.kind === 'znajdz-blad' ||
    task.kind === 'dobierz-metode'
  );
}

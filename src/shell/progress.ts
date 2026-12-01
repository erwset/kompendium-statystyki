/**
 * Zapis postępu: najdalszy krok w każdej lekcji, wyniki zadań i kolejka powtórek.
 *
 * Dane leżą w jednym wpisie localStorage (domyślnie 'kompendium.postep.v1') jako JSON:
 *   { "version": 1, "lessons": { "2.1": { "maxStep": 4, "stepCount": 6, "tasks": { … } } },
 *     "reviews": [ { "lessonId": "2.1", "taskId": "z1", "title": "…", "excerpt": "…", "at": 1700000000000 } ] }
 * Pole "reviews" jest opcjonalne (stary zapis bez niego = pusta kolejka) i zapisywane tylko, gdy niepuste.
 * Usunięta pozycja zostaje przez pewien czas jako nagrobek (`done: true`), żeby druga karta przeglądarki
 * nie przywróciła jej przy scalaniu; przy scalaniu wygrywa nowszy wpis (większe `at`).
 *
 * Uszkodzony albo obcy wpis nie może wywrócić aplikacji — wtedy zaczynamy od pustego postępu.
 * Gdy magazyn odmawia zapisu (tryb prywatny, brak miejsca), postęp żyje dalej w pamięci.
 */
import type { LessonProgress, ProgressStore, TaskRecord } from '../engine/types';

export const PROGRESS_KEY = 'kompendium.postep.v1';
const VERSION = 1;
/** Najdłuższy zapamiętany tytuł i skrót treści zadania (znaki). */
export const REVIEW_TITLE_MAX = 120;
export const REVIEW_EXCERPT_MAX = 160;
/** Jak długo trzymamy nagrobek usuniętej pozycji (ms) — 30 dni. */
export const REVIEW_TOMBSTONE_MS = 30 * 24 * 60 * 60 * 1000;
/** Najwięcej pozycji w zapisie (z nagrobkami) — kolejka nie rośnie bez końca. */
export const REVIEW_MAX = 500;

/** Pozycja kolejki powtórek w zapisie. `done` — nagrobek po usunięciu. */
export interface ReviewEntry {
  lessonId: string;
  taskId: string;
  title: string;
  excerpt: string;
  at: number;
  done?: boolean;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const toCount = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.floor(x) : 0);

/** Przycina tekst do `max` znaków (po pełnym słowie, gdy się da) i dokleja wielokropek. */
export function clipText(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd() + '…';
}

const reviewKey = (lessonId: string, taskId: string): string => `${lessonId}\u0000${taskId}`;

/** Odczyt kolejki powtórek z tekstu JSON; wszystko, co nie pasuje do kształtu, jest pomijane. */
function parseReviews(text: string | null): Map<string, ReviewEntry> {
  const out = new Map<string, ReviewEntry>();
  if (!text) return out;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return out;
  }
  if (!isObject(data) || !Array.isArray(data.reviews)) return out;
  for (const raw of data.reviews) {
    if (!isObject(raw)) continue;
    const { lessonId, taskId } = raw;
    if (typeof lessonId !== 'string' || typeof taskId !== 'string' || !lessonId || !taskId) continue;
    if (lessonId.length > 40 || taskId.length > 120) continue;
    const entry: ReviewEntry = {
      lessonId,
      taskId,
      title: clipText(typeof raw.title === 'string' ? raw.title : '', REVIEW_TITLE_MAX),
      excerpt: clipText(typeof raw.excerpt === 'string' ? raw.excerpt : '', REVIEW_EXCERPT_MAX),
      at: toCount(raw.at),
    };
    if (raw.done === true) entry.done = true;
    const k = reviewKey(lessonId, taskId);
    const prev = out.get(k);
    if (!prev || entry.at >= prev.at) out.set(k, entry);
  }
  return out;
}

/**
 * Scala dwie kolejki powtórek (a — dysk, b — pamięć tej karty): dla każdego zadania wygrywa nowszy wpis
 * (przy remisie — b). Nagrobek nowszy niż dodanie usuwa zadanie, nowsze dodanie je wskrzesza. Wynik to nowa mapa.
 */
export function mergeReviews(a: Map<string, ReviewEntry>, b: Map<string, ReviewEntry>): Map<string, ReviewEntry> {
  const out = new Map<string, ReviewEntry>();
  for (const [k, e] of a) out.set(k, { ...e });
  for (const [k, e] of b) {
    const prev = out.get(k);
    if (!prev || e.at >= prev.at) out.set(k, { ...e });
  }
  return out;
}

/**
 * Porządki przed zapisem: bez starych nagrobków i najwyżej REVIEW_MAX wpisów. Najpierw zostają aktywne pozycje
 * (najnowsze, do REVIEW_MAX), dopiero resztę limitu dostają najnowsze nagrobki — inaczej świeże nagrobki
 * (np. po „Wyczyść wszystko”) wypchnęłyby starsze zadanie, którego nikt nie usunął.
 */
function pruneReviews(reviews: Map<string, ReviewEntry>, nowMs: number): Map<string, ReviewEntry> {
  const newestFirst = (x: [string, ReviewEntry], y: [string, ReviewEntry]): number => y[1].at - x[1].at;
  const active = [...reviews].filter(([, e]) => !e.done).sort(newestFirst).slice(0, REVIEW_MAX);
  const tombs = [...reviews]
    .filter(([, e]) => e.done && nowMs - e.at <= REVIEW_TOMBSTONE_MS)
    .sort(newestFirst)
    .slice(0, REVIEW_MAX - active.length);
  return new Map([...active, ...tombs].sort(newestFirst));
}

function emptyProgress(): LessonProgress {
  return { maxStep: 0, stepCount: 0, tasks: {} };
}

function cloneProgress(lp: LessonProgress): LessonProgress {
  const tasks: Record<string, TaskRecord> = {};
  for (const [id, rec] of Object.entries(lp.tasks)) tasks[id] = { ...rec };
  return { maxStep: lp.maxStep, stepCount: lp.stepCount, tasks };
}

/** Odczyt jednego wpisu zadania z niepewnych danych; null, gdy nie da się go uratować. */
function readTaskRecord(raw: unknown): TaskRecord | null {
  if (!isObject(raw)) return null;
  return {
    correct: raw.correct === true,
    attempts: toCount(raw.attempts),
    hintsUsed: toCount(raw.hintsUsed),
    at: toCount(raw.at),
  };
}

/** Odczyt całego zapisu z tekstu JSON. Wszystko, co nie pasuje do oczekiwanego kształtu, jest pomijane. */
function parseStored(text: string | null): Map<string, LessonProgress> {
  const lessons = new Map<string, LessonProgress>();
  if (!text) return lessons;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return lessons; // uszkodzony JSON — zaczynamy od zera
  }
  if (!isObject(data) || !isObject(data.lessons)) return lessons;
  for (const [lessonId, raw] of Object.entries(data.lessons)) {
    if (!isObject(raw)) continue;
    const stepCount = toCount(raw.stepCount);
    const lp: LessonProgress = { maxStep: Math.min(toCount(raw.maxStep), stepCount), stepCount, tasks: {} };
    if (isObject(raw.tasks)) {
      for (const [taskId, rec] of Object.entries(raw.tasks)) {
        const record = readTaskRecord(rec);
        if (record) lp.tasks[taskId] = record;
      }
    }
    lessons.set(lessonId, lp);
  }
  return lessons;
}

/**
 * Scala dwa zapisy postępu (a — dysk, b — pamięć tej karty): najdalszy krok — większy, zadanie zaliczone,
 * jeśli zaliczone w którymkolwiek, próby i podpowiedzi — większe, czas — nowszy. Wynik to nowa mapa.
 */
export function mergeProgress(a: Map<string, LessonProgress>, b: Map<string, LessonProgress>): Map<string, LessonProgress> {
  const out = new Map<string, LessonProgress>();
  for (const [id, lp] of a) out.set(id, cloneProgress(lp));
  for (const [id, lp] of b) {
    const prev = out.get(id);
    if (!prev) {
      out.set(id, cloneProgress(lp));
      continue;
    }
    const stepCount = lp.stepCount || prev.stepCount; // liczba kroków lekcji: ze świeższego zapisu (b)
    const merged: LessonProgress = { maxStep: Math.min(Math.max(prev.maxStep, lp.maxStep), stepCount), stepCount, tasks: { ...prev.tasks } };
    for (const [taskId, rec] of Object.entries(lp.tasks)) {
      const old = merged.tasks[taskId];
      merged.tasks[taskId] = old
        ? {
            correct: old.correct || rec.correct,
            attempts: Math.max(old.attempts, rec.attempts),
            hintsUsed: Math.max(old.hintsUsed, rec.hintsUsed),
            at: Math.max(old.at, rec.at),
          }
        : { ...rec };
    }
    out.set(id, merged);
  }
  return out;
}

/**
 * Tworzy magazyn postępu.
 * @param storage zwykle window.localStorage; bez niego postęp jest trzymany tylko w pamięci (testy, tryb prywatny)
 * @param key     nazwa wpisu w magazynie
 * @param now     zegar (ms) — podmieniany w testach
 */
export function createProgressStore(
  storage?: StorageLike,
  key: string = PROGRESS_KEY,
  now: () => number = Date.now,
): ProgressStore {
  const listeners = new Set<() => void>();
  let lessons = new Map<string, LessonProgress>();
  let reviews = new Map<string, ReviewEntry>();

  try {
    const text = storage?.getItem(key) ?? null;
    lessons = parseStored(text);
    reviews = parseReviews(text);
  } catch {
    // magazyn niedostępny (np. zablokowany w przeglądarce) — działamy w pamięci
  }

  function readDisk(): Map<string, LessonProgress> {
    try {
      return parseStored(storage?.getItem(key) ?? null);
    } catch {
      return new Map();
    }
  }

  function readDiskReviews(): Map<string, ReviewEntry> {
    try {
      return parseReviews(storage?.getItem(key) ?? null);
    } catch {
      return new Map();
    }
  }

  // Druga karta przeglądarki z aplikacją zapisała postęp: bierzemy jej zapis (już scalony z naszym, patrz save).
  if (storage && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', (ev: StorageEvent) => {
      if (ev.key !== key && ev.key !== null) return; // null = ktoś wyczyścił cały magazyn
      lessons = parseStored(ev.key === null ? null : ev.newValue);
      reviews = parseReviews(ev.key === null ? null : ev.newValue);
      for (const listener of [...listeners]) listener();
    });
  }

  /**
   * Zapis. `merge` — najpierw scal z tym, co jest na dysku (mogła tam pisać inna karta):
   * najdalszy krok jako większy z dwóch, zadanie zaliczone, jeśli zaliczone w którejkolwiek karcie,
   * próby i podpowiedzi jako większe, czas jako nowszy. Kasowanie (reset) zapisuje bez scalania.
   */
  function save(merge = true): void {
    if (!storage) return;
    try {
      if (merge) {
        lessons = mergeProgress(readDisk(), lessons);
        reviews = mergeReviews(readDiskReviews(), reviews);
      }
      reviews = pruneReviews(reviews, now());
      if (lessons.size === 0 && reviews.size === 0) {
        storage.removeItem(key);
      } else {
        const out: Record<string, LessonProgress> = {};
        for (const [id, lp] of lessons) out[id] = lp;
        const data: { version: number; lessons: Record<string, LessonProgress>; reviews?: ReviewEntry[] } = { version: VERSION, lessons: out };
        if (reviews.size > 0) data.reviews = [...reviews.values()];
        storage.setItem(key, JSON.stringify(data));
      }
    } catch {
      // brak miejsca albo zapis zablokowany — postęp zostaje w pamięci do końca wizyty
    }
  }

  function changed(merge = true): void {
    save(merge);
    for (const listener of [...listeners]) listener();
  }

  function entry(lessonId: string): LessonProgress {
    let lp = lessons.get(lessonId);
    if (!lp) {
      lp = emptyProgress();
      lessons.set(lessonId, lp);
    }
    return lp;
  }

  return {
    /** Postęp lekcji (kopia — zmiana zwróconego obiektu niczego nie zapisuje). Nieznana lekcja → pusty postęp. */
    get(lessonId) {
      const lp = lessons.get(lessonId);
      return lp ? cloneProgress(lp) : emptyProgress();
    },

    /** Zapamiętuje dojście do kroku `stepIndex` (0 = samo pytanie). Najdalszy krok nigdy się nie cofa. */
    markStep(lessonId, stepIndex, stepCount) {
      const count = toCount(stepCount);
      const step = Math.min(toCount(stepIndex), count);
      const before = lessons.get(lessonId);
      const maxStep = Math.min(Math.max(before?.maxStep ?? 0, step), count);
      if (before && before.maxStep === maxStep && before.stepCount === count) return; // nic nowego
      const lp = entry(lessonId);
      lp.maxStep = maxStep;
      lp.stepCount = count;
      changed();
    },

    /**
     * Zapisuje próbę rozwiązania zadania. Zadanie raz rozwiązane zostaje rozwiązane (późniejsza błędna
     * próba nie odbiera zaliczenia); liczba prób rośnie; z podpowiedzi liczy się największe użycie.
     */
    recordTask(lessonId, taskId, result) {
      const lp = entry(lessonId);
      const before = lp.tasks[taskId];
      lp.tasks[taskId] = {
        correct: (before?.correct ?? false) || result.correct === true,
        attempts: (before?.attempts ?? 0) + (result.countAttempt === false ? 0 : 1),
        hintsUsed: Math.max(before?.hintsUsed ?? 0, toCount(result.hintsUsed)),
        at: now(),
      };
      changed();
    },

    /** Kasuje postęp jednej lekcji (z jej pozycjami w kolejce powtórek) albo — bez argumentu — wszystko. */
    reset(lessonId) {
      if (lessonId === undefined) {
        if (lessons.size === 0 && reviews.size === 0) return;
        lessons.clear();
        reviews.clear();
      } else {
        lessons = mergeProgress(readDisk(), lessons); // pozostałe lekcje z innych kart zostają
        reviews = mergeReviews(readDiskReviews(), reviews);
        const hadLesson = lessons.delete(lessonId);
        let hadReviews = false;
        for (const [k, e] of reviews) {
          if (e.lessonId !== lessonId) continue;
          reviews.delete(k);
          hadReviews = hadReviews || !e.done;
        }
        if (!hadLesson && !hadReviews) return;
      }
      changed(false); // bez scalania po kasowaniu — inaczej skasowany postęp wróciłby z zapisu
    },

    /** Kolejka powtórek: błędna odpowiedź dodaje (albo odświeża) zadanie, poprawna zostawia nagrobek. */
    noteAnswer(lessonId, taskId, result) {
      if (!lessonId || !taskId) return;
      const k = reviewKey(lessonId, taskId);
      const before = reviews.get(k);
      if (result.correct === true) {
        if (!before || before.done) return; // nie było w kolejce — nic do zrobienia
        reviews.set(k, { ...before, at: Math.max(now(), before.at), done: true });
      } else {
        reviews.set(k, {
          lessonId,
          taskId,
          title: clipText(result.title ?? '', REVIEW_TITLE_MAX),
          excerpt: clipText(result.excerpt ?? '', REVIEW_EXCERPT_MAX),
          at: Math.max(now(), before?.at ?? 0),
        });
      }
      changed();
    },

    /** Pozycje kolejki (bez nagrobków), najnowsze najpierw; kopie. */
    reviews() {
      return [...reviews.values()]
        .filter((e) => !e.done)
        .sort((x, y) => y.at - x.at)
        .map((e) => ({ lessonId: e.lessonId, taskId: e.taskId, title: e.title, excerpt: e.excerpt, at: e.at }));
    },

    /** Usuwa jedno zadanie z kolejki (nagrobek, żeby inna karta go nie przywróciła). */
    removeReview(lessonId, taskId) {
      const k = reviewKey(lessonId, taskId);
      const before = reviews.get(k);
      if (!before || before.done) return;
      reviews.set(k, { ...before, at: Math.max(now(), before.at), done: true });
      changed();
    },

    /** Opróżnia kolejkę — także o pozycje dopisane w innych kartach; postęp lekcji zostaje. */
    clearReviews() {
      reviews = mergeReviews(readDiskReviews(), reviews);
      const t = now();
      let any = false;
      for (const [k, e] of reviews) {
        if (e.done) continue;
        reviews.set(k, { ...e, at: Math.max(t, e.at), done: true });
        any = true;
      }
      if (any) changed();
    },

    /** Powiadamia o każdej zmianie postępu; zwraca funkcję wypisującą. */
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

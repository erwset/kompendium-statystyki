/**
 * Narzędzie „Powtórki” — czyste obliczenia (bez DOM), testowane w tests/narzedzia/powtorki.test.ts.
 *
 * Spis funkcji:
 *   tasksHash(lessonId)                 — adres zakładki Zadania lekcji: '#/lekcja/<id>/zadania'
 *   compareLessonIds(a, b)              — porządek numerów lekcji jak w spisie („2.10” po „2.9”, „8.A1” po „8.9”)
 *   groupReviews(items, opts)           — pozycje kolejki pogrupowane według lekcji, w kolejności kursu
 *   timeAgo(at, now)                    — „przed chwilą”, „5 minut temu”, „wczoraj”, „3 dni temu”, data
 *   queueSummary(groups)                — „W kolejce: 3 zadania z 2 lekcji.”
 */
import { fmtCount, plural } from '../../engine/format';

/** Pozycja kolejki powtórek (jak ProgressStore.reviews()). */
export interface ReviewItem {
  lessonId: string;
  taskId: string;
  title: string;
  excerpt: string;
  at: number;
}

export interface ReviewGroup {
  lessonId: string;
  /** Tytuł lekcji ze spisu; gdy lekcji nie ma w spisie — sam numer. */
  title: string;
  /** Pozycje lekcji, najnowsze najpierw. */
  items: ReviewItem[];
  /** Czas najnowszej pozycji (ms). */
  newest: number;
}

export function tasksHash(lessonId: string): string {
  return `#/lekcja/${lessonId}/zadania`;
}

/** Numery lekcji porównywane „po ludzku”: część liczbowo, potem reszta z cyframi jako liczbami. */
export function compareLessonIds(a: string, b: string): number {
  return a.localeCompare(b, 'pl', { numeric: true });
}

/**
 * Grupuje pozycje według lekcji. Kolejność grup: jak w spisie kursu (`order` — numery lekcji po kolei);
 * lekcje spoza spisu na końcu, według numeru. W grupie — najnowsze najpierw.
 */
export function groupReviews(
  items: readonly ReviewItem[],
  opts: { order?: readonly string[]; lessonTitle?: (id: string) => string | undefined } = {},
): ReviewGroup[] {
  const byLesson = new Map<string, ReviewItem[]>();
  for (const it of items) {
    const list = byLesson.get(it.lessonId);
    if (list) list.push({ ...it });
    else byLesson.set(it.lessonId, [{ ...it }]);
  }
  const rank = new Map<string, number>();
  (opts.order ?? []).forEach((id, i) => {
    if (!rank.has(id)) rank.set(id, i);
  });
  const groups: ReviewGroup[] = [...byLesson].map(([lessonId, list]) => {
    list.sort((x, y) => y.at - x.at || compareLessonIds(x.taskId, y.taskId));
    return { lessonId, title: opts.lessonTitle?.(lessonId) ?? lessonId, items: list, newest: list[0].at };
  });
  groups.sort((x, y) => {
    const rx = rank.get(x.lessonId);
    const ry = rank.get(y.lessonId);
    if (rx !== undefined && ry !== undefined) return rx - ry;
    if (rx !== undefined) return -1;
    if (ry !== undefined) return 1;
    return compareLessonIds(x.lessonId, y.lessonId);
  });
  return groups;
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Data dzień.miesiąc.rok (czas lokalny), np. „03.11.2026”. */
function fmtDate(at: number): string {
  const d = new Date(at);
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/**
 * Kiedy padła błędna odpowiedź, słowami. Progi: poniżej minuty — „przed chwilą”; poniżej godziny — minuty;
 * poniżej doby — godziny; 1 doba — „wczoraj”; do 6 dób — dni; dalej — data. Czas z przyszłości (zegar
 * przestawiony) i brak czasu (0) też dają rozsądny napis.
 */
export function timeAgo(at: number, now: number): string {
  if (!(at > 0)) return 'kiedyś';
  const diff = now - at;
  if (diff < MINUTE) return 'przed chwilą';
  if (diff < HOUR) {
    const m = Math.floor(diff / MINUTE);
    return m === 1 ? 'minutę temu' : `${m} ${plural(m, 'minutę', 'minuty', 'minut')} temu`;
  }
  if (diff < DAY) {
    const g = Math.floor(diff / HOUR);
    return g === 1 ? 'godzinę temu' : `${g} ${plural(g, 'godzinę', 'godziny', 'godzin')} temu`;
  }
  const d = Math.floor(diff / DAY);
  if (d === 1) return 'wczoraj';
  if (d < 7) return `${d} dni temu`;
  return fmtDate(at);
}

/** Jedno zdanie o stanie kolejki. */
export function queueSummary(groups: readonly ReviewGroup[]): string {
  const tasks = groups.reduce((s, g) => s + g.items.length, 0);
  if (tasks === 0) return 'Kolejka jest pusta.';
  const lessons = groups.length;
  return `W kolejce: ${fmtCount(tasks, 'zadanie', 'zadania', 'zadań')} z ${fmtCount(lessons, 'lekcji', 'lekcji', 'lekcji')}.`;
}

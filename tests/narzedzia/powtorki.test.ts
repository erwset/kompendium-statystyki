import { describe, expect, it } from 'vitest';
import { entries, getEntry } from '../../src/lessons/registry';
import { createProgressStore } from '../../src/shell/progress';
import { TOOLS } from '../../src/tools/registry';
import { compareLessonIds, groupReviews, queueSummary, tasksHash, timeAgo, type ReviewItem } from '../../src/tools/powtorki/model';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 10, 30, 12, 0, 0);

const item = (lessonId: string, taskId: string, at: number, title = `T ${taskId}`): ReviewItem => ({
  lessonId,
  taskId,
  title,
  excerpt: '',
  at,
});

describe('powtórki — spis narzędzi', () => {
  it('narzędzie jest w TOOLS z tym samym tytułem i opisem', () => {
    const meta = TOOLS.find((t) => t.id === 'powtorki');
    expect(meta).toBeDefined();
    expect(meta!.title).toBe('Powtórki');
    expect(meta!.summary).toBe('Zadania, w których padła błędna odpowiedź.');
  });

  it('tool.ts eksportuje obiekt Tool zgodny ze spisem', async () => {
    const { default: tool } = await import('../../src/tools/powtorki/tool');
    const meta = TOOLS.find((t) => t.id === 'powtorki')!;
    expect(tool.id).toBe('powtorki');
    expect(tool.title).toBe(meta.title);
    expect(tool.summary).toBe(meta.summary);
    expect(typeof tool.mount).toBe('function');
  });
});

describe('tasksHash i compareLessonIds', () => {
  it('adres zakładki Zadania', () => {
    expect(tasksHash('2.1')).toBe('#/lekcja/2.1/zadania');
    expect(tasksHash('8.B3')).toBe('#/lekcja/8.B3/zadania');
  });

  it('numery lekcji po ludzku', () => {
    const ids = ['2.10', '10.1', '2.9', '8.A1', '2.1'];
    expect([...ids].sort(compareLessonIds)).toEqual(['2.1', '2.9', '2.10', '8.A1', '10.1']);
  });
});

describe('groupReviews', () => {
  it('grupuje według lekcji w kolejności spisu, w grupie najnowsze najpierw', () => {
    const order = entries.map((e) => e.id);
    const a = order[5];
    const b = order[1];
    const groups = groupReviews([item(a, 'z1', 100), item(b, 'z2', 50), item(a, 'z3', 300)], {
      order,
      lessonTitle: (id) => getEntry(id)?.title,
    });
    expect(groups.map((g) => g.lessonId)).toEqual([b, a]);
    expect(groups[1].items.map((i) => i.taskId)).toEqual(['z3', 'z1']);
    expect(groups[1].newest).toBe(300);
    expect(groups[1].title).toBe(getEntry(a)!.title);
  });

  it('lekcje spoza spisu na końcu, tytuł = numer', () => {
    const groups = groupReviews([item('99.9', 'z', 1), item('0.2', 'z', 1), item('99.10', 'y', 1)], { order: ['0.1', '0.2'] });
    expect(groups.map((g) => g.lessonId)).toEqual(['0.2', '99.9', '99.10']);
    expect(groups[1].title).toBe('99.9');
  });

  it('nie zmienia wejścia; pusta lista → brak grup', () => {
    const input = [item('2.1', 'z1', 1), item('2.1', 'z2', 2)];
    groupReviews(input)[0].items[0].title = 'zmienione';
    expect(input.map((i) => i.taskId)).toEqual(['z1', 'z2']);
    expect(input[1].title).toBe('T z2');
    expect(groupReviews([])).toEqual([]);
  });
});

describe('timeAgo', () => {
  it('progi słowne', () => {
    expect(timeAgo(NOW - 10 * 1000, NOW)).toBe('przed chwilą');
    expect(timeAgo(NOW + 5 * MIN, NOW)).toBe('przed chwilą'); // zegar przestawiony
    expect(timeAgo(NOW - MIN, NOW)).toBe('minutę temu');
    expect(timeAgo(NOW - 3 * MIN, NOW)).toBe('3 minuty temu');
    expect(timeAgo(NOW - 5 * MIN, NOW)).toBe('5 minut temu');
    expect(timeAgo(NOW - 22 * MIN, NOW)).toBe('22 minuty temu');
    expect(timeAgo(NOW - 59 * MIN, NOW)).toBe('59 minut temu');
    expect(timeAgo(NOW - HOUR, NOW)).toBe('godzinę temu');
    expect(timeAgo(NOW - 2 * HOUR, NOW)).toBe('2 godziny temu');
    expect(timeAgo(NOW - 12 * HOUR, NOW)).toBe('12 godzin temu');
    expect(timeAgo(NOW - DAY, NOW)).toBe('wczoraj');
    expect(timeAgo(NOW - 3 * DAY, NOW)).toBe('3 dni temu');
    expect(timeAgo(0, NOW)).toBe('kiedyś');
  });

  it('starsze niż tydzień — data dzień.miesiąc.rok', () => {
    const at = NOW - 10 * DAY;
    const d = new Date(at);
    const exp = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
    expect(timeAgo(at, NOW)).toBe(exp);
  });
});

describe('queueSummary', () => {
  it('odmiana i liczby', () => {
    expect(queueSummary([])).toBe('Kolejka jest pusta.');
    expect(queueSummary(groupReviews([item('2.1', 'z1', 1)]))).toBe('W kolejce: 1 zadanie z 1 lekcji.');
    expect(queueSummary(groupReviews([item('2.1', 'z1', 1), item('2.1', 'z2', 1), item('7.1', 'z', 1)]))).toBe(
      'W kolejce: 3 zadania z 2 lekcji.',
    );
    const many = Array.from({ length: 12 }, (_, i) => item('2.1', `z${i}`, i));
    expect(queueSummary(groupReviews(many))).toBe('W kolejce: 12 zadań z 1 lekcji.');
  });
});

describe('powtórki z prawdziwym magazynem postępu', () => {
  it('błędna dodaje, poprawna usuwa, grupy odzwierciedlają kolejkę', () => {
    let t = NOW;
    const store = createProgressStore(undefined, undefined, () => t);
    store.noteAnswer!('2.1', 'z1', { correct: false, title: 'Alarm', excerpt: 'Ile procent?' });
    t += MIN;
    store.noteAnswer!('2.1', 'z1', { correct: false, title: 'Alarm', excerpt: 'Ile procent?' });
    store.noteAnswer!('3.1', 'z2', { correct: false, title: 'Opóźnienie' });
    let groups = groupReviews(store.reviews!(), { order: entries.map((e) => e.id) });
    expect(queueSummary(groups)).toBe('W kolejce: 2 zadania z 2 lekcji.');
    store.noteAnswer!('2.1', 'z1', { correct: true, title: 'Alarm' });
    groups = groupReviews(store.reviews!());
    expect(groups.map((g) => g.lessonId)).toEqual(['3.1']);
  });
});

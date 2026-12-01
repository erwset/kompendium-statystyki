import { describe, expect, it } from 'vitest';
import {
  PROGRESS_KEY,
  REVIEW_EXCERPT_MAX,
  REVIEW_MAX,
  REVIEW_TITLE_MAX,
  REVIEW_TOMBSTONE_MS,
  clipText,
  createProgressStore,
  mergeReviews,
} from '../../src/shell/progress';

/** Atrapa localStorage: zwykła mapa z licznikiem zapisów. */
function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  const calls = { get: 0, set: 0, remove: 0 };
  return {
    data,
    calls,
    getItem(key: string): string | null {
      calls.get += 1;
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      calls.set += 1;
      data.set(key, value);
    },
    removeItem(key: string): void {
      calls.remove += 1;
      data.delete(key);
    },
  };
}

const EMPTY = { maxStep: 0, stepCount: 0, tasks: {} };

describe('createProgressStore — podstawy', () => {
  it('używa klucza kompendium.postep.v1', () => {
    expect(PROGRESS_KEY).toBe('kompendium.postep.v1');
    const storage = fakeStorage();
    createProgressStore(storage).markStep('2.1', 1, 6);
    expect([...storage.data.keys()]).toEqual(['kompendium.postep.v1']);
  });

  it('nieznana lekcja ma pusty postęp', () => {
    const store = createProgressStore();
    expect(store.get('2.1')).toEqual(EMPTY);
  });

  it('get zwraca kopię — jej zmiana niczego nie zapisuje', () => {
    const store = createProgressStore();
    store.recordTask('2.1', 'z1', { correct: true, hintsUsed: 0 });
    const copy = store.get('2.1');
    copy.maxStep = 99;
    copy.tasks.z1.correct = false;
    delete copy.tasks.z1;
    expect(store.get('2.1').maxStep).toBe(0);
    expect(store.get('2.1').tasks.z1.correct).toBe(true);
  });

  it('samo czytanie nie tworzy wpisów', () => {
    const storage = fakeStorage();
    const store = createProgressStore(storage);
    store.get('2.1');
    store.get('7.1');
    expect(storage.calls.set).toBe(0);
    expect(storage.data.size).toBe(0);
  });
});

describe('markStep', () => {
  it('zapamiętuje najdalszy krok i liczbę kroków', () => {
    const store = createProgressStore();
    store.markStep('2.1', 2, 6);
    expect(store.get('2.1')).toEqual({ maxStep: 2, stepCount: 6, tasks: {} });
    store.markStep('2.1', 5, 6);
    expect(store.get('2.1').maxStep).toBe(5);
  });

  it('cofnięcie się w lekcji nie zmniejsza najdalszego kroku', () => {
    const store = createProgressStore();
    store.markStep('2.1', 4, 6);
    store.markStep('2.1', 1, 6);
    store.markStep('2.1', 0, 6);
    expect(store.get('2.1').maxStep).toBe(4);
  });

  it('nie wychodzi poza liczbę kroków i znosi dziwne wartości', () => {
    const store = createProgressStore();
    store.markStep('2.1', 99, 6);
    expect(store.get('2.1').maxStep).toBe(6);
    store.markStep('2.4', -3, 9);
    expect(store.get('2.4')).toEqual({ maxStep: 0, stepCount: 9, tasks: {} });
    store.markStep('2.7', NaN, NaN);
    expect(store.get('2.7')).toEqual(EMPTY);
    store.markStep('7.1', 2.9, 10);
    expect(store.get('7.1').maxStep).toBe(2);
  });

  it('gdy lekcja się skróciła, najdalszy krok jest przycinany', () => {
    const store = createProgressStore();
    store.markStep('2.1', 6, 6);
    store.markStep('2.1', 1, 4);
    expect(store.get('2.1')).toEqual({ maxStep: 4, stepCount: 4, tasks: {} });
  });

  it('lekcje nie wpływają na siebie', () => {
    const store = createProgressStore();
    store.markStep('2.1', 3, 6);
    store.markStep('7.1', 1, 10);
    expect(store.get('2.1').maxStep).toBe(3);
    expect(store.get('7.1').maxStep).toBe(1);
  });
});

describe('recordTask', () => {
  it('zapisuje wynik, liczbę prób, podpowiedzi i czas', () => {
    let clock = 1000;
    const store = createProgressStore(undefined, PROGRESS_KEY, () => clock);
    store.recordTask('2.1', 'z1', { correct: false, hintsUsed: 1 });
    expect(store.get('2.1').tasks.z1).toEqual({ correct: false, attempts: 1, hintsUsed: 1, at: 1000 });
    clock = 2000;
    store.recordTask('2.1', 'z1', { correct: true, hintsUsed: 2 });
    expect(store.get('2.1').tasks.z1).toEqual({ correct: true, attempts: 2, hintsUsed: 2, at: 2000 });
  });

  it('zadanie raz rozwiązane zostaje rozwiązane, a użycie podpowiedzi nie maleje', () => {
    const store = createProgressStore(undefined, PROGRESS_KEY, () => 5);
    store.recordTask('2.1', 'z1', { correct: true, hintsUsed: 3 });
    store.recordTask('2.1', 'z1', { correct: false, hintsUsed: 0 });
    expect(store.get('2.1').tasks.z1).toEqual({ correct: true, attempts: 2, hintsUsed: 3, at: 5 });
  });

  it('zadania i lekcje są rozdzielone; zapis zadania nie rusza kroków', () => {
    const store = createProgressStore();
    store.markStep('2.1', 3, 6);
    store.recordTask('2.1', 'z1', { correct: true, hintsUsed: 0 });
    store.recordTask('2.1', 'z2', { correct: false, hintsUsed: 0 });
    store.recordTask('2.7', 'z1', { correct: false, hintsUsed: 0 });
    expect(Object.keys(store.get('2.1').tasks)).toEqual(['z1', 'z2']);
    expect(store.get('2.1').tasks.z1.correct).toBe(true);
    expect(store.get('2.7').tasks.z1.correct).toBe(false);
    expect(store.get('2.1').maxStep).toBe(3);
  });

  it('domyślny zegar to bieżący czas', () => {
    const before = Date.now();
    const store = createProgressStore();
    store.recordTask('2.1', 'z1', { correct: true, hintsUsed: 0 });
    expect(store.get('2.1').tasks.z1.at).toBeGreaterThanOrEqual(before);
  });
});

describe('zapis w magazynie', () => {
  it('nowy magazyn na tych samych danych odtwarza postęp', () => {
    const storage = fakeStorage();
    const first = createProgressStore(storage, PROGRESS_KEY, () => 123);
    first.markStep('2.1', 4, 6);
    first.recordTask('2.1', 'z1', { correct: true, hintsUsed: 1 });
    first.recordTask('7.1', 'z2', { correct: false, hintsUsed: 0 });

    const second = createProgressStore(storage);
    expect(second.get('2.1')).toEqual({
      maxStep: 4,
      stepCount: 6,
      tasks: { z1: { correct: true, attempts: 1, hintsUsed: 1, at: 123 } },
    });
    expect(second.get('7.1').tasks.z2).toEqual({ correct: false, attempts: 1, hintsUsed: 0, at: 123 });
  });

  it('zapisuje czytelny JSON z numerem wersji', () => {
    const storage = fakeStorage();
    createProgressStore(storage).markStep('2.1', 2, 6);
    expect(JSON.parse(storage.data.get(PROGRESS_KEY)!)).toEqual({
      version: 1,
      lessons: { '2.1': { maxStep: 2, stepCount: 6, tasks: {} } },
    });
  });

  it('własny klucz nie miesza się z domyślnym', () => {
    const storage = fakeStorage();
    createProgressStore(storage, 'inny.klucz').markStep('2.1', 2, 6);
    expect([...storage.data.keys()]).toEqual(['inny.klucz']);
    expect(createProgressStore(storage).get('2.1')).toEqual(EMPTY);
    expect(createProgressStore(storage, 'inny.klucz').get('2.1').maxStep).toBe(2);
  });

  it('bez magazynu postęp żyje w pamięci', () => {
    const store = createProgressStore();
    store.markStep('2.1', 2, 6);
    expect(store.get('2.1').maxStep).toBe(2);
    expect(createProgressStore().get('2.1')).toEqual(EMPTY); // osobny magazyn = osobna pamięć
  });

  it('powtórzenie tego samego kroku nie zapisuje drugi raz', () => {
    const storage = fakeStorage();
    const store = createProgressStore(storage);
    store.markStep('2.1', 2, 6);
    store.markStep('2.1', 2, 6);
    store.markStep('2.1', 1, 6);
    expect(storage.calls.set).toBe(1);
  });
});

describe('uszkodzone dane w magazynie', () => {
  const corrupt = [
    '{niedomknięty',
    '',
    'null',
    '42',
    '"napis"',
    '[]',
    '{}',
    '{"lessons": null}',
    '{"lessons": []}',
    '{"lessons": "tekst"}',
    '{"version": 1, "lessons": {"2.1": null, "2.4": 7, "2.7": "x", "7.1": []}}',
  ];

  it.each(corrupt)('nie wywraca aplikacji: %s', (text) => {
    const storage = fakeStorage({ [PROGRESS_KEY]: text });
    const store = createProgressStore(storage);
    expect(store.get('2.1')).toEqual(EMPTY);
    // po uszkodzeniu da się normalnie pracować dalej
    store.markStep('2.1', 1, 6);
    store.recordTask('2.1', 'z1', { correct: true, hintsUsed: 0 });
    expect(store.get('2.1').maxStep).toBe(1);
    expect(createProgressStore(storage).get('2.1').tasks.z1.correct).toBe(true);
  });

  it('ratuje to, co da się odczytać, a resztę pomija', () => {
    const stored = {
      version: 1,
      lessons: {
        '2.1': {
          maxStep: 'cztery',
          stepCount: 6,
          tasks: {
            z1: { correct: true, attempts: 2, hintsUsed: 1, at: 50 },
            z2: 'zepsute',
            z3: { correct: 'tak', attempts: -5, hintsUsed: null },
          },
        },
        '2.4': { maxStep: 20, stepCount: 9 },
        '2.7': { maxStep: 3, stepCount: 9, tasks: [] },
      },
    };
    const store = createProgressStore(fakeStorage({ [PROGRESS_KEY]: JSON.stringify(stored) }));
    expect(store.get('2.1')).toEqual({
      maxStep: 0,
      stepCount: 6,
      tasks: {
        z1: { correct: true, attempts: 2, hintsUsed: 1, at: 50 },
        z3: { correct: false, attempts: 0, hintsUsed: 0, at: 0 },
      },
    });
    expect(store.get('2.4')).toEqual({ maxStep: 9, stepCount: 9, tasks: {} });
    expect(store.get('2.7')).toEqual({ maxStep: 3, stepCount: 9, tasks: {} });
  });

  it('magazyn rzucający wyjątki nie przerywa pracy', () => {
    const broken = {
      getItem(): string | null {
        throw new Error('SecurityError');
      },
      setItem(): void {
        throw new Error('QuotaExceededError');
      },
      removeItem(): void {
        throw new Error('SecurityError');
      },
    };
    const store = createProgressStore(broken);
    let notified = 0;
    store.subscribe(() => (notified += 1));
    expect(() => {
      store.markStep('2.1', 2, 6);
      store.recordTask('2.1', 'z1', { correct: true, hintsUsed: 0 });
      store.reset();
    }).not.toThrow();
    expect(notified).toBe(3);
    store.markStep('2.1', 3, 6);
    expect(store.get('2.1').maxStep).toBe(3);
  });
});

describe('reset', () => {
  it('kasuje jedną lekcję, zostawiając pozostałe', () => {
    const storage = fakeStorage();
    const store = createProgressStore(storage);
    store.markStep('2.1', 3, 6);
    store.markStep('7.1', 2, 10);
    store.reset('2.1');
    expect(store.get('2.1')).toEqual(EMPTY);
    expect(store.get('7.1').maxStep).toBe(2);
    expect(createProgressStore(storage).get('2.1')).toEqual(EMPTY);
    expect(createProgressStore(storage).get('7.1').maxStep).toBe(2);
  });

  it('bez argumentu kasuje wszystko i usuwa wpis z magazynu', () => {
    const storage = fakeStorage();
    const store = createProgressStore(storage);
    store.markStep('2.1', 3, 6);
    store.recordTask('7.1', 'z1', { correct: true, hintsUsed: 0 });
    store.reset();
    expect(store.get('2.1')).toEqual(EMPTY);
    expect(store.get('7.1')).toEqual(EMPTY);
    expect(storage.data.has(PROGRESS_KEY)).toBe(false);
  });

  it('kasowanie czegoś, czego nie ma, nie powiadamia', () => {
    const store = createProgressStore();
    let notified = 0;
    store.subscribe(() => (notified += 1));
    store.reset('2.1');
    store.reset();
    expect(notified).toBe(0);
  });
});

describe('subscribe', () => {
  it('powiadamia o każdej zmianie i tylko o zmianie', () => {
    const store = createProgressStore();
    let notified = 0;
    store.subscribe(() => (notified += 1));
    store.markStep('2.1', 1, 6); // zmiana
    store.markStep('2.1', 1, 6); // bez zmiany
    store.markStep('2.1', 0, 6); // bez zmiany
    store.recordTask('2.1', 'z1', { correct: false, hintsUsed: 0 }); // zmiana (kolejna próba)
    store.reset('2.1'); // zmiana
    store.get('2.1'); // odczyt
    expect(notified).toBe(3);
  });

  it('słuchacz widzi już zapisany stan', () => {
    const store = createProgressStore();
    const seen: number[] = [];
    store.subscribe(() => seen.push(store.get('2.1').maxStep));
    store.markStep('2.1', 2, 6);
    store.markStep('2.1', 5, 6);
    expect(seen).toEqual([2, 5]);
  });

  it('funkcja zwrócona przez subscribe wypisuje słuchacza', () => {
    const store = createProgressStore();
    let a = 0;
    let b = 0;
    const offA = store.subscribe(() => (a += 1));
    store.subscribe(() => (b += 1));
    store.markStep('2.1', 1, 6);
    offA();
    offA(); // drugie wypisanie nic nie psuje
    store.markStep('2.1', 2, 6);
    expect([a, b]).toEqual([1, 2]);
  });

  it('słuchacz może się wypisać w trakcie powiadamiania', () => {
    const store = createProgressStore();
    let calls = 0;
    const off = store.subscribe(() => {
      calls += 1;
      off();
    });
    let other = 0;
    store.subscribe(() => (other += 1));
    store.markStep('2.1', 1, 6);
    store.markStep('2.1', 2, 6);
    expect(calls).toBe(1);
    expect(other).toBe(2);
  });
});

describe('dwie karty przeglądarki na wspólnym magazynie', () => {
  it('zapis jednej karty nie kasuje postępu zapisanego w drugiej', () => {
    const storage = fakeStorage();
    const a = createProgressStore(storage, PROGRESS_KEY, () => 100);
    const b = createProgressStore(storage, PROGRESS_KEY, () => 200); // wczytana, zanim A cokolwiek zapisała
    a.recordTask('2.1', 'z1', { correct: true, hintsUsed: 0 });
    a.markStep('2.1', 5, 6);
    b.markStep('2.1', 2, 6); // B zna tylko swój stan z pamięci
    b.recordTask('2.4', 'z9', { correct: false, hintsUsed: 1 });

    const reread = createProgressStore(storage);
    expect(reread.get('2.1').maxStep).toBe(5);
    expect(reread.get('2.1').tasks.z1).toEqual({ correct: true, attempts: 1, hintsUsed: 0, at: 100 });
    expect(reread.get('2.4').tasks.z9.correct).toBe(false);
  });

  it('scalanie zadania: zaliczone w którejkolwiek karcie, próby i podpowiedzi jako większe, czas nowszy', () => {
    const storage = fakeStorage();
    const a = createProgressStore(storage, PROGRESS_KEY, () => 100);
    const b = createProgressStore(storage, PROGRESS_KEY, () => 300);
    a.recordTask('2.1', 'z1', { correct: true, hintsUsed: 0 });
    a.recordTask('2.1', 'z1', { correct: false, hintsUsed: 0 });
    b.recordTask('2.1', 'z1', { correct: false, hintsUsed: 2 });
    expect(createProgressStore(storage).get('2.1').tasks.z1).toEqual({ correct: true, attempts: 2, hintsUsed: 2, at: 300 });
  });

  it('kasowanie jednej lekcji nie wskrzesza jej z dysku, a inne lekcje z drugiej karty zostają', () => {
    const storage = fakeStorage();
    const a = createProgressStore(storage);
    const b = createProgressStore(storage);
    a.markStep('2.1', 3, 6);
    b.markStep('7.1', 2, 8);
    a.reset('2.1');
    const reread = createProgressStore(storage);
    expect(reread.get('2.1')).toEqual(EMPTY);
    expect(reread.get('7.1').maxStep).toBe(2);
  });
});

describe('recordTask z countAttempt: false', () => {
  it('podejrzenie rozwiązania podnosi podpowiedzi, ale nie liczy próby', () => {
    const store = createProgressStore(undefined, PROGRESS_KEY, () => 5);
    store.recordTask('2.1', 'z1', { correct: false, hintsUsed: 0 });
    store.recordTask('2.1', 'z1', { correct: false, hintsUsed: 3, countAttempt: false });
    expect(store.get('2.1').tasks.z1).toEqual({ correct: false, attempts: 1, hintsUsed: 3, at: 5 });
    // późniejsze trafienie zostaje „z podpowiedziami”
    store.recordTask('2.1', 'z1', { correct: true, hintsUsed: 0 });
    expect(store.get('2.1').tasks.z1).toMatchObject({ correct: true, attempts: 2, hintsUsed: 3 });
  });
});

describe('kolejka powtórek', () => {
  /** Zegar ręczny: każdy odczyt zwraca bieżące `t`. */
  function clock(start = 1000) {
    const c = { t: start, now: () => c.t };
    return c;
  }

  it('błędna odpowiedź dodaje zadanie, bez dubli; poprawna usuwa', () => {
    const c = clock();
    const store = createProgressStore(undefined, PROGRESS_KEY, c.now);
    expect(store.reviews!()).toEqual([]);
    store.noteAnswer!('2.1', 'z1', { correct: false, title: 'Alarm', excerpt: 'Ile to razy?' });
    c.t = 2000;
    store.noteAnswer!('2.1', 'z1', { correct: false, title: 'Alarm', excerpt: 'Ile to razy?' });
    expect(store.reviews!()).toEqual([{ lessonId: '2.1', taskId: 'z1', title: 'Alarm', excerpt: 'Ile to razy?', at: 2000 }]);
    store.noteAnswer!('2.1', 'z1', { correct: true, title: 'Alarm' });
    expect(store.reviews!()).toEqual([]);
  });

  it('poprawna odpowiedź na zadanie spoza kolejki niczego nie zapisuje', () => {
    const storage = fakeStorage();
    const store = createProgressStore(storage);
    let notified = 0;
    store.subscribe(() => (notified += 1));
    store.noteAnswer!('2.1', 'z1', { correct: true, title: 'A' });
    expect(notified).toBe(0);
    expect(storage.calls.set).toBe(0);
  });

  it('najnowsze najpierw; removeReview i clearReviews', () => {
    const c = clock();
    const store = createProgressStore(undefined, PROGRESS_KEY, c.now);
    store.noteAnswer!('2.1', 'z1', { correct: false, title: 'A' });
    c.t = 2000;
    store.noteAnswer!('7.1', 'z2', { correct: false, title: 'B' });
    c.t = 3000;
    store.noteAnswer!('2.1', 'z3', { correct: false, title: 'C' });
    expect(store.reviews!().map((r) => r.taskId)).toEqual(['z3', 'z2', 'z1']);
    store.removeReview!('7.1', 'z2');
    expect(store.reviews!().map((r) => r.taskId)).toEqual(['z3', 'z1']);
    store.clearReviews!();
    expect(store.reviews!()).toEqual([]);
    expect(store.get('2.1')).toEqual(EMPTY); // postęp lekcji nietknięty
  });

  it('przycina długi tytuł i skrót treści, zwija białe znaki', () => {
    const store = createProgressStore();
    store.noteAnswer!('2.1', 'z1', { correct: false, title: 'x'.repeat(300), excerpt: 'słowo  \n '.repeat(100) });
    const [r] = store.reviews!();
    expect(r.title.length).toBeLessThanOrEqual(REVIEW_TITLE_MAX);
    expect(r.excerpt.length).toBeLessThanOrEqual(REVIEW_EXCERPT_MAX);
    expect(r.excerpt.endsWith('…')).toBe(true);
    expect(r.excerpt).not.toMatch(/\s\s/);
    expect(clipText('krótki', 10)).toBe('krótki');
  });

  it('zapis z kolejką przetrwa ponowne wczytanie; stary zapis bez kolejki dalej działa', () => {
    const storage = fakeStorage();
    const store = createProgressStore(storage, PROGRESS_KEY, () => 7);
    store.recordTask('2.1', 'z1', { correct: false, hintsUsed: 0 });
    store.noteAnswer!('2.1', 'z1', { correct: false, title: 'A', excerpt: 'treść' });
    const reread = createProgressStore(storage);
    expect(reread.reviews!()).toEqual([{ lessonId: '2.1', taskId: 'z1', title: 'A', excerpt: 'treść', at: 7 }]);
    expect(reread.get('2.1').tasks.z1.attempts).toBe(1);

    const old = { version: 1, lessons: { '2.1': { maxStep: 2, stepCount: 6, tasks: {} } } };
    const legacy = createProgressStore(fakeStorage({ [PROGRESS_KEY]: JSON.stringify(old) }));
    expect(legacy.reviews!()).toEqual([]);
    expect(legacy.get('2.1').maxStep).toBe(2);
  });

  it('bez kolejki zapis wygląda jak dawniej (bez pola reviews)', () => {
    const storage = fakeStorage();
    const store = createProgressStore(storage, PROGRESS_KEY, () => 1);
    store.noteAnswer!('2.1', 'z1', { correct: false, title: 'A' });
    store.reset();
    expect(storage.data.has(PROGRESS_KEY)).toBe(false);
    store.markStep('2.1', 1, 6);
    expect(Object.keys(JSON.parse(storage.data.get(PROGRESS_KEY)!))).toEqual(['version', 'lessons']);
  });

  it('pomija uszkodzone pozycje kolejki w zapisie', () => {
    const stored = {
      version: 1,
      lessons: {},
      reviews: [null, 5, { lessonId: 3, taskId: 'z' }, { lessonId: '2.1' }, { lessonId: '2.1', taskId: 'z1', title: 9, at: 'x' }],
    };
    const store = createProgressStore(fakeStorage({ [PROGRESS_KEY]: JSON.stringify(stored) }));
    expect(store.reviews!()).toEqual([{ lessonId: '2.1', taskId: 'z1', title: '', excerpt: '', at: 0 }]);
  });

  it('reset lekcji usuwa też jej pozycje z kolejki', () => {
    const store = createProgressStore();
    store.noteAnswer!('2.1', 'z1', { correct: false, title: 'A' });
    store.noteAnswer!('7.1', 'z2', { correct: false, title: 'B' });
    store.reset('2.1');
    expect(store.reviews!().map((r) => r.lessonId)).toEqual(['7.1']);
  });

  it('dwie karty: dodania się sumują, usunięcie w jednej nie wraca z drugiej', () => {
    const storage = fakeStorage();
    const c = clock();
    const a = createProgressStore(storage, PROGRESS_KEY, c.now);
    const b = createProgressStore(storage, PROGRESS_KEY, c.now);
    a.noteAnswer!('2.1', 'z1', { correct: false, title: 'A' });
    c.t = 2000;
    b.noteAnswer!('7.1', 'z2', { correct: false, title: 'B' }); // b scala z dyskiem — zna już z1
    expect(createProgressStore(storage).reviews!().map((r) => r.taskId)).toEqual(['z2', 'z1']);
    c.t = 3000;
    b.removeReview!('2.1', 'z1');
    c.t = 4000;
    a.markStep('2.1', 1, 6); // a wciąż ma z1 w pamięci, ale nagrobek z dysku jest nowszy
    expect(createProgressStore(storage).reviews!().map((r) => r.taskId)).toEqual(['z2']);
    expect(a.reviews!().map((r) => r.taskId)).toEqual(['z2']);
  });

  it('stare nagrobki są wyrzucane przy zapisie', () => {
    const storage = fakeStorage();
    const c = clock();
    const store = createProgressStore(storage, PROGRESS_KEY, c.now);
    store.noteAnswer!('2.1', 'z1', { correct: false, title: 'A' });
    store.removeReview!('2.1', 'z1');
    expect(JSON.parse(storage.data.get(PROGRESS_KEY)!).reviews).toHaveLength(1);
    c.t += REVIEW_TOMBSTONE_MS + 1;
    store.markStep('2.1', 1, 6);
    expect(JSON.parse(storage.data.get(PROGRESS_KEY)!).reviews).toBeUndefined();
  });

  it('limit REVIEW_MAX: świeże nagrobki nie wypychają starszego aktywnego zadania', () => {
    const storage = fakeStorage();
    const c = clock();
    const store = createProgressStore(storage, PROGRESS_KEY, c.now);
    store.noteAnswer!('2.1', 'stare', { correct: false, title: 'Stare' });
    for (let i = 0; i < REVIEW_MAX; i++) {
      c.t += 1;
      store.noteAnswer!('3.1', `z${i}`, { correct: false, title: 'X' });
    }
    store.clearReviews!(); // nagrobki dla wszystkich…
    c.t += 1;
    store.noteAnswer!('2.1', 'stare', { correct: false, title: 'Stare' }); // …a to wraca jako aktywne
    for (let i = 0; i < REVIEW_MAX; i++) {
      c.t += 1;
      store.noteAnswer!('4.1', `n${i}`, { correct: false, title: 'Y' });
      store.removeReview!('4.1', `n${i}`); // 500 nowszych nagrobków
    }
    const saved = JSON.parse(storage.data.get(PROGRESS_KEY)!).reviews as Array<{ taskId: string; done?: boolean }>;
    expect(saved.length).toBeLessThanOrEqual(REVIEW_MAX);
    expect(createProgressStore(storage, PROGRESS_KEY, c.now).reviews!().map((r) => r.taskId)).toEqual(['stare']);
    // nadal najwyżej REVIEW_MAX aktywnych: przy przepełnieniu zostają najnowsze
    const big = createProgressStore(fakeStorage(), PROGRESS_KEY, c.now);
    for (let i = 0; i < REVIEW_MAX + 3; i++) {
      c.t += 1;
      big.noteAnswer!('5.1', `a${i}`, { correct: false, title: 'Z' });
    }
    const list = big.reviews!();
    expect(list).toHaveLength(REVIEW_MAX);
    expect(list[0].taskId).toBe(`a${REVIEW_MAX + 2}`);
    expect(list.some((r) => r.taskId === 'a0')).toBe(false);
  });

  it('mergeReviews: wygrywa nowszy wpis', () => {
    const e = (at: number, done?: boolean) => ({ lessonId: '2.1', taskId: 'z1', title: 'A', excerpt: '', at, ...(done ? { done } : {}) });
    const k = '2.1\u0000z1';
    expect(mergeReviews(new Map([[k, e(5, true)]]), new Map([[k, e(3)]])).get(k)!.done).toBe(true);
    expect(mergeReviews(new Map([[k, e(5, true)]]), new Map([[k, e(6)]])).get(k)!.done).toBeUndefined();
  });
});

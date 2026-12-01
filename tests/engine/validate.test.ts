import { describe, expect, it } from 'vitest';
import type {
  ChoiceTask,
  Lesson,
  NumericTask,
  SceneSpec,
  Task,
} from '../../src/engine/types';
import { validateLesson, validateScene } from '../../src/engine/validate';
import miniLesson from '../fixtures/miniLesson';

// ───────────────────────────── scena ─────────────────────────────

function goodScene(): SceneSpec {
  return {
    camera: { mode: 'persp', position: [0, 8, 20], target: [0, 3, 0], fov: 40 },
    actors: [
      {
        kind: 'blocks',
        id: 'klocki',
        shape: 'box',
        items: [
          { key: 0, pos: [0, 0.5, 0], size: 1, color: 'blue', tags: ['zdrowy'] },
          { key: 1, pos: [1, 0.5, 0], size: [1, 2, 1], color: 'orange', opacity: 0.5, glow: true, info: 'sesja 2: awaria' },
          { key: 'x', pos: [2, 0.5, 0], size: 0, color: '#3366cc' },
        ],
      },
      {
        kind: 'lines',
        id: 'linie',
        series: [
          { key: 'a', points: [[0, 0, 0], [1, 1, 0]], color: 'ink', width: 2, opacity: 1, dashed: true },
          { key: 'b', points: [], color: 'muted' },
        ],
      },
      {
        kind: 'axis',
        id: 'os',
        from: [0, 0, 0],
        to: [10, 0, 0],
        ticks: [{ t: 0, label: '0' }, { t: 0.5 }, { t: 1, label: '10' }],
        title: 'liczba wejść',
        tickDir: [0, -1, 0],
        grid: { dir: [0, 1, 0], length: 10 },
      },
      {
        kind: 'labels',
        id: 'podpisy',
        items: [{ key: 'a', pos: [0, 2, 0], text: '19 / 118', style: 'value', anchor: 'top', color: 'accent' }],
      },
      { kind: 'plane', id: 'podloga', center: [0, 0, 0], size: [20, 20], normal: 'y', color: 'floor', opacity: 0.4 },
    ],
    overlays: [
      {
        kind: 'table',
        id: 'tabela',
        placement: 'corner',
        columns: ['', 'alarm', 'cisza'],
        rows: [
          { header: 'problem', cells: [{ text: '19' }, { text: '1' }] },
          { header: 'zdrowe', cells: [{ text: '99' }, { text: '1 881' }] },
        ],
      },
      {
        kind: 'tree',
        id: 'drzewo',
        root: {
          label: 'wszystkie sesje',
          value: '2 000',
          children: [
            { label: 'problem', edge: '× 0,01', value: '20', color: 'orange', children: [{ label: 'alarm', value: '19' }] },
            { label: 'zdrowe', edge: '× 0,99', value: '1 980' },
          ],
        },
      },
    ],
    emphasize: ['alarm'],
    caption: '118 alarmów, z czego 19 prawdziwych.',
    transition: { duration: 0.8, stagger: 0.01 },
  };
}

/** Kopia dobrej sceny z jedną zmianą. */
function sceneWith(change: (s: any) => void): SceneSpec {
  const s = goodScene();
  change(s);
  return s;
}

describe('validateScene', () => {
  it('poprawna scena nie ma problemów', () => {
    expect(validateScene(goodScene())).toEqual([]);
    expect(validateScene({ camera: { mode: 'ortho', position: [0, 0, 10], target: [0, 0, 0] }, actors: [] })).toEqual([]);
  });

  it('brak kamery i błędna kamera', () => {
    expect(validateScene(sceneWith((s) => delete s.camera))).toEqual(['kamera: brak kamery']);
    expect(validateScene(sceneWith((s) => (s.camera.mode = 'izometryczna')))[0]).toMatch(/kamera: nieznany tryb/);
    expect(validateScene(sceneWith((s) => (s.camera.position = [0, NaN, 1])))[0]).toMatch(/kamera: pozycja/);
    expect(validateScene(sceneWith((s) => (s.camera.target = [0, 8, 20])))[0]).toMatch(/ten sam punkt/);
    expect(validateScene(sceneWith((s) => (s.camera.fov = 0)))[0]).toMatch(/fov/);
    expect(validateScene(sceneWith((s) => (s.camera.viewHeight = -2)))[0]).toMatch(/viewHeight/);
  });

  it('powtórzone id aktorów', () => {
    const problems = validateScene(sceneWith((s) => (s.actors[1].id = 'klocki')));
    expect(problems).toEqual(['aktor »klocki«: powtórzone id aktora']);
  });

  it('powtórzone klucze elementów — także 1 i „1"', () => {
    expect(validateScene(sceneWith((s) => (s.actors[0].items[1].key = 0)))).toEqual([
      'aktor »klocki«: powtórzone klucze elementów: 0',
    ]);
    expect(validateScene(sceneWith((s) => (s.actors[0].items[2].key = '1')))[0]).toMatch(/powtórzone klucze elementów: 1/);
    expect(validateScene(sceneWith((s) => (s.actors[1].series[1].key = 'a')))[0]).toMatch(/aktor »linie«: powtórzone klucze/);
    expect(validateScene(sceneWith((s) => s.actors[3].items.push({ ...s.actors[3].items[0] })))[0]).toMatch(
      /aktor »podpisy«: powtórzone klucze/,
    );
  });

  it('NaN i nieskończoność we współrzędnych', () => {
    expect(validateScene(sceneWith((s) => (s.actors[0].items[0].pos = [NaN, 0, 0])))).toEqual([
      'aktor »klocki«, klocek 0: pozycja nie jest trójką skończonych liczb',
    ]);
    expect(validateScene(sceneWith((s) => (s.actors[0].items[1].size = [1, Infinity, 1])))[0]).toMatch(/klocek 1: rozmiar/);
    expect(validateScene(sceneWith((s) => (s.actors[0].items[0].size = -1)))[0]).toMatch(/rozmiar/);
    expect(validateScene(sceneWith((s) => (s.actors[1].series[0].points[1] = [1, NaN, 0])))[0]).toMatch(
      /linia a: 1 punktów z nieskończoną/,
    );
    expect(validateScene(sceneWith((s) => (s.actors[2].to = [Infinity, 0, 0])))[0]).toMatch(/aktor »os«: końce osi/);
    expect(validateScene(sceneWith((s) => (s.actors[2].to = [0, 0, 0])))[0]).toMatch(/zerowej długości/);
    expect(validateScene(sceneWith((s) => (s.actors[3].items[0].pos = [0, 0])))[0]).toMatch(/podpis a: pozycja/);
    expect(validateScene(sceneWith((s) => (s.actors[4].center = [0, NaN, 0])))[0]).toMatch(/aktor »podloga«: środek/);
    expect(validateScene(sceneWith((s) => (s.actors[4].size = [20, NaN])))[0]).toMatch(/rozmiar/);
  });

  it('opacity poza zakresem 0…1', () => {
    expect(validateScene(sceneWith((s) => (s.actors[0].items[1].opacity = 1.5)))).toEqual([
      'aktor »klocki«, klocek 1: opacity = 1.5 poza zakresem 0…1',
    ]);
    expect(validateScene(sceneWith((s) => (s.actors[1].series[0].opacity = -0.1)))[0]).toMatch(/opacity/);
    expect(validateScene(sceneWith((s) => (s.actors[4].opacity = NaN)))[0]).toMatch(/opacity/);
  });

  it('tick.t poza zakresem 0…1', () => {
    expect(validateScene(sceneWith((s) => (s.actors[2].ticks[2].t = 1.2)))).toEqual([
      'aktor »os«, kreska 3: tick.t = 1.2 poza zakresem 0…1',
    ]);
    expect(validateScene(sceneWith((s) => (s.actors[2].ticks[0].t = NaN)))[0]).toMatch(/kreska 1/);
  });

  it('nieznane kolory, kształty i rodzaje', () => {
    expect(validateScene(sceneWith((s) => (s.actors[0].items[0].color = 'red')))[0]).toMatch(/nieznany kolor „red”/);
    expect(validateScene(sceneWith((s) => (s.actors[0].items[0].color = '#12')))[0]).toMatch(/nieznany kolor/);
    expect(validateScene(sceneWith((s) => (s.actors[0].shape = 'stożek')))[0]).toMatch(/nieznany kształt/);
    expect(validateScene(sceneWith((s) => (s.actors[4].normal = 'w')))[0]).toMatch(/normal/);
    expect(validateScene(sceneWith((s) => (s.actors[0].kind = 'chmura')))[0]).toMatch(/nieznany rodzaj aktora/);
    expect(validateScene(sceneWith((s) => (s.actors[3].items[0].style = 'wielki')))[0]).toMatch(/nieznany styl/);
  });

  it('teksty ze śladami nieudanego formatowania', () => {
    expect(validateScene(sceneWith((s) => (s.actors[3].items[0].text = 'częstość: NaN')))[0]).toMatch(/nieudane formatowanie/);
    expect(validateScene(sceneWith((s) => (s.caption = 'undefined alarmów')))[0]).toMatch(/podpis \(caption\)/);
    expect(validateScene(sceneWith((s) => (s.actors[2].ticks[0].label = 'Infinity')))[0]).toMatch(/kreska 1/);
    expect(validateScene(sceneWith((s) => (s.actors[3].items[0].text = '')))[0]).toMatch(/pusty tekst/);
    expect(validateScene(sceneWith((s) => (s.overlays[0].rows[0].cells[0].text = '[object Object]')))[0]).toMatch(/komórka 1/);
    expect(validateScene(sceneWith((s) => (s.overlays[1].root.children[0].value = 'NaN')))[0]).toMatch(/węzeł „problem”/);
  });

  it('panele: powtórzone id i niezgodna liczba komórek', () => {
    expect(validateScene(sceneWith((s) => (s.overlays[1].id = 'tabela')))[0]).toMatch(/panel »tabela«: powtórzone id/);
    expect(validateScene(sceneWith((s) => s.overlays[0].rows[0].cells.push({ text: 'x' }, { text: 'y' })))[0]).toMatch(
      /wiersz 1: 4 komórek przy 3 kolumnach/,
    );
    expect(validateScene(sceneWith((s) => (s.overlays[0].placement = 'gdzieś')))[0]).toMatch(/placement/);
  });

  it('przejście i wyróżnienia', () => {
    expect(validateScene(sceneWith((s) => (s.transition.duration = -1)))[0]).toMatch(/transition\.duration/);
    expect(validateScene(sceneWith((s) => (s.emphasize = ['alarm', 5])))[0]).toMatch(/emphasize/);
  });

  it('zbiera wiele problemów naraz', () => {
    const problems = validateScene(
      sceneWith((s) => {
        s.actors[0].items[0].pos = [NaN, 0, 0];
        s.actors[0].items[1].opacity = 2;
        s.actors[2].ticks[0].t = -1;
      }),
    );
    expect(problems).toHaveLength(3);
  });

  it('ucina bardzo długą listę problemów', () => {
    const items = Array.from({ length: 2000 }, (_, i) => ({ key: i, pos: [NaN, 0, 0], size: 1, color: 'blue' }));
    const problems = validateScene(sceneWith((s) => (s.actors[0].items = items)));
    expect(problems).toHaveLength(41);
    expect(problems[40]).toMatch(/i jeszcze 1960 dalszych problemów/);
  });

  it('nie wywraca się na śmieciach', () => {
    expect(validateScene(undefined as unknown as SceneSpec)).toHaveLength(1);
    expect(validateScene({} as SceneSpec).length).toBeGreaterThan(0);
    expect(validateScene({ camera: null, actors: [null, 5] } as unknown as SceneSpec).length).toBeGreaterThan(0);
    expect(validateScene(sceneWith((s) => (s.actors[0].items = 'brak'))).length).toBeGreaterThan(0);
  });
});

// ───────────────────────────── lekcja ─────────────────────────────

/** Kopia lekcji-atrapy z jedną zmianą (funkcje zostają te same; dane są kopiowane w głąb). */
function lessonWith(change: (l: any) => void): Lesson {
  const copy = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(copy);
    if (typeof x === 'object' && x !== null) return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, copy(v)]));
    return x;
  };
  const l = copy(miniLesson) as any;
  change(l);
  return l as Lesson;
}

const task = (l: any, id: string): any => {
  const all: any[] = l.tasks.flatMap((t: any) => (t.kind === 'studium' ? [t, ...t.stages] : [t]));
  return all.find((t) => t.id === id);
};

describe('validateLesson', () => {
  it('lekcja-atrapa jest kompletna', () => {
    expect(validateLesson(miniLesson as Lesson)).toEqual([]);
    expect(validateLesson(lessonWith(() => {}))).toEqual([]);
  });

  it('wymaga co najmniej jednego kroku', () => {
    expect(validateLesson(lessonWith((l) => (l.steps = [])))).toContain('lekcja: potrzebny co najmniej jeden krok');
  });

  it('wymaga unikalnych id kroków, zadań i pułapek', () => {
    expect(validateLesson(lessonWith((l) => (l.steps[1].id = 'dziesiec')))).toEqual(['krok dziesiec: powtórzone id kroku']);
    expect(validateLesson(lessonWith((l) => (l.tasks[1].id = 'mini-z1')))).toEqual(['zadanie mini-z1: powtórzone id zadania']);
    expect(validateLesson(lessonWith((l) => (l.traps[1].id = 'mala-proba')))).toEqual(['pułapka mala-proba: powtórzone id pułapki']);
  });

  it('id zadań muszą być unikalne także między etapami studium i predykcjami w krokach', () => {
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z8a').id = 'mini-z2')))).toEqual([
      'zadanie mini-z2: powtórzone id zadania',
    ]);
    expect(validateLesson(lessonWith((l) => (l.tasks[0].id = 'mini-p1')))).toEqual(['zadanie mini-p1: powtórzone id zadania']);
  });

  it('każde zadanie potrzebuje trzech niepustych podpowiedzi', () => {
    expect(validateLesson(lessonWith((l) => (l.tasks[2].hints[2] = ' ')))).toEqual(['zadanie mini-z3: brak trzeciej podpowiedzi']);
    expect(validateLesson(lessonWith((l) => l.tasks[0].hints.pop()))).toEqual(['zadanie mini-z1: brak trzeciej podpowiedzi']);
    expect(validateLesson(lessonWith((l) => (l.tasks[0].hints = ['', 'b', 'c'])))).toEqual([
      'zadanie mini-z1: brak pierwszej podpowiedzi',
    ]);
    expect(validateLesson(lessonWith((l) => delete l.tasks[4].hints))).toEqual([
      'zadanie mini-z5: brak podpowiedzi (potrzebne trzy)',
    ]);
  });

  it('podpowiedzi, wyjaśnienie i próbki obowiązują też etapy studium i predykcje w krokach', () => {
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z8b').hints[1] = '')))).toEqual([
      'zadanie mini-z8b: brak drugiej podpowiedzi',
    ]);
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z8a').explanation = '')))).toEqual([
      'zadanie mini-z8a: brak wyjaśnienia (explanation)',
    ]);
    expect(validateLesson(lessonWith((l) => delete task(l, 'mini-z8a').samples))).toEqual([
      'zadanie mini-z8a: brak przykładowych odpowiedzi (samples)',
    ]);
    expect(validateLesson(lessonWith((l) => (l.steps[1].predict.hints[0] = '')))).toEqual([
      'zadanie mini-p1: brak pierwszej podpowiedzi',
    ]);
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z8').explanation = '  ')))).toEqual([
      'zadanie mini-z8: brak wyjaśnienia (explanation)',
    ]);
  });

  it('wybór: przynajmniej jedna poprawna opcja i „why" przy każdej', () => {
    expect(
      validateLesson(lessonWith((l) => task(l, 'mini-z2').options.forEach((o: any) => (o.correct = false)))),
    ).toEqual(['zadanie mini-z2: żadna opcja nie jest poprawna']);
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z2').options[0].why = '')))).toEqual([
      'zadanie mini-z2, opcja a: brak wyjaśnienia (why)',
    ]);
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z2').options[0].correct = true)))).toEqual([
      'zadanie mini-z2: kilka poprawnych opcji, a zadanie nie ma multiple: true',
    ]);
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z2').samples.correct = ['zzz'])))).toEqual([
      'zadanie mini-z2: samples.correct ma być listą id opcji',
    ]);
  });

  it('liczbowe: odpowiedź, tolerancja, rozwiązanie i czytelne próbki', () => {
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z1').answer = NaN)))).toEqual([
      'zadanie mini-z1: odpowiedź (answer) musi być skończoną liczbą',
    ]);
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z1').tolerance = -1)))).toEqual([
      'zadanie mini-z1: tolerancja musi być nieujemna',
    ]);
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z1').solution = [])))).toEqual([
      'zadanie mini-z1: rozwiązanie (solution) ma być niepustą listą kroków',
    ]);
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z1').samples.wrong = 'dużo')))).toEqual([
      'zadanie mini-z1: samples.wrong ma być tekstem dającym się odczytać jako liczba',
    ]);
  });

  it('liczbowe: znane pomyłki (mistakes) nie zachodzą na poprawną odpowiedź i nie zdradzają jej', () => {
    const withMistakes = (mistakes: unknown) => lessonWith((l) => (task(l, 'mini-z1').mistakes = mistakes));
    expect(validateLesson(withMistakes([{ value: 0.6, message: 'Odwrócony iloraz.' }, { value: 18, tolerance: 0, message: 'To liczba wejść.' }]))).toEqual([]);
    // 0,3 ± 0,005 i 0,309 ± 0,005 — przedziały się stykają
    expect(validateLesson(withMistakes([{ value: 0.309, message: 'Prawie.' }]))).toEqual([
      'zadanie mini-z1, pomyłka 1: wartość 0.309 ± 0.005 zachodzi na poprawną odpowiedź 0.3 ± 0.005',
    ]);
    expect(validateLesson(withMistakes([{ value: 0.3, tolerance: 0, message: 'To jest poprawne.' }]))[0]).toMatch(/zachodzi na poprawną/);
    expect(validateLesson(withMistakes([{ value: 0.6, message: ' ' }]))).toEqual(['zadanie mini-z1, pomyłka 1: brak komunikatu (message)']);
    expect(validateLesson(withMistakes([{ value: 0.6, message: 'Wynik to 0,30 (czyli 30%).' }]))).toEqual([
      'zadanie mini-z1, pomyłka 1: komunikat zdradza poprawną odpowiedź (zawiera answerText)',
    ]);
    expect(validateLesson(withMistakes([{ value: NaN, message: 'x' }]))).toEqual(['zadanie mini-z1, pomyłka 1: value musi być skończoną liczbą']);
    expect(validateLesson(withMistakes([{ value: 0.6, tolerance: -1, message: 'x' }]))).toEqual(['zadanie mini-z1, pomyłka 1: tolerancja musi być nieujemna']);
    expect(validateLesson(withMistakes('0,6'))).toEqual(['zadanie mini-z1: mistakes ma być listą']);
  });

  it('pozostałe rodzaje zadań', () => {
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z5').samples.wrong = ['zbierz', 'policz', 'podziel'])))).toEqual([
      'zadanie mini-z5: samples.wrong ma być innym ułożeniem tych samych kroków',
    ]);
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z5').items[1].why = '')))).toEqual([
      'zadanie mini-z5, krok policz: brak wyjaśnienia (why)',
    ]);
    expect(validateLesson(lessonWith((l) => task(l, 'mini-z6').segments.forEach((s: any) => (s.isError = false))))).toEqual([
      'zadanie mini-z6: żaden fragment nie jest błędny',
    ]);
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z6').correctReasoning = '')))).toEqual([
      'zadanie mini-z6: brak poprawnego rozumowania (correctReasoning)',
    ]);
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z7').scenarios[0].correct = 'nieznana')))).toEqual([
      'zadanie mini-z7, scenariusz sc1: poprawna odpowiedź „nieznana” nie jest na liście',
    ]);
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z4').samples.correct = { nieznany: 1 })))).toEqual([
      'zadanie mini-z4: samples.correct ustawia nieistniejące suwaki: nieznany',
    ]);
    expect(validateLesson(lessonWith((l) => delete task(l, 'mini-z4').check))).toEqual(['zadanie mini-z4: brak funkcji check']);
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z3').samples.correct = 'może')))).toEqual([
      'zadanie mini-z3: samples.correct ma być id jednej z opcji',
    ]);
    expect(validateLesson(lessonWith((l) => (l.steps[1].predict.samples.wrong = 'dużo')))).toEqual([
      'zadanie mini-p1: samples.wrong ma być liczbą',
    ]);
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z8').stages = [])))).toEqual(['zadanie mini-z8: studium bez etapów']);
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z8').intro = '')))).toEqual([
      'zadanie mini-z8: brak wprowadzenia (intro)',
    ]);
    expect(validateLesson(lessonWith((l) => (l.tasks[0].kind = 'krzyżówka')))).toEqual([
      'zadanie mini-z1: nieznany rodzaj zadania „krzyżówka”',
    ]);
  });

  it('ściąga: niepuste words, english, python, sql, csharp', () => {
    for (const [field, message] of [
      ['words', 'ściąga: brak wzorów słownych (words)'],
      ['english', 'ściąga: brak słowniczka angielskiego (english)'],
      ['python', 'ściąga: brak przykładu kodu (python)'],
      ['sql', 'ściąga: brak przykładu kodu (sql)'],
      ['csharp', 'ściąga: brak przykładu kodu (csharp)'],
    ] as const) {
      expect(validateLesson(lessonWith((l) => (l.sheet[field] = []))), field).toEqual([message]);
    }
    expect(validateLesson(lessonWith((l) => (l.sheet.python[0].code = '  ')))).toEqual(['ściąga, python nr 1: pusty kod']);
    expect(validateLesson(lessonWith((l) => (l.sheet.words[0].formula = '')))).toEqual([
      'ściąga, wzór nr 1: potrzebne name i formula',
    ]);
    expect(validateLesson(lessonWith((l) => (l.sheet.links[0] = { label: 'bez celu' })))).toEqual([
      'ściąga, odnośnik nr 1: potrzebne lessonId albo url',
    ]);
    expect(validateLesson(lessonWith((l) => delete l.sheet))).toEqual(['ściąga: brak']);
    expect(validateLesson(lessonWith((l) => (l.sheet.links = [])))).toEqual([]);
  });

  it('controls kroków muszą wskazywać istniejące parametry lekcji', () => {
    expect(validateLesson(lessonWith((l) => (l.steps[2].controls = ['szansa', 'nieznany'])))).toEqual([
      'krok tysiac: controls wskazuje nieistniejący parametr „nieznany”',
    ]);
  });

  it('kroki: tytuł, „Co robimy", „Po co", apply i animacja', () => {
    expect(validateLesson(lessonWith((l) => (l.steps[0].what = '')))).toEqual(['krok dziesiec: brak pola „Co robimy” (what)']);
    expect(validateLesson(lessonWith((l) => (l.steps[0].why = '  ')))).toEqual(['krok dziesiec: brak pola „Po co” (why)']);
    expect(validateLesson(lessonWith((l) => (l.steps[0].title = '')))).toEqual(['krok dziesiec: brak tytułu']);
    expect(validateLesson(lessonWith((l) => delete l.steps[0].apply))).toEqual(['krok dziesiec: brak funkcji apply']);
    expect(validateLesson(lessonWith((l) => (l.steps[1].animate.duration = 0)))).toEqual([
      'krok sto: animate.duration musi być dodatnie',
    ]);
    expect(validateLesson(lessonWith((l) => (l.steps[1].predict.kind = 'wybor')))[0]).toBe(
      'krok sto: predict musi być zadaniem rodzaju „predykcja”',
    );
  });

  it('parametry: zakres, krok, wartość domyślna, opcje', () => {
    expect(validateLesson(lessonWith((l) => (l.params[0].default = 0.31)))).toEqual([
      'lekcja, parametr szansa: wartość domyślna 0.31 nie leży na suwaku (zakres, krok lub values)',
    ]);
    expect(validateLesson(lessonWith((l) => (l.params[0].min = 2)))).toEqual([
      'lekcja, parametr szansa: suwak potrzebuje min < max (albo listy values)',
    ]);
    expect(validateLesson(lessonWith((l) => l.params.push({ ...l.params[0] })))).toEqual([
      'lekcja: powtórzone id parametru „szansa”',
    ]);
    expect(validateLesson(lessonWith((l) => (l.sandbox.params[2].default = 'tak')))).toEqual([
      'piaskownica, parametr serie: wartość domyślna przełącznika musi być true albo false',
    ]);
    expect(validateLesson(lessonWith((l) => (l.sandbox.params[3].default = 'mapa')))).toEqual([
      'piaskownica, parametr widok: wartość domyślna nie jest żadną z opcji',
    ]);
    expect(validateLesson(lessonWith((l) => (l.sandbox.params[1].values = [0, 10, 100])))).toEqual([
      'piaskownica, parametr wejscia: skala logarytmiczna wymaga wartości dodatnich',
    ]);
    expect(validateLesson(lessonWith((l) => (l.sandbox.params[1].label = '')))).toEqual([
      'piaskownica, parametr wejscia: brak etykiety (label)',
    ]);
  });

  it('piaskownica, akcje i pułapki', () => {
    expect(validateLesson(lessonWith((l) => delete l.sandbox))).toEqual(['piaskownica: brak sceny (demo)']);
    expect(validateLesson(lessonWith((l) => delete l.sandbox.view))).toEqual(['piaskownica: brak funkcji view']);
    expect(validateLesson(lessonWith((l) => (l.sandbox.actions[0].label = '')))).toEqual([
      'piaskownica, akcja jeszcze-100: brak etykiety przycisku (label)',
    ]);
    expect(validateLesson(lessonWith((l) => (l.traps[0].body = '')))).toEqual(['pułapka mala-proba: brak wyjaśnienia (body)']);
    expect(validateLesson(lessonWith((l) => (l.traps[0].claim = '')))).toEqual([
      'pułapka mala-proba: brak kuszącej myśli (claim)',
    ]);
    expect(validateLesson(lessonWith((l) => (l.traps[0].fix = { lessonId: '', text: 'x' })))).toEqual([
      'pułapka mala-proba: odnośnik fix potrzebuje lessonId i text',
    ]);
    expect(validateLesson(lessonWith((l) => delete l.traps[0].demo.init))[0]).toBe('pułapka mala-proba, pokaz: brak funkcji init');
  });

  it('nagłówek lekcji', () => {
    expect(validateLesson(lessonWith((l) => (l.id = '')))).toEqual(['lekcja: brak id']);
    expect(validateLesson(lessonWith((l) => (l.level = 'łatwy')))).toEqual(['lekcja: nieznany poziom „łatwy”']);
    expect(validateLesson(lessonWith((l) => (l.question = '')))).toEqual(['lekcja: brak pytania (question)']);
    expect(validateLesson(lessonWith((l) => (l.defaultSeed = -1)))).toEqual([
      'lekcja: defaultSeed musi być nieujemną liczbą całkowitą',
    ]);
    expect(validateLesson(lessonWith((l) => delete l.view))).toEqual(['lekcja: brak funkcji view']);
  });

  it('nie wywraca się na śmieciach', () => {
    expect(validateLesson(undefined as unknown as Lesson)).toHaveLength(1);
    expect(validateLesson({} as Lesson).length).toBeGreaterThan(5);
    expect(validateLesson(lessonWith((l) => (l.tasks = [null, 5, {}]))).length).toBeGreaterThan(0);
    expect(validateLesson(lessonWith((l) => (l.steps = [null]))).length).toBeGreaterThan(0);
    expect(validateLesson(lessonWith((l) => (l.traps = [null]))).length).toBeGreaterThan(0);
  });

  it('przykłady zadań użyte w testach mają typy zgodne z kontraktem', () => {
    // Kontrola kompilacji: definicje zadań z lekcji-atrapy pasują do typów.
    const numeric = task(miniLesson, 'mini-z1') as NumericTask;
    const choice = task(miniLesson, 'mini-z2') as ChoiceTask;
    const tasks: Task[] = [numeric, choice];
    expect(tasks.map((t) => t.kind)).toEqual(['liczbowe', 'wybor']);
  });
});

describe('validateLesson — predykcja z wynikiem odłożonym (revealAt)', () => {
  it('przyjmuje ten sam albo późniejszy krok, odrzuca wcześniejszy i nieznany', () => {
    expect(validateLesson(lessonWith((l) => (l.steps[1].predict.revealAt = 'tysiac')))).toEqual([]);
    expect(validateLesson(lessonWith((l) => (l.steps[1].predict.revealAt = 'sto')))).toEqual([]);
    expect(validateLesson(lessonWith((l) => (l.steps[1].predict.revealAt = 'dziesiec')))).toEqual([
      'krok sto: predict.revealAt „dziesiec” musi wskazywać ten sam albo późniejszy krok',
    ]);
    expect(validateLesson(lessonWith((l) => (l.steps[1].predict.revealAt = 'nie-ma')))).toHaveLength(1);
  });

  it('animate.lead musi być napisem albo funkcją', () => {
    expect(validateLesson(lessonWith((l) => (l.steps.find((s: any) => s.animate).animate.lead = 'Wpuszczamy awatary.')))).toEqual([]);
    expect(validateLesson(lessonWith((l) => (l.steps.find((s: any) => s.animate).animate.lead = 7)))).toHaveLength(1);
  });
});

describe('dodane po części 0', () => {
  it('panel: placement corner-left i bottom są dozwolone', () => {
    expect(validateScene(sceneWith((s) => (s.overlays[0].placement = 'corner-left')))).toEqual([]);
    expect(validateScene(sceneWith((s) => (s.overlays[0].placement = 'bottom')))).toEqual([]);
    expect(validateScene(sceneWith((s) => (s.overlays[0].placement = 'left')))[0]).toMatch(/placement musi być/);
  });

  it('zadanie liczbowe ze sceną (demo): scena sprawdzana jak w predykcji', () => {
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z1').demo = l.sandbox)))).toEqual([]);
    expect(validateLesson(lessonWith((l) => (task(l, 'mini-z1').demo = { ...l.sandbox, view: undefined })))).toEqual([
      'zadanie mini-z1, scena: brak funkcji view',
    ]);
  });
});

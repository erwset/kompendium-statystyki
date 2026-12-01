/**
 * Lekcja 0.3 — pułapki („kiedy to kłamie"), każda z pokazem na płaskiej scenie:
 *   1. „mam 2 000 obserwacji"  — liczba wierszy zależy od odstępu zapisu, graczy jest 6,
 *   2. „złączenie nic nie psuje" — złączenie sesji ze zdarzeniami powiela długość sesji,
 *   3. „brak wiersza to brak danych" — sesje bez błędu nie mają wiersza w tabeli błędów.
 * Wszystkie pokazy biorą świat ze strumienia kroków (ten sam ruch co w lekcji).
 */
import { fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { BlockItem, CameraSpec, Demo, LabelItem, LiveFormula, Readout, SceneSpec, Trap } from '../../engine/types';
import { INTERVAL, SANDBOX_INTERVALS, STREAM_WORLD, USERS, drawWorld, sessionRows, totals, userRows, type World } from './model';
import { everyText, graczy, sessionName, sesji, userName, wierszy } from './scene';

const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 14.6, viewWidth: 22.5 };
const LEFT = -11;
const BX0 = -9.4;
const BW = 18.8;
const share = (a: number, b: number): number => (b > 0 ? a / b : NaN);
const r1 = (x: number): number => Math.round(x * 10) / 10;

/** Pasek 100% z częścią pomarańczową z lewej. */
function shareBar(key: string, y: number, a: number, all: number, tagA: string): BlockItem[] {
  if (all <= 0) return [];
  const wa = (a / all) * BW;
  const out: BlockItem[] = [];
  if (a > 0) out.push({ key: `${key}-a`, pos: [BX0 + wa / 2, y, 0], size: [wa, 0.7, 0.2], color: 'orange', tags: [tagA] });
  if (a < all) out.push({ key: `${key}-b`, pos: [BX0 + wa + (BW - wa) / 2, y, 0], size: [BW - wa, 0.7, 0.2], color: 'blue' });
  return out;
}

function barTitles(key: string, y: number, title: string, value: string, tags: string[] = []): LabelItem[] {
  return [
    { key: `${key}-t`, pos: [BX0 - 0.1, y + 0.8, 0.3], text: title, style: 'title', anchor: 'left', tags },
    { key: `${key}-v`, pos: [BX0 + BW + 0.1, y + 0.8, 0.3], text: value, style: 'value', color: 'orange', anchor: 'right', tags },
  ];
}

// ───────────────────────────── 1. „mam 2 000 obserwacji” ─────────────────────────────

interface RowsState {
  world: World;
  interval: number;
}

const ROWS_MAX_W = 12.6;
const rowsY = (u: number): number => 5.2 - u * 1.0;

const rowsDemo: Demo<RowsState> = {
  params: [{ id: 'odstep', label: 'Odstęp zapisu próbek', kind: 'slider', default: INTERVAL, values: [...SANDBOX_INTERVALS], format: (v) => `${fmtInt(v)} s` }],
  intro: 'Ten sam ruch tych samych graczy. Suwak zmienia tylko to, jak często gra zapisuje pozycję. Słupki u góry: wiersze tabeli próbek od każdego gracza; paski na dole: odsetek próbek w Arenie i odsetek graczy w Arenie.',
  init(env) {
    const v = env.params.odstep;
    return { world: drawWorld(env.rng(STREAM_WORLD)), interval: typeof v === 'number' && SANDBOX_INTERVALS.includes(v) ? v : INTERVAL };
  },
  view(s): SceneSpec {
    const t = totals(s.world, s.interval);
    const rows = userRows(s.world, s.interval);
    const most = Math.max(...userRows(s.world, SANDBOX_INTERVALS[0]).map((g) => g.samples));
    const bars: BlockItem[] = rows.map((g) => {
      const wdt = Math.max(0.03, (g.samples / most) * ROWS_MAX_W);
      return { key: `u${g.key}`, pos: [BX0 + wdt / 2, rowsY(g.key), 0], size: [wdt, 0.6, 0.2], color: 'blue', tags: ['wiersze'], info: `${userName(g.key)}: ${wierszy(g.samples)}` };
    });
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [LEFT, 6.6, 0.3], text: `zapis ${everyText(s.interval)}: ${wierszy(t.samples)} od ${graczy(t.users)}`, style: 'title', anchor: 'left' },
      ...rows.flatMap((g) => [
        { key: `n${g.key}`, pos: [LEFT, rowsY(g.key), 0.3] as [number, number, number], text: userName(g.key), style: 'value' as const, anchor: 'left' as const },
        { key: `w${g.key}`, pos: [BX0 + Math.max(0.03, (g.samples / most) * ROWS_MAX_W) + 0.15, rowsY(g.key), 0.3] as [number, number, number], text: fmtInt(g.samples), style: 'muted' as const, anchor: 'left' as const, tags: ['wiersze'] },
      ]),
      ...barTitles('probki', -2.6, `próbki w Arenie: ${fmtInt(t.arenaSamples)} z ${fmtInt(t.samples)}`, fmtPct(share(t.arenaSamples, t.samples)), ['arena']),
      ...barTitles('gracze', -5.4, `gracze w Arenie: ${fmtInt(t.arenaUsers)} z ${fmtInt(t.users)}`, fmtPct(share(t.arenaUsers, t.users)), ['gracze-arena']),
    ];
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'wiersze', shape: 'box', items: bars },
        { kind: 'blocks', id: 'paski', shape: 'box', items: [...shareBar('probki', -2.6, t.arenaSamples, t.samples, 'arena'), ...shareBar('gracze', -5.4, t.arenaUsers, t.users, 'gracze-arena')] },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: 'Słupek gracza: ile wierszy tabeli próbek od niego pochodzi (podziałka stała, ustawiona przy zapisie co sekundę). Paski: pomarańczowa część to Arena.',
    };
  },
  readouts(s): Readout[] {
    const t = totals(s.world, s.interval);
    return [
      { label: 'wierszy w tabeli próbek', text: fmtInt(t.samples), value: t.samples, tag: 'wiersze' },
      { label: 'graczy', text: fmtInt(t.users), value: t.users },
      { label: 'odsetek próbek w Arenie', text: fmtPct(share(t.arenaSamples, t.samples)), value: share(t.arenaSamples, t.samples), tag: 'arena' },
      { label: 'odsetek graczy w Arenie', text: fmtPct(share(t.arenaUsers, t.users)), value: share(t.arenaUsers, t.users), tag: 'gracze-arena', strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const sec = s.world.sessions.reduce((a, x) => a + x.dur, 0);
    const t = totals(s.world, s.interval);
    return [
      {
        result: { label: 'wiersze tabeli próbek (z dzielenia)', value: r1(sec / s.interval), text: fmtNum(r1(sec / s.interval), 1), tag: 'wiersze' },
        expr: [{ label: 'łączny czas sesji (s)', value: sec, text: fmtInt(sec) }, '/', { label: 'odstęp zapisu (s)', value: s.interval, text: fmtInt(s.interval) }],
        note: `Tabela ma ${wierszy(t.samples)} (każda sesja zaczyna się próbką w chwili 0). Graczy jest ${fmtInt(t.users)} przy każdym ustawieniu suwaka.`,
      },
    ];
  },
};

// ───────────────────────────── 2. „złączenie nic nie psuje” ─────────────────────────────

type JoinMode = 'sesje' | 'zlaczone' | 'najpierw';
const JOIN_MODES: readonly JoinMode[] = ['sesje', 'zlaczone', 'najpierw'];

interface JoinState {
  world: World;
  mode: JoinMode;
}

/** Wiersze wyniku zapytania: (numer sesji, długość w minutach, czy to powtórzona kopia). */
export function joinRows(w: World, mode: JoinMode): Array<{ id: number; min: number; copy: boolean }> {
  const rows = sessionRows(w, INTERVAL);
  if (mode !== 'zlaczone') return rows.map((r) => ({ id: r.id, min: r.durMin, copy: false }));
  return rows.flatMap((r) => Array.from({ length: r.events }, (_, k) => ({ id: r.id, min: r.durMin, copy: k > 0 })));
}

const JOIN_SQL: Record<JoinMode, string> = {
  sesje: 'SELECT SUM(dlugosc_min) FROM sesje',
  zlaczone: 'SELECT SUM(s.dlugosc_min) FROM sesje s JOIN zdarzenia z USING (sesja)',
  najpierw: 'najpierw zdarzenia zwinięte do sesji (COUNT), potem złączenie: wiersz na sesję',
};

const joinDemo: Demo<JoinState> = {
  params: [
    {
      id: 'tryb',
      label: 'Zapytanie',
      kind: 'choice',
      default: 'sesje',
      options: [
        { value: 'sesje', label: 'sesje' },
        { value: 'zlaczone', label: 'sesje ⨝ zdarzenia' },
        { value: 'najpierw', label: 'najpierw zwiń, potem złącz' },
      ],
    },
  ],
  intro: 'Górny pasek to wynik zapytania: jeden kawałek = jeden wiersz, długość kawałka = dlugosc_min tego wiersza. Dolny pasek to prawdziwy łączny czas gry. Podziałka jest wspólna i stała.',
  init(env) {
    const v = env.params.tryb;
    return { world: drawWorld(env.rng(STREAM_WORLD)), mode: typeof v === 'string' && (JOIN_MODES as readonly string[]).includes(v) ? (v as JoinMode) : 'sesje' };
  },
  view(s): SceneSpec {
    const rows = joinRows(s.world, s.mode);
    const truth = r1(joinRows(s.world, 'sesje').reduce((a, r) => a + r.min, 0));
    const biggest = joinRows(s.world, 'zlaczone').reduce((a, r) => a + r.min, 0);
    const scale = BW / Math.max(biggest, truth);
    const sumMin = r1(rows.reduce((a, r) => a + r.min, 0));
    let x = BX0;
    const segs: BlockItem[] = rows.map((r, k) => {
      const wdt = r.min * scale;
      const item: BlockItem = {
        key: `r${k}`,
        pos: [x + wdt / 2, 2.2, 0],
        size: [wdt, 1, 0.2],
        color: r.copy ? (r.id % 2 ? 'orange' : 'orangeSoft') : r.id % 2 ? 'blue' : 'blueSoft',
        tags: [r.copy ? 'kopie' : 'oryginaly'],
        info: `${sessionName(r.id)}: ${fmtNum(r.min, 1)} min${r.copy ? ' (kopia tego samego wiersza)' : ''}`,
      };
      x += wdt;
      return item;
    });
    const tw = truth * scale;
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [LEFT, 6.4, 0.3], text: `wynik zapytania: ${wierszy(rows.length)}`, style: 'title', anchor: 'left' },
      { key: 'sql', pos: [LEFT, 5.2, 0.3], text: JOIN_SQL[s.mode], style: 'muted', anchor: 'left' },
      ...barTitles('wynik', 2.2, 'SUM(dlugosc_min)', `${fmtNum(sumMin, 1)} min`, ['kopie']),
      ...barTitles('prawda', -2.6, 'prawdziwy łączny czas gry', `${fmtNum(truth, 1)} min`, ['oryginaly']),
    ];
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'wiersze', shape: 'box', items: segs },
        { kind: 'blocks', id: 'paski', shape: 'box', items: [{ key: 'prawda', pos: [BX0 + tw / 2, -2.6, 0], size: [tw, 1, 0.2], color: 'neutral', tags: ['oryginaly'], info: `${sesji(joinRows(s.world, 'sesje').length)}: ${fmtNum(truth, 1)} min` }] },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: s.mode === 'zlaczone' ? 'Pomarańczowe kawałki to kopie wiersza sesji, które dołożyło złączenie: każda sesja pojawia się tyle razy, ile ma zdarzeń.' : 'Każda sesja jest w wyniku raz — suma zgadza się z prawdziwym łącznym czasem.',
    };
  },
  readouts(s): Readout[] {
    const rows = joinRows(s.world, s.mode);
    const sumMin = r1(rows.reduce((a, r) => a + r.min, 0));
    const truth = r1(joinRows(s.world, 'sesje').reduce((a, r) => a + r.min, 0));
    return [
      { label: 'wierszy w wyniku', text: fmtInt(rows.length), value: rows.length },
      { label: 'SUM(dlugosc_min)', text: `${fmtNum(sumMin, 1)} min`, value: sumMin, tag: 'kopie', strong: true },
      { label: 'prawdziwy łączny czas gry', text: `${fmtNum(truth, 1)} min`, value: truth, tag: 'oryginaly' },
    ];
  },
  formulas(s): LiveFormula[] {
    const rows = joinRows(s.world, s.mode);
    const sumMin = r1(rows.reduce((a, r) => a + r.min, 0));
    const truth = r1(joinRows(s.world, 'sesje').reduce((a, r) => a + r.min, 0));
    const v = sumMin / truth;
    return [
      {
        result: { label: 'ile razy za dużo', value: v, text: fmtNum(v, 1), tag: 'kopie' },
        expr: [{ label: 'SUM(dlugosc_min) z zapytania', value: sumMin, text: fmtNum(sumMin, 1), tag: 'kopie' }, '/', { label: 'prawdziwy łączny czas', value: truth, text: fmtNum(truth, 1), tag: 'oryginaly' }],
        note: s.mode === 'zlaczone' ? `Złączenie powtarza wiersz sesji przy każdym jej zdarzeniu, więc wynik to suma (długość sesji × liczba jej zdarzeń) — ${krotnie(v)} więcej niż prawda.` : 'Jeden wiersz na sesję: nic się nie powiela.',
      },
    ];
  },
};

// ───────────────────────────── 3. „brak wiersza to brak danych” ─────────────────────────────

type GapMode = 'obecne' | 'wszystkie';

interface GapState {
  world: World;
  mode: GapMode;
}

const GAP = { x0: -10.2, dx: 15.4 / 17, base: -4.3, pitch: 0.55, size: 0.48, maxStack: 18 };

function gapNumbers(s: GapState): { errors: number; present: number; all: number; den: number; mean: number } {
  const rows = sessionRows(s.world, INTERVAL);
  const errors = rows.reduce((a, r) => a + r.errors, 0);
  const present = rows.filter((r) => r.errors > 0).length;
  const den = s.mode === 'obecne' ? present : rows.length;
  return { errors, present, all: rows.length, den, mean: share(errors, den) };
}

const gapDemo: Demo<GapState> = {
  params: [
    {
      id: 'tryb',
      label: 'Mianownik średniej',
      kind: 'choice',
      default: 'obecne',
      options: [
        { value: 'obecne', label: 'tylko sesje obecne w tabeli błędów' },
        { value: 'wszystkie', label: 'wszystkie sesje (brak = 0)' },
      ],
    },
  ],
  intro: 'Każda kolumna to jedna sesja, każdy kwadrat — jeden błąd z tabeli zdarzeń. Sesje bez błędu nie mają w tej tabeli żadnego wiersza. Przełącz mianownik i patrz na linię średniej.',
  init(env) {
    return { world: drawWorld(env.rng(STREAM_WORLD)), mode: env.params.tryb === 'wszystkie' ? 'wszystkie' : 'obecne' };
  },
  view(s): SceneSpec {
    const rows = sessionRows(s.world, INTERVAL);
    const g = gapNumbers(s);
    const squares: BlockItem[] = [];
    const zeros: BlockItem[] = [];
    rows.forEach((r, i) => {
      const x = GAP.x0 + i * GAP.dx;
      for (let k = 0; k < Math.min(r.errors, GAP.maxStack); k++) {
        squares.push({ key: `q${r.id}-${k}`, pos: [x, GAP.base + GAP.pitch / 2 + k * GAP.pitch, 0], size: [GAP.size, GAP.size, 0.2], color: 'orange', tags: ['bledy'], info: `${sessionName(r.id)}: błąd ${fmtInt(k + 1)} z ${fmtInt(r.errors)}` });
      }
      if (r.errors === 0) {
        const counted = s.mode === 'wszystkie';
        zeros.push({ key: `z${r.id}`, pos: [x, GAP.base - 0.12, 0.1], size: [GAP.size, 0.16, 0.2], color: counted ? 'accent' : 'muted', opacity: counted ? 1 : 0.35, glow: counted, tags: ['zera'], info: `${sessionName(r.id)}: brak błędów — ${counted ? 'liczy się jako 0' : 'nie ma jej w tabeli błędów'}` });
      }
    });
    const lineY = Number.isFinite(g.mean) ? GAP.base + g.mean * GAP.pitch : GAP.base;
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [LEFT, 6.6, 0.3], text: `${fmtInt(g.present)} z ${sesji(g.all)} ma choć jeden błąd`, style: 'title', anchor: 'left' },
      { key: 'srednia', pos: [GAP.x0 + 17 * GAP.dx + 0.5, lineY, 0.3], text: `średnia: ${Number.isFinite(g.mean) ? fmtNum(g.mean, 1) : '—'}`, style: 'value', color: 'accent', anchor: 'left', tags: ['srednia'] },
      { key: 'podstawa', pos: [LEFT, GAP.base - 0.9, 0.3], text: s.mode === 'wszystkie' ? 'kreski z lampką: sesje bez błędu liczone jako 0' : 'przygaszone kreski: sesje bez błędu, pominięte', style: 'muted', anchor: 'left', tags: ['zera'] },
    ];
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'bledy', shape: 'box', items: squares },
        { kind: 'blocks', id: 'zera', shape: 'box', items: zeros },
        {
          kind: 'lines',
          id: 'linia',
          series: [
            {
              key: 'srednia',
              points: [
                [GAP.x0 - 0.5, lineY, 0.3],
                [GAP.x0 + 17 * GAP.dx + 0.4, lineY, 0.3],
              ],
              color: 'accent',
              width: 2.5,
              dashed: true,
              tags: ['srednia'],
            },
          ],
        },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: 'Kolumna = sesja, kwadrat = błąd. Przerywana linia: średnia liczba błędów na sesję przy wybranym mianowniku.',
    };
  },
  readouts(s): Readout[] {
    const g = gapNumbers(s);
    return [
      { label: 'wszystkie błędy', text: fmtInt(g.errors), value: g.errors, tag: 'bledy' },
      { label: 'sesje w mianowniku', text: fmtInt(g.den), value: g.den },
      Number.isFinite(g.mean)
        ? { label: 'średnio błędów na sesję', text: fmtNum(g.mean, 1), value: r1(g.mean), tag: 'srednia', strong: true }
        : { label: 'średnio błędów na sesję', text: '— (żadna sesja nie ma błędu)', strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const g = gapNumbers(s);
    if (g.den === 0) return [];
    return [
      {
        result: { label: 'średnia liczba błędów na sesję', value: g.mean, text: fmtNum(g.mean, 1), tag: 'srednia' },
        expr: [{ label: 'wszystkie błędy', value: g.errors, text: fmtInt(g.errors), tag: 'bledy' }, '/', { label: s.mode === 'obecne' ? 'sesje z choć jednym błędem' : 'wszystkie sesje', value: g.den, text: fmtInt(g.den), tag: s.mode === 'obecne' ? 'bledy' : 'zera' }],
        note: s.mode === 'obecne' ? 'Mianownik pomija sesje bez błędu: nie mają wiersza w tabeli, z której liczymy.' : 'Sesje bez wiersza w tabeli błędów dołączone z zerem — tak, jak robi to LEFT JOIN z IFNULL(bledy, 0).',
      },
    ];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

export const traps: Trap[] = [
  {
    id: 'wiersze-to-obserwacje',
    title: 'Dużo wierszy to dużo obserwacji',
    claim: '„Odsetek liczyłem na tysiącach próbek pozycji, więc jest bardzo dokładny.”',
    body: `Liczbę wierszy tabeli próbek ustawia zapis, nie gracze: ten sam ruch zapisany ${everyText(SANDBOX_INTERVALS[0])} daje mniej więcej ${krotnie(INTERVAL / SANDBOX_INTERVALS[0], 0)} więcej wierszy niż zapis ${everyText(INTERVAL)}. Tymczasem pytanie „jaki odsetek graczy był w Arenie” ma tyle obserwacji, ile jest graczy — tu ${fmtInt(USERS)}. Kolejne próbki z jednej sesji mówią prawie to samo, bo w ciągu ${fmtInt(INTERVAL)} s gracz zwykle nie zmienia strefy.\n\nDuża liczba wierszy nie robi z wyniku pewnego. Jak policzyć, ile informacji naprawdę niosą próbki z jednej sesji, pokaże lekcja 5.8.`,
    watch: `Przesuwaj suwak odstępu zapisu od ${fmtInt(SANDBOX_INTERVALS[0])} s do ${fmtInt(SANDBOX_INTERVALS[SANDBOX_INTERVALS.length - 1])} s. Słupki wierszy i licznik w tytule skaczą, a dolny pasek — odsetek graczy w Arenie — stoi; może się ruszyć dopiero przy bardzo rzadkim zapisie, gdy czyjaś krótka wizyta w Arenie wpadnie między dwie próbki. Górny pasek, odsetek próbek, zmienia się tylko trochę.`,
    demo: rowsDemo,
    fix: { lessonId: '12.1', text: 'pseudoreplikacja: dlaczego próbki z jednej sesji nie są osobnymi obserwacjami' },
  },
  {
    id: 'zlaczenie-powiela',
    title: 'Złączenie powiela wiersze',
    claim: '„Łączny czas gry to po prostu SUM(dlugosc_min) po złączeniu sesji ze zdarzeniami.”',
    body: 'Tabela sesji ma jeden wiersz na sesję, tabela zdarzeń — jeden wiersz na zdarzenie z logu. Złączenie (JOIN) daje wiersz na każdą parę „sesja i jej zdarzenie”, więc wiersz sesji powtarza się tyle razy, ile sesja ma zdarzeń. Długość sesji wchodzi do sumy tyle samo razy. To powielanie wierszy przy złączeniu (join fan-out).\n\nPoprawnie: najpierw zwiń zdarzenia do sesji (jeden wiersz na sesję z liczbą zdarzeń), dopiero potem złącz. Każda tabela w złączeniu powinna mieć ten sam poziom szczegółowości co wynik, który chcesz.',
    watch: 'Przełącz zapytanie na „sesje ⨝ zdarzenia”: liczba wierszy skacze z jednego na sesję do jednego na zdarzenie, a górny pasek wyrasta wielokrotnie dłuższy niż dolny. Pomarańczowe kawałki to kopie. Opcja „najpierw zwiń, potem złącz” wraca do prawdy.',
    demo: joinDemo,
    fix: { lessonId: '12.11', text: 'jakość danych: duplikaty i powielone wiersze' },
  },
  {
    id: 'brak-wiersza',
    title: 'Brak wiersza to nie brak danych',
    claim: '„Średnia liczba błędów na sesję = średnia z tabeli błędów zgrupowanej po sesjach.”',
    body: 'Tabela zdarzeń ma wiersz tylko wtedy, gdy coś się stało. Sesja bez błędu nie ma w niej żadnego wiersza „błąd”, więc po `GROUP BY sesja` w ogóle jej nie ma. Średnia liczona z takiej tabeli dzieli tylko przez sesje z błędem i wychodzi za duża.\n\nBrak wiersza znaczy tu „zero”. Poprawnie: weź listę wszystkich sesji, dołącz do niej liczbę błędów (`LEFT JOIN`) i brakujące wpisz jako 0 (`IFNULL`). Ten sam błąd — liczenie tylko tego, co zostawiło ślad — wraca jako obcięcie danych w lekcji 5.12.',
    watch: 'Przełącz mianownik na „wszystkie sesje”. Przygaszone kreski pod sesjami bez błędu zapalają się — to sesje, które średnia wcześniej pomijała — a linia średniej opada.',
    demo: gapDemo,
    fix: { lessonId: '5.12', text: 'obcięcie danych jako obciążenie doboru' },
  },
];

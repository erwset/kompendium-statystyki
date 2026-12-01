/**
 * Lekcja 1.13 — cztery zadania ze specyfikacji:
 *   1 studium (Taras: trzy średnie i dobór średniej do pytania), 2 manipulacja (ile próbek Ali, żeby średnia po próbkach
 *   zrównała się ze średnią po użytkownikach), 3 liczbowe (trzy serwery, jeden bez sesji), 4 znajdź błąd (raport tygodniowy).
 * Wszystkie liczby ze stałych model.ts.
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, LiveFormula, Readout, Task } from '../../engine/types';
import { CRASH_ZONES, PLAYERS, SERVERS, SESSIONS, STUDY, STUDY_PLAYERS, STUDY_THRESHOLD, WEEK, Z2, Z2_SETTINGS, playersOf, withAla, z2Equal } from './model';
import { CAM_SMALL, SMALL, SMALL_TOP, beamActors, headLines, ms, probek, sesji } from './scene';
import { weekMeans } from './traps';

const sumOf = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

// ───────────────────────────── zadanie 1: studium ─────────────────────────────

const ST_N = sumOf(STUDY.map((x) => x.n));
const ST_SUM = sumOf(STUDY.map((x) => x.n * x.mean));
const ST_P = ST_SUM / ST_N;
const ST_SMEANS = sumOf(STUDY.map((x) => x.mean));
const ST_S = ST_SMEANS / STUDY.length;
const ST_PL = playersOf(STUDY);
const ST_U = sumOf(ST_PL.map((g) => g.mean)) / ST_PL.length;
const dawid = STUDY.filter((x) => x.player === 0);
const ewa = STUDY.filter((x) => x.player === 1);
const ewaSum = sumOf(ewa.map((x) => x.n * x.mean));
const sameN = ewa.every((x) => x.n === ewa[0].n);
const msList = (xs: readonly { mean: number }[]): string => fmtList(xs.map((x) => fmtNum(x.mean)));

const STUDY_HINTS: [string, string, string] = [
  'Każda z trzech średnich to ta sama formuła: suma (waga × wartość) / suma wag. Różnią się tylko wagami.',
  'Wagi: po próbkach — liczba próbek sesji; po sesjach — 1 na sesję; po użytkownikach — 1 na gracza (najpierw średnia każdego gracza).',
  `${fmtInt(ST_SUM)} / ${fmtInt(ST_N)} = ${fmtNum(ST_P, 2)}; ${fmtNum(ST_SMEANS)} / ${fmtInt(STUDY.length)} = ${fmtNum(ST_S, 2)}; ${fmtNum(sumOf(ST_PL.map((g) => g.mean)))} / ${fmtInt(ST_PL.length)} = ${fmtNum(ST_U, 2)}.`,
];

const study: Task = {
  kind: 'studium',
  id: '1.13-z1',
  title: 'Taras: trzy średnie i trzy pytania',
  prompt: 'Policz wszystkie trzy średnie i powiedz, na jakie pytanie odpowiada każda.',
  intro: `Taras, jeden dzień, próbka czasu klatki co sekundę. ${STUDY_PLAYERS[0]}: ${sesji(dawid.length)}, ${probek(dawid[0].n)}, średnio ${ms(dawid[0].mean, 0)}. ${STUDY_PLAYERS[1]}: ${sesji(ewa.length)}${sameN ? ` po ${fmtInt(ewa[0].n)} próbek` : ''}, średnio ${msList(ewa)} ms.`,
  hints: STUDY_HINTS,
  explanation: `Trzy liczby z tych samych danych: ${fmtNum(ST_P, 1)} ms (przeciętna sekunda gry), ${fmtNum(ST_S, 1)} ms (przeciętna sesja) i ${fmtNum(ST_U, 1)} ms (przeciętny gracz). ${STUDY_PLAYERS[0]} gra długo i wolno, więc ciągnie średnią po próbkach w górę; ${STUDY_PLAYERS[1]} gra często i szybko, więc ciągnie w dół średnią po sesjach.`,
  stages: [
    {
      kind: 'liczbowe',
      id: '1.13-z1-probki',
      title: 'Średnia po próbkach',
      prompt: '**Ile wynosi średni czas klatki po próbkach** (każda próbka to jeden głos)?',
      answer: ST_P,
      tolerance: 0.05,
      unit: 'ms',
      answerText: ms(ST_P, 1),
      mistakes: [
        { value: ST_S, message: 'To średnia po sesjach: każda sesja dostała jeden głos. Tu głosują próbki, więc długa sesja waży więcej.' },
        { value: ST_U, message: 'To średnia po graczach: każdy gracz dostał jeden głos. Tu głosują próbki.' },
      ],
      solution: [
        `suma czasów = ${STUDY.map((x) => `${fmtInt(x.n)} × ${fmtNum(x.mean)}`).join(' + ')} = ${fmtInt(ST_SUM)}`,
        `liczba próbek = ${STUDY.map((x) => fmtInt(x.n)).join(' + ')} = ${fmtInt(ST_N)}`,
        `średnia po próbkach = suma czasów / liczba próbek = ${fmtInt(ST_SUM)} / ${fmtInt(ST_N)} = ${fmtNum(ST_P, 2)} ms`,
      ],
      hints: [
        'Suma czasów sesji = liczba próbek × średnia sesji. Zsumuj to po wszystkich sesjach i podziel przez liczbę próbek.',
        `${STUDY_PLAYERS[0]} daje ${fmtInt(dawid[0].n)} × ${fmtNum(dawid[0].mean)} = ${fmtInt(dawid[0].n * dawid[0].mean)} ms, ${STUDY_PLAYERS[1]} razem ${fmtInt(ewaSum)} ms.`,
        `(${fmtInt(dawid[0].n * dawid[0].mean)} + ${fmtInt(ewaSum)}) / ${fmtInt(ST_N)} = ${fmtInt(ST_SUM)} / ${fmtInt(ST_N)} = ${fmtNum(ST_P, 2)} ms.`,
      ],
      explanation: `Próbki ${STUDY_PLAYERS[0]}a to ${fmtPct(dawid[0].n / ST_N)} wszystkich, więc jego ${ms(dawid[0].mean, 0)} waży najwięcej. Odpowiada na pytanie: jaki czas klatki widać w przeciętnej sekundzie gry.`,
      samples: { correct: fmtNum(ST_P, 1), wrong: fmtNum(ST_S, 1) },
    },
    {
      kind: 'liczbowe',
      id: '1.13-z1-sesje',
      title: 'Średnia po sesjach',
      prompt: '**Ile wynosi średni czas klatki po sesjach** (każda sesja to jeden głos)?',
      answer: ST_S,
      tolerance: 0.05,
      unit: 'ms',
      answerText: ms(ST_S, 1),
      mistakes: [
        { value: ST_P, message: 'To średnia po próbkach: długa sesja dostała tyle głosów, ile ma próbek. Tu każda sesja głosuje raz.' },
        { value: ST_U, message: 'To średnia po graczach: najpierw średnia Ewy, potem średnia dwóch graczy. Tu głosują sesje, a Ewa ma ich kilka.' },
      ],
      solution: [`suma średnich sesji = ${STUDY.map((x) => fmtNum(x.mean)).join(' + ')} = ${fmtNum(ST_SMEANS)}`, `średnia po sesjach = ${fmtNum(ST_SMEANS)} / ${fmtInt(STUDY.length)} = ${fmtNum(ST_S, 2)} ms`],
      hints: [
        'Liczba próbek nie ma tu znaczenia: zsumuj średnie sesji i podziel przez liczbę sesji.',
        `Sesji jest ${fmtInt(STUDY.length)}: jedna ${STUDY_PLAYERS[0]}a i ${fmtInt(ewa.length)} Ewy.`,
        `${STUDY.map((x) => fmtNum(x.mean)).join(' + ')} = ${fmtNum(ST_SMEANS)}; ${fmtNum(ST_SMEANS)} / ${fmtInt(STUDY.length)} = ${fmtNum(ST_S, 2)} ms.`,
      ],
      explanation: `Ewa ma ${fmtInt(ewa.length)} z ${fmtInt(STUDY.length)} głosów, więc wynik ciągnie w stronę jej szybkich sesji. Odpowiada na pytanie: jak wygląda typowa sesja w raporcie sesji.`,
      samples: { correct: fmtNum(ST_S, 1), wrong: fmtNum(ST_P, 1) },
    },
    {
      kind: 'liczbowe',
      id: '1.13-z1-gracze',
      title: 'Średnia po użytkownikach',
      prompt: '**Ile wynosi średni czas klatki po użytkownikach** (każdy gracz to jeden głos)?',
      answer: ST_U,
      tolerance: 0.05,
      unit: 'ms',
      answerText: ms(ST_U, 1),
      mistakes: [
        { value: ST_S, message: 'To średnia po sesjach: Ewa dostała tyle głosów, ile ma sesji. Najpierw policz jedną średnią dla każdego gracza.' },
        { value: ST_P, message: 'To średnia po próbkach. Tu każdy gracz głosuje raz, bez względu na liczbę próbek.' },
      ],
      solution: [
        `średnia Ewy = suma czasów jej próbek / liczba jej próbek = ${fmtInt(ewaSum)} / ${fmtInt(ST_PL[1].n)} = ${fmtNum(ST_PL[1].mean, 2)} ms`,
        `średnia po użytkownikach = (${ST_PL.map((g) => fmtNum(g.mean, 2)).join(' + ')}) / ${fmtInt(ST_PL.length)} = ${fmtNum(ST_U, 2)} ms`,
      ],
      hints: [
        'Najpierw jedna liczba na gracza: średnia z wszystkich jego próbek. Potem zwykła średnia graczy.',
        `${STUDY_PLAYERS[0]} ma jedną sesję, więc jego średnia to ${ms(dawid[0].mean, 0)}. Sesje Ewy mają po tyle samo próbek, więc jej średnia to zwykła średnia jej sesji.`,
        `Ewa: (${ewa.map((x) => fmtNum(x.mean)).join(' + ')}) / ${fmtInt(ewa.length)} = ${fmtNum(ST_PL[1].mean, 2)}; gracze: (${ST_PL.map((g) => fmtNum(g.mean, 2)).join(' + ')}) / ${fmtInt(ST_PL.length)} = ${fmtNum(ST_U, 2)} ms.`,
      ],
      explanation: `Każdy gracz liczy się raz: ${STUDY_PLAYERS[0]} ${ms(dawid[0].mean, 0)}, Ewa ${ms(ST_PL[1].mean, 0)}. Odpowiada na pytanie: czy przeciętny gracz ma płynną grę.`,
      samples: { correct: fmtNum(ST_U, 1), wrong: fmtNum(ST_S, 1) },
    },
    {
      kind: 'dobierz-metode',
      id: '1.13-z1-pytania',
      title: 'Która średnia do którego pytania',
      prompt: '**Do każdego pytania dobierz średnią**, która na nie odpowiada.',
      options: [
        { id: 'probki', label: 'po próbkach' },
        { id: 'sesje', label: 'po sesjach' },
        { id: 'gracze', label: 'po użytkownikach' },
      ],
      scenarios: [
        { id: 'a', text: '„Jaki czas klatki widzi gracz przez przeciętną sekundę na Tarasie?”', correct: 'probki', why: 'Przeciętna sekunda: każda sekunda gry (próbka) ma jeden głos.' },
        { id: 'b', text: '„Jaki wynik ma typowa sesja w raporcie sesji?”', correct: 'sesje', why: 'Raport sesji ma wiersz na sesję: każda sesja to jeden głos, bez względu na długość.' },
        { id: 'c', text: '„Czy przeciętny gracz ma płynną grę?”', correct: 'gracze', why: 'Pytanie o gracza: każdy gracz to jeden głos, niezależnie od tego, ile i jak długo gra.' },
        { id: 'd', text: `„Ile łącznie sekund gracze spędzili przy klatce dłuższej niż ${fmtInt(STUDY_THRESHOLD)} ms?”`, correct: 'probki', why: 'Sumy czasu wymagają wag czasu: liczymy sekundy, a każda próbka to jedna sekunda.' },
      ],
      hints: [
        'Zapytaj przy każdym pytaniu: co jest jednym głosem — sekunda gry, sesja czy gracz?',
        'Słowa „sekunda” i „łącznie sekund” wskazują na czas; „sesja” na wiersz raportu sesji; „gracz” na osobę.',
        '(a) po próbkach; (b) po sesjach; (c) po użytkownikach; (d) po próbkach — sumy czasu liczy się z próbek co sekundę.',
      ],
      explanation: 'Wybór średniej to wybór jednostki, która głosuje. Pytanie o czas — próbki co sekundę; o raport sesji — sesje; o ludzi — gracze.',
      samples: { correct: { a: 'probki', b: 'sesje', c: 'gracze', d: 'probki' }, wrong: { a: 'sesje', b: 'sesje', c: 'gracze', d: 'gracze' } },
    },
  ],
};

// ───────────────────────────── zadanie 2: manipulacja ─────────────────────────────

export interface Z2State {
  n: number;
}

const z2Index = (n: number): number => {
  let best = 0;
  Z2_SETTINGS.forEach((v, k) => {
    if (Math.abs(v - n) < Math.abs(Z2_SETTINGS[best] - n)) best = k;
  });
  return best;
};
const z2Means = (n: number): { p: number; u: number } => {
  const ss = withAla(n);
  const pl = playersOf(ss);
  return { p: sumOf(ss.map((x) => x.n * x.mean)) / sumOf(ss.map((x) => x.n)), u: sumOf(pl.map((g) => g.mean)) / pl.length };
};
const ALA = SESSIONS[0];
const REST = SESSIONS.slice(1);
const REST_SUM = sumOf(REST.map((x) => x.n * x.mean));
const REST_N = sumOf(REST.map((x) => x.n));
const U0 = z2Means(ALA.n).u;
/** Rozwiązanie z równania (średnia Ali × n + reszta) / (n + próbki reszty) = średnia po użytkownikach. */
const Z2_ANSWER = (U0 * REST_N - REST_SUM) / (ALA.mean - U0);

const z2Demo: Demo<Z2State> = {
  params: [{ id: 'n', label: `Próbek w sesji ${ALA.id} (${PLAYERS[ALA.player]})`, kind: 'slider', default: ALA.n, min: Z2.min, max: Z2.max, step: Z2.step, format: fmtInt }],
  intro: 'Belka z danymi lekcji, ważenie po próbkach. Suwak zmienia tylko liczbę próbek pierwszej sesji Ali (pomarańczowy klocek). Niski znacznik przy osi: średnia po użytkownikach.',
  init: (env) => ({ n: Z2_SETTINGS[z2Index(typeof env.params.n === 'number' ? env.params.n : ALA.n)] }),
  view(s) {
    const ss = withAla(s.n);
    const m = z2Means(s.n);
    return {
      camera: CAM_SMALL,
      actors: beamActors(
        {
          layout: SMALL,
          domain: [12, 28],
          items: ss.map((x, k) => ({ key: x.id, value: x.mean, weight: x.n, color: k === 0 ? 'orange' : 'blue', label: x.id, tags: [`sesja-${x.id}`], info: `${x.id}: ${PLAYERS[x.player]}, ${probek(x.n)}, ${ms(x.mean, 0)}` })),
          fulcrum: { value: m.p, opacity: 1, text: `po próbkach: ${ms(m.p, 2)}` },
          markers: [{ key: 'uzytkownicy', value: m.u, text: `po użytkownikach: ${ms(m.u, 2)}`, row: 0 }],
          groups: playersOf(ss).map((g) => ({ key: String(g.player), value: g.mean, text: PLAYERS[g.player] })),
          axisTitle: 'czas klatki (ms)',
        },
        headLines([{ key: 'tytul', text: `ważenie po próbkach; ${ALA.id} ma ${probek(s.n)}` }], SMALL_TOP),
      ),
      caption: 'Pole klocka ∝ liczbie próbek. Trójkąt: średnia po próbkach; niski znacznik: średnia po użytkownikach.',
    };
  },
  readouts(s): Readout[] {
    const m = z2Means(s.n);
    return [
      { label: 'średnia po próbkach', text: ms(m.p, 2), value: m.p, strong: true },
      { label: 'średnia po użytkownikach', text: ms(m.u, 2), value: m.u },
    ];
  },
  formulas(s): LiveFormula[] {
    const m = z2Means(s.n);
    return [
      {
        result: { label: 'średnia po próbkach (ms)', value: m.p, text: fmtFixed(m.p, 2) },
        expr: [
          '(',
          { label: `średnia ${ALA.id}`, value: ALA.mean, text: fmtNum(ALA.mean), tag: `sesja-${ALA.id}` },
          '×',
          { label: `próbek w ${ALA.id}`, value: s.n, text: fmtInt(s.n), tag: `sesja-${ALA.id}` },
          '+',
          { label: 'suma czasów pozostałych sesji', value: REST_SUM, text: fmtInt(REST_SUM) },
          ')',
          '/',
          '(',
          { label: `próbek w ${ALA.id}`, value: s.n, text: fmtInt(s.n), tag: `sesja-${ALA.id}` },
          '+',
          { label: 'próbek w pozostałych sesjach', value: REST_N, text: fmtInt(REST_N) },
          ')',
        ],
      },
    ];
  },
};

function z2Status(s: Z2State): { ok: boolean; status: string } {
  const m = z2Means(s.n);
  const head = `Przy ${fmtCountCase(s.n, 'próbce', 'próbkach')} w ${ALA.id}: po próbkach **${ms(m.p, 2)}**, po użytkownikach ${ms(m.u, 2)}`;
  if (z2Equal(s.n)) return { ok: true, status: `${head}. Równe co do joty.` };
  if (m.p > m.u) return { ok: false, status: `${head}. Średnia po próbkach jest wyżej: sesja Ali ma za dużo głosów.` };
  return { ok: false, status: `${head}. Średnia po próbkach jest niżej: sesja Ali ma za mało głosów.` };
}

/** „150 + 150”, „3 × 100”, „300” — próbki sesji jednego gracza. */
function samplesText(ns: number[]): string {
  if (ns.length >= 3 && ns.every((v) => v === ns[0])) return `${fmtInt(ns.length)} × ${fmtInt(ns[0])}`;
  return ns.map(fmtInt).join(' + ');
}
const LAST_P = PLAYERS.length - 1;
const LAST_N = SESSIONS.filter((x) => x.player === LAST_P).reduce((a, x) => a + x.n, 0);
const LAST_SESSION_N = SESSIONS.filter((x) => x.player === LAST_P).slice(-1)[0].n;
/** Numer kroku „Średnia ze średnich grup”. */
export const STEP_GROUPS_NO = 7;

const manipulation: Task = {
  kind: 'manipulacja',
  id: '1.13-z2',
  title: 'Kiedy dwie średnie się spotykają',
  prompt: 'Belka z danymi lekcji w trybie „po próbkach”. **Ustaw liczbę próbek pierwszej sesji Ali tak, żeby średnia po próbkach równała się średniej po użytkownikach.**',
  demo: z2Demo,
  hints: [
    'Średnia po użytkownikach nie zależy od liczby próbek Ali: Ala ma zawsze jeden głos i tę samą średnią. Ruszasz tylko średnią po próbkach.',
    `Zapisz średnią po próbkach z n próbkami Ali: (${fmtNum(ALA.mean)} × n + ${fmtInt(REST_SUM)}) / (n + ${fmtInt(REST_N)}), gdzie ${fmtInt(REST_SUM)} ms to suma czasów pięciu pozostałych sesji, a ${fmtInt(REST_N)} — ich próbki. Przyrównaj to do ${fmtNum(U0)}.`,
    `(${fmtNum(ALA.mean)} × n + ${fmtInt(REST_SUM)}) / (n + ${fmtInt(REST_N)}) = ${fmtNum(U0)}, więc ${fmtNum(ALA.mean)} × n + ${fmtInt(REST_SUM)} = ${fmtNum(U0)} × n + ${fmtInt(U0 * REST_N)}, czyli ${fmtNum(ALA.mean - U0)} × n = ${fmtInt(U0 * REST_N - REST_SUM)} i n = ${fmtInt(Z2_ANSWER)}. Sprawdzenie: (${fmtInt(ALA.mean * Z2_ANSWER)} + ${fmtInt(REST_SUM)}) / ${fmtInt(Z2_ANSWER + REST_N)} = ${fmtNum(z2Means(Z2_ANSWER).p, 2)}.`,
  ],
  explanation: `Przy ${fmtCountCase(Z2_ANSWER, 'próbce', 'próbkach')} Ali każdy gracz ma po ${fmtInt(Z2_ANSWER)} próbek: ${fmtList(PLAYERS.map((name, p) => `${name} ${samplesText(p === 0 ? [Z2_ANSWER] : SESSIONS.filter((x) => x.player === p).map((x) => x.n))}`))}. Ważenie po próbkach daje wtedy każdemu graczowi ten sam udział, po 1/${fmtInt(PLAYERS.length)}. To dokładnie wagi średniej po użytkownikach, więc obie średnie muszą wyjść tak samo. To warunek z kroku ${fmtInt(STEP_GROUPS_NO)}: średnia średnich grup równa się średniej całości, gdy grupy mają po tyle samo próbek. Pytania dalej są różne: wystarczy, że ${PLAYERS[LAST_P]} zagra jeszcze jedną sesję (${fmtInt(LAST_N + LAST_SESSION_N)} próbek wobec ${fmtInt(Z2_ANSWER)}), a średnie znów się rozjadą. Przy ${fmtCountCase(ALA.n, 'próbce', 'próbkach')} (stan wyjściowy) średnia po próbkach to ${ms(z2Means(ALA.n).p, 2)}.`,
  check: (state) => z2Status(state as Z2State),
  samples: { correct: { n: Z2_ANSWER }, wrong: { n: ALA.n } },
};

// ───────────────────────────── zadanie 3: trzy serwery ─────────────────────────────

const SV = SERVERS.filter((x) => x.n > 0);
const SV_SUM = sumOf(SV.map((x) => x.n * x.ms));
const SV_N = sumOf(SV.map((x) => x.n));
const SV_ANSWER = SV_SUM / SV_N;
const SV_PLAIN = sumOf(SV.map((x) => x.ms)) / SV.length;
const SV_ZERO = sumOf(SERVERS.map((x) => x.ms)) / SERVERS.length;
const EMPTY = SERVERS.find((x) => x.n === 0)!;

const servers: Task = {
  kind: 'liczbowe',
  id: '1.13-z3',
  title: 'Trzy serwery, jeden pusty',
  prompt: `Pulpit pokazuje średni czas klatki na trzech serwerach. ${SERVERS.map((x) => (x.n > 0 ? `Serwer ${x.name}: ${sesji(x.n)}, średnio ${ms(x.ms, 0)}.` : `Serwer ${x.name}: ${sesji(x.n)} przez awarię, pulpit pokazuje „—”.`)).join(' ')}\n\n**Ile wynosi średni czas klatki wszystkich sesji?**`,
  answer: SV_ANSWER,
  tolerance: 0.05,
  unit: 'ms',
  answerText: ms(SV_ANSWER, 1),
  mistakes: [
    { value: SV_PLAIN, message: 'To zwykła średnia średnich serwerów. Serwery mają różną liczbę sesji, więc ich średnie trzeba ważyć liczbami sesji.' },
    { value: SV_ZERO, message: `Serwer ${EMPTY.name} nie ma żadnej sesji, więc nie ma średniej. Kreska na pulpicie to brak danych, a nie zero — nie wolno jej wliczać.` },
  ],
  solution: [
    `czasy serwerów: ${SV.map((x) => `${x.name}: ${fmtInt(x.n)} × ${fmtNum(x.ms)} = ${fmtInt(x.n * x.ms)}`).join('; ')}`,
    `suma czasów = ${SV.map((x) => fmtInt(x.n * x.ms)).join(' + ')} = ${fmtInt(SV_SUM)}`,
    `liczba sesji = ${SV.map((x) => fmtInt(x.n)).join(' + ')} = ${fmtInt(SV_N)}`,
    `średnia = ${fmtInt(SV_SUM)} / ${fmtInt(SV_N)} = ${fmtNum(SV_ANSWER, 2)} ms`,
  ],
  hints: [
    'Wagi = liczby sesji. Serwer bez sesji nie ma ani wagi, ani średniej.',
    `Suma czasów: ${SV.map((x) => fmtInt(x.n * x.ms)).join(' + ')} = ${fmtInt(SV_SUM)} ms.`,
    `${SV.map((x) => `${fmtInt(x.n)} × ${fmtNum(x.ms)}`).join(' + ')} = ${fmtInt(SV_SUM)}; ${fmtInt(SV_SUM)} / ${fmtInt(SV_N)} = ${fmtNum(SV_ANSWER, 2)} ms.`,
  ],
  explanation: `Serwer ${SV[0].name} ma ${fmtPct(SV[0].n / SV_N)} sesji, więc jego ${ms(SV[0].ms, 0)} prawie wyznacza wynik. Pusty serwer ${EMPTY.name} nie wnosi nic: „—” to brak liczby, a nie zero milisekund.`,
  samples: { correct: fmtNum(SV_ANSWER, 1), wrong: fmtNum(SV_PLAIN, 1) },
};

// ───────────────────────────── zadanie 4: znajdź błąd ─────────────────────────────

const W0 = weekMeans(WEEK.weekendSessions);
const CZ_CRASH = CRASH_ZONES.map((z) => Math.round(z.n * z.rate));
const CZ_N = sumOf(CRASH_ZONES.map((z) => z.n));
const CZ_ALL = sumOf(CZ_CRASH) / CZ_N;
const CZ_PLAIN = sumOf(CRASH_ZONES.map((z) => z.rate)) / CRASH_ZONES.length;
const LESSON_U = (() => {
  const pl = playersOf(SESSIONS);
  return sumOf(pl.map((g) => g.mean)) / pl.length;
})();

const findError: Task = {
  kind: 'znajdz-blad',
  id: '1.13-z4',
  title: 'Raport tygodniowy dla Areny',
  prompt: 'Analityk napisał raport tygodniowy. **Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
  context: `Tydzień w Arenie: dni robocze po ${sesji(WEEK.workSessions)}, dni weekendu po ${sesji(WEEK.weekendSessions)}. Awarie w strefach: Hol ${sesji(CRASH_ZONES[0].n)}, Arena ${sesji(CRASH_ZONES[1].n)}. Telemetria zapisuje próbkę czasu klatki co sekundę.`,
  segments: [
    { id: 's1', text: `Średni czas klatki z siedmiu średnich dziennych: ${ms(W0.days, 1)}.`, isError: true, why: `Dni mają różny ruch, więc średnie dzienne trzeba ważyć liczbami sesji: wychodzi ${ms(W0.all, 2)}, a nie ${ms(W0.days, 2)}, w raporcie zaokrąglone do ${ms(W0.days, 1)} (pierwsza pułapka).` },
    {
      id: 's2',
      text: `Średni odsetek awarii stref (${CRASH_ZONES.map((z) => `${z.name} ${fmtPct(z.rate)}`).join(', ')}) to ${fmtPct(CZ_PLAIN, 1)}.`,
      isError: true,
      why: `Bez wag. Przy ${fmtCountCase(CRASH_ZONES[0].n, 'sesji', 'sesjach')} w Holu i ${fmtCountCase(CRASH_ZONES[1].n, 'sesji', 'sesjach')} w Arenie odsetek całości to (${CZ_CRASH.map((c) => fmtInt(c)).join(' + ')}) / ${fmtInt(CZ_N)} = ${fmtPct(CZ_ALL, 1)}.`,
    },
    { id: 's3', text: `Przeciętny gracz miał ${ms(LESSON_U, 0)} (średnia po graczach).`, isError: false, why: 'Dobrze: pytanie o gracza i średnia, w której każdy gracz ma jeden głos.' },
    { id: 's4', text: `Łączny czas gry z klatką dłuższą niż ${ms(SESSIONS[0].mean, 0)} policzyłem z próbek co sekundę.`, isError: false, why: 'Dobrze: przy próbce co sekundę każda próbka to sekunda gry, więc liczba próbek to czas.' },
  ],
  correctReasoning: `Każda średnia średnich potrzebuje wag zgodnych z pytaniem. Średnia tygodnia z dni ważonych sesjami: ${ms(W0.all, 2)}. Odsetek awarii całości: ${fmtPct(CZ_ALL, 1)}. Średnia po graczach i czas z próbek co sekundę są policzone dobrze.`,
  hints: [
    'Przy każdej średniej średnich sprawdź, czy grupy (dni, strefy) mają tyle samo sesji.',
    `Policz odsetek awarii całości z liczb sesji: awarie w Holu i w Arenie razem, podzielone przez ${fmtInt(CZ_N)} sesji.`,
    `Błędne są fragmenty pierwszy i drugi. Pierwszy: dni ważone sesjami dają ${ms(W0.all, 2)}. Drugi: (${CZ_CRASH.map((c) => fmtInt(c)).join(' + ')}) / ${fmtInt(CZ_N)} = ${fmtPct(CZ_ALL, 1)}, a nie ${fmtPct(CZ_PLAIN, 1)}. Trzeci i czwarty są dobre: pytanie o gracza — wagi graczy; czas — próbki co sekundę.`,
  ],
  explanation: 'Dwa razy ten sam błąd: uśrednione gotowe średnie (dni, stref) bez wag. Odsetek też jest średnią, więc dotyczy go to samo ważenie.',
  samples: { correct: ['s1', 's2'], wrong: ['s1'] },
};

export const tasks: Task[] = [study, manipulation, servers, findError];

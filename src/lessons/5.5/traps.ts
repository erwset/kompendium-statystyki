/**
 * Lekcja 5.5 — pułapki:
 *   1. „Mniej niż 5%, więc sampler gubi dane” — 30 kolejnych dni zdrowego samplera na tle pasów ±1 i ±2 rozrzuty.
 *   2. Ta sama sól do dwóch celów — próba 5% i grupa testowa nowego buildu z jednego skrótu użytkownika.
 *   3. `user_id % 100 < 5` zamiast skrótu — po migracji numeracji nowi użytkownicy mają inne końcówki.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, Color, Demo, Env, LabelItem, LineSeries, SceneSpec, Trap } from '../../engine/types';
import { hashBucket } from '../../stats/generators';
import {
  N_SESSIONS,
  N_USERS,
  RATE,
  SALT,
  STREAM_TRAP_DAYS,
  TRAP1_DAYS,
  TRAP2_OTHER_SALT,
  TRAP2_TEST_SHARE,
  TRAP3,
  YESTERDAY,
  expected,
  hashNumbers,
  sdCount,
  shown,
  simulateDays,
  tailBeyond,
} from './model';
import { CAM_TRAP, dni, label, uzytk } from './scene';

const E = expected(N_SESSIONS, RATE);
const SD = shown(sdCount(N_SESSIONS, RATE), 1);
/** Szansa dnia poza ±1 i ±2 rozrzuty (rachunek dokładny: odległość co najmniej najbliższa liczba całkowita powyżej). */
const OUT1 = tailBeyond(N_SESSIONS, RATE, Math.ceil(SD));
const OUT2 = tailBeyond(N_SESSIONS, RATE, Math.ceil(2 * SD));

// ───────────────────────────── 1. zdrowy sampler przez 30 dni ─────────────────────────────

interface DaysState {
  days: Int32Array;
}

const outside = (days: ArrayLike<number>, k: number): number => {
  let c = 0;
  for (let i = 0; i < days.length; i++) if (Math.abs(days[i] - E) > k * SD) c++;
  return c;
};

/** Gdy któryś dzień leży dalej niż 3 typowe rozrzuty — zdanie z liczb (zdrowy sampler też tak potrafi, ale rzadko). */
export const FAR_SD = 3;
export function farDayText(days: ArrayLike<number>): string {
  let worst = -1;
  let dist = 0;
  for (let i = 0; i < days.length; i++) {
    const d = Math.abs(days[i] - E) / SD;
    if (d > dist) {
      dist = d;
      worst = i;
    }
  }
  if (worst < 0 || dist <= FAR_SD) return '';
  const tail = tailBeyond(N_SESSIONS, RATE, Math.abs(days[worst] - E));
  return ` Dzień z wynikiem ${fmtInt(days[worst])} leży ${fmtFixed(dist, 1)} typowego rozrzutu od ${fmtInt(E)}. Zdrowy sampler daje dzień co najmniej tak daleko średnio raz na ${fmtInt(Math.round(1 / tail))} dni, ale się zdarza. Dlatego wynik daleko poza pasem to sygnał do sprawdzenia samplera, a nie dowód awarii.`;
}

const T1 = { x0: -10.4, x1: 7.6, yMid: -0.4, scale: 1.45 / SD };

function daysView(s: DaysState): SceneSpec {
  const y = (v: number): number => T1.yMid + (v - E) * T1.scale;
  const x = (d: number): number => T1.x0 + ((d + 0.5) / TRAP1_DAYS) * (T1.x1 - T1.x0);
  const hline = (key: string, v: number, color: Color, dashed: boolean, tags: string[]): LineSeries => ({ key, points: [[T1.x0, y(v), 0], [T1.x1, y(v), 0]], color, width: dashed ? 2 : 1.5, dashed, tags });
  const dots: BlockItem[] = Array.from(s.days, (v, d) => {
    const far = Math.abs(v - E) > 2 * SD;
    return { key: d, pos: [x(d), y(v), 0.2], size: 0.32, color: 'orange', glow: far, tags: far ? ['dzien', 'poza2'] : Math.abs(v - E) > SD ? ['dzien', 'poza1'] : ['dzien'], info: `dzień ${fmtInt(d + 1)}: ${fmtInt(v)}` };
  });
  const labels: LabelItem[] = [
    label('t', [T1.x0, 6.6, 0], `${dni(TRAP1_DAYS)} zdrowego samplera (szansa ${fmtPct(RATE)})`, { style: 'title', anchor: 'left', keepLit: true }),
    label('e', [T1.x1 + 0.15, y(E), 0], fmtInt(E), { style: 'muted', anchor: 'left' }),
    label('p1', [T1.x1 + 0.15, y(E + SD), 0], `+1 rozrzut`, { style: 'muted', anchor: 'left' }),
    label('p2', [T1.x1 + 0.15, y(E + 2 * SD), 0], `+2 rozrzuty`, { style: 'muted', anchor: 'left' }),
    label('m1', [T1.x1 + 0.15, y(E - SD), 0], `−1 rozrzut`, { style: 'muted', anchor: 'left' }),
    label('m2', [T1.x1 + 0.15, y(E - 2 * SD), 0], `−2 rozrzuty`, { style: 'muted', anchor: 'left' }),
    label('os', [T1.x0, -6.6, 0], 'kolejne dni →', { style: 'muted', anchor: 'left' }),
  ];
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'pas2', center: [(T1.x0 + T1.x1) / 2, T1.yMid, -0.3], size: [T1.x1 - T1.x0, 4 * SD * T1.scale], normal: 'z', color: 'accent', opacity: 0.1 },
    { kind: 'plane', id: 'pas1', center: [(T1.x0 + T1.x1) / 2, T1.yMid, -0.2], size: [T1.x1 - T1.x0, 2 * SD * T1.scale], normal: 'z', color: 'accent', opacity: 0.18 },
    { kind: 'lines', id: 'linie', series: [hline('e', E, 'ink', true, ['oczekiwana'])] },
    { kind: 'blocks', id: 'dni', shape: 'sphere', items: dots, glowMinSize: 0.5 },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: { ...CAM_TRAP, viewWidth: 23.6 }, actors, caption: `Kropka = liczba sesji w próbie jednego dnia. Węższy pas: ±1 typowy rozrzut (${fmtFixed(SD, 1)}), szerszy: zasięg błędu (19 z 20), czyli ±2 typowe rozrzuty. Lampka: dzień poza ±2.${farDayText(s.days)}` };
}

const daysDemo: Demo<DaysState> = {
  params: [],
  init: (env: Env) => ({ days: simulateDays(TRAP1_DAYS, N_SESSIONS, RATE, env.rng(STREAM_TRAP_DAYS)) }),
  view: daysView,
  readouts: (s) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of s.days) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    const k1 = outside(s.days, 1);
    const k2 = outside(s.days, 2);
    return [
      { label: 'najmniej i najwięcej', text: `${fmtInt(lo)} i ${fmtInt(hi)}` },
      { label: 'dni poza ±1 rozrzut', text: `${fmtInt(k1)} z ${fmtInt(TRAP1_DAYS)}`, tag: 'poza1', strong: true },
      { label: 'dni poza ±2 rozrzuty', text: `${fmtInt(k2)} z ${fmtInt(TRAP1_DAYS)}`, tag: 'poza2', strong: true },
      { label: 'tyle średnio daje zdrowy sampler', text: `${fmtNum(TRAP1_DAYS * OUT1, 1)} i ${fmtNum(TRAP1_DAYS * OUT2, 1)}` },
    ];
  },
  intro: 'Zmieniaj ziarno: każde to inny miesiąc tego samego, zdrowego samplera.',
};

// ───────────────────────────── 2. ta sama sól ─────────────────────────────

interface SaltState {
  same: boolean;
  test: number;
  rest: number;
  sampleTest: number;
  sampleRest: number;
}

function saltInit(env: Env): SaltState {
  const same = env.params.sol !== 'inna';
  const sample = hashNumbers(N_USERS, SALT);
  const group = hashNumbers(N_USERS, same ? SALT : TRAP2_OTHER_SALT);
  let test = 0;
  let sampleTest = 0;
  let sampleRest = 0;
  for (let u = 0; u < N_USERS; u++) {
    const t = group[u] < TRAP2_TEST_SHARE;
    if (t) test++;
    if (sample[u] < RATE) {
      if (t) sampleTest++;
      else sampleRest++;
    }
  }
  return { same, test, rest: N_USERS - test, sampleTest, sampleRest };
}

const BAR = { x0: -9, w: 18, h: 1.1 };

/** Pasek z dwiema częściami (a z lewej, b z prawej) i podpisami. */
function twoPart(key: string, y: number, a: number, b: number, title: string, aText: string, bText: string, ca: Color = 'accent', cb: Color = 'neutral'): { blocks: BlockItem[]; labels: LabelItem[] } {
  const all = Math.max(1, a + b);
  const wa = (a / all) * BAR.w;
  const blocks: BlockItem[] = [];
  if (a > 0) blocks.push({ key: `${key}a`, pos: [BAR.x0 + wa / 2, y, 0], size: [wa, BAR.h, 0.2], color: ca, tags: [`${key}-a`], info: aText });
  if (b > 0) blocks.push({ key: `${key}b`, pos: [BAR.x0 + wa + (BAR.w - wa) / 2, y, 0], size: [BAR.w - wa, BAR.h, 0.2], color: cb, tags: [`${key}-b`], info: bText });
  const labels: LabelItem[] = [
    label(`${key}t`, [BAR.x0, y + 1.1, 0], title, { style: 'title', anchor: 'left', keepLit: true }),
    label(`${key}a`, [BAR.x0, y - 1.05, 0], aText, { anchor: 'left', tags: [`${key}-a`] }),
    label(`${key}b`, [BAR.x0 + BAR.w, y - 1.05, 0], bText, { anchor: 'right', tags: [`${key}-b`] }),
  ];
  return { blocks, labels };
}

function saltView(s: SaltState): SceneSpec {
  const top = twoPart('all', 3.2, s.test, s.rest, `wszyscy: ${uzytk(N_USERS)}`, `grupa testowa: ${fmtInt(s.test)}`, `reszta: ${fmtInt(s.rest)}`);
  const bottom = twoPart('pr', -2.6, s.sampleTest, s.sampleRest, `próba ${fmtPct(RATE)}: ${uzytk(s.sampleTest + s.sampleRest)}`, `w grupie testowej: ${fmtInt(s.sampleTest)}`, `w reszcie: ${fmtInt(s.sampleRest)}`);
  return {
    camera: CAM_TRAP,
    actors: [
      { kind: 'blocks', id: 'paski', shape: 'box', items: [...top.blocks, ...bottom.blocks] },
      { kind: 'labels', id: 'podpisy', items: [...top.labels, ...bottom.labels] },
    ],
    caption: s.same ? 'Ta sama sól: próba i grupa testowa biorą tę samą liczbę ze skrótu użytkownika.' : 'Dwie różne sole: dwie niezależne liczby dla każdego użytkownika.',
  };
}

const saltDemo: Demo<SaltState> = {
  params: [
    {
      id: 'sol',
      label: 'Sól grupy testowej',
      kind: 'choice',
      default: 'ta-sama',
      options: [
        { value: 'ta-sama', label: 'ta sama co próby' },
        { value: 'inna', label: 'inna' },
      ],
    },
  ],
  init: saltInit,
  view: saltView,
  readouts: (s) => {
    const n = s.sampleTest + s.sampleRest;
    return [
      { label: 'grupa testowa w całości', text: fmtPct(s.test / N_USERS), value: s.test / N_USERS },
      { label: 'grupa testowa w próbie', text: fmtPct(n > 0 ? s.sampleTest / n : 0), strong: true },
      { label: 'próba bez grupy testowej (do porównania)', text: uzytk(s.sampleRest), value: s.sampleRest, strong: true },
    ];
  },
};

// ───────────────────────────── 3. reszta z dzielenia ─────────────────────────────

interface IdState {
  rule: 'reszta' | 'skrot';
  oldIn: number;
  newIn: number;
}

const idsOf = (): { old: number[]; fresh: number[] } => ({
  old: Array.from({ length: TRAP3.old }, (_, i) => i + 1),
  fresh: Array.from({ length: TRAP3.newUsers }, (_, k) => TRAP3.newFrom + k * TRAP3.newStep),
});

/** Czy numer użytkownika trafia do próby według reguły. */
export function idRule(id: number, rule: 'reszta' | 'skrot'): boolean {
  return rule === 'reszta' ? id % TRAP3.mod < TRAP3.cut : hashBucket(id, TRAP3.mod, SALT) < TRAP3.cut;
}

function idCounts(rule: 'reszta' | 'skrot'): IdState {
  const { old, fresh } = idsOf();
  return { rule, oldIn: old.filter((id) => idRule(id, rule)).length, newIn: fresh.filter((id) => idRule(id, rule)).length };
}

const idInit = (env: Env): IdState => idCounts(env.params.regula === 'skrot' ? 'skrot' : 'reszta');

/** Dwucyfrowa końcówka numeru: 0 → „00”. */
const END = (x: number): string => String(x).padStart(2, '0');

const NEW_SHARE = TRAP3.newUsers / (TRAP3.old + TRAP3.newUsers);

function idView(s: IdState): SceneSpec {
  const top = twoPart('all', 3.2, TRAP3.newUsers, TRAP3.old, `wszyscy: ${uzytk(TRAP3.old + TRAP3.newUsers)}`, `nowi: ${fmtInt(TRAP3.newUsers)}`, `starzy: ${fmtInt(TRAP3.old)}`);
  const n = s.oldIn + s.newIn;
  const bottom = twoPart('pr', -2.6, s.newIn, s.oldIn, `próba (${s.rule === 'reszta' ? 'reszta z dzielenia' : 'skrót'}): ${uzytk(n)}`, `nowi: ${fmtInt(s.newIn)}`, `starzy: ${fmtInt(s.oldIn)}`);
  return {
    camera: CAM_TRAP,
    actors: [
      { kind: 'blocks', id: 'paski', shape: 'box', items: [...top.blocks, ...bottom.blocks] },
      { kind: 'labels', id: 'podpisy', items: [...top.labels, ...bottom.labels] },
    ],
    caption: `Starzy: numery od 1 do ${fmtInt(TRAP3.old)}. Nowi: od ${fmtInt(TRAP3.newFrom)} co ${fmtInt(TRAP3.newStep)}.`,
  };
}

const idDemo: Demo<IdState> = {
  params: [
    {
      id: 'regula',
      label: 'Reguła wyboru',
      kind: 'choice',
      default: 'reszta',
      options: [
        { value: 'reszta', label: `numer % ${TRAP3.mod} < ${TRAP3.cut}` },
        { value: 'skrot', label: 'skrót numeru z solą' },
      ],
    },
  ],
  init: idInit,
  view: idView,
  readouts: (s) => {
    const n = s.oldIn + s.newIn;
    return [
      { label: 'nowi w całości', text: fmtPct(NEW_SHARE) },
      { label: 'nowi w próbie', text: fmtPct(n > 0 ? s.newIn / n : 0), strong: true },
      { label: 'szansa wejścia: starzy / nowi', text: `${fmtPct(s.oldIn / TRAP3.old, 1)} / ${fmtPct(s.newIn / TRAP3.newUsers, 1)}` },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

const RESZTA = idCounts('reszta');

export const traps: Trap[] = [
  {
    id: 'gubi-dane',
    title: `Mniej niż ${fmtPct(RATE)}, więc gubi dane`,
    claim: `„Wczoraj ${fmtInt(YESTERDAY)} zamiast ${fmtInt(E)}, czyli mniej niż ${fmtPct(RATE)}. Sampler gubi dane, trzeba go naprawić.”`,
    body: `Liczba sesji w próbie procentowej skacze z dnia na dzień nawet wtedy, gdy sampler działa idealnie. Typowy rozrzut przy ${fmtInt(N_SESSIONS)} sesjach to ${fmtFixed(SD, 1)}, więc poza ±1 rozrzut wypada średnio ${fmtPct(OUT1, 1)} dni — mniej więcej co trzeci dzień — a poza ±2 rozrzuty ${fmtPct(OUT2, 1)}, czyli średnio ${fmtNum(TRAP1_DAYS * OUT2, 1)} dnia na ${fmtInt(TRAP1_DAYS)}. Pojedynczy dzień poniżej ${fmtInt(E)} nie mówi nic. Na awarię wskazuje wynik daleko poza pasem albo seria dni po jednej stronie.`,
    watch: 'Policz kropki poza węższym pasem i poza szerszym. Potem zmień ziarno i policz jeszcze raz — tak wygląda zdrowy sampler.',
    demo: daysDemo,
    fix: { lessonId: '5.23', text: 'Reprezentatywność i kontrola samplera: stały wykres kontrolny i niezgodność proporcji próby.' },
  },
  {
    id: 'ta-sama-sol',
    title: 'Ta sama sól do dwóch celów',
    claim: `„Próbkę ${fmtPct(RATE)} i grupę testową nowego buildu wybierzemy tym samym skrótem użytkownika. Będzie prościej.”`,
    body: `Skrót z tą samą solą daje każdemu użytkownikowi jedną liczbę 0–1. Próba bierze liczby poniżej ${fmtNum(RATE, 3)}, grupa testowa — poniżej ${fmtNum(TRAP2_TEST_SHARE, 3)}. Każda liczba poniżej ${fmtNum(RATE, 3)} jest też poniżej ${fmtNum(TRAP2_TEST_SHARE, 3)}, więc cała próba ląduje w grupie testowej (przy odwrotnym podziale — cała poza nią). W pełnej telemetrii nie ma z kim porównać nowego buildu. Każde losowanie potrzebuje własnej soli.`,
    watch: 'Porównaj dolny pasek przy tej samej soli i przy innej: ilu użytkowników z próby jest poza grupą testową?',
    demo: saltDemo,
    fix: { lessonId: '4.12', text: 'Skrót i sól: niezależne losowania wymagają różnych soli.' },
  },
  {
    id: 'reszta-z-dzielenia',
    title: 'Reszta z dzielenia zamiast skrótu',
    claim: '„Wystarczy `user_id % 100 < 5` — numery są i tak przypadkowe.”',
    body: `Numery nadawane po kolei nie są przypadkowe. Póki numeracja idzie równo, końcówki ${END(0)}–${END(TRAP3.cut - 1)} mają dokładnie ${fmtPct(RATE)} użytkowników. Po migracji nowi użytkownicy dostali numery od ${fmtInt(TRAP3.newFrom)} co ${fmtInt(TRAP3.newStep)}: ich końcówki to tylko ${END(0)}, ${END(TRAP3.newStep)}, ${END(2 * TRAP3.newStep)}…, a z tych do próby wchodzi jedna na ${fmtInt(TRAP3.mod / TRAP3.newStep)}. Nowych jest ${fmtPct(NEW_SHARE)} wszystkich, a w próbie ${fmtPct(RESZTA.newIn / (RESZTA.newIn + RESZTA.oldIn))}. Gdyby migracja dała końcówki od ${END(TRAP3.cut)} w górę, nowych nie byłoby w próbie wcale. Skrót miesza wszystkie cyfry numeru, więc wzór numeracji nie przenika do próby.`,
    watch: 'Porównaj odsetek nowych w próbie przy regule z resztą z dzielenia i przy skrócie.',
    demo: idDemo,
    fix: { lessonId: '4.12', text: 'Dlaczego skrót, a nie reszta z dzielenia.' },
  },
];


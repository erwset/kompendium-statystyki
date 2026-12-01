// Lekcja 10.4 — zadania: korelacja zmian (liczbowe), znajdź pozorną korelację i ją usuń (manipulacja), co robisz (wybór).
import { fmtCount, fmtFixed, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, ChoiceTask, Demo, LabelItem, ManipulationTask, NumericTask, Task, Vec3 } from '../../engine/types';
import { mean } from '../../stats/describe';
import { BAND, N_DAYS, OFFLINE, OFFLINE_RHYTHM, R_DIFF_TRUE, VIEW_OPTIONS, WEEK, Z1, Z3, asView, corrOf, drawTriple, inBand, shown, type PairId, type TriState, type View, z1Change } from './model';
import { CAM_TASK, fmtR, linesPanel, type Box } from './scene';

const bandText = fmtNum(BAND);
const sgn = (v: number): string => fmtNum(v, 3);

// ───────────── 1: korelacja zmian ─────────────
const Z1_LEVEL = corrOf(Z1.a, Z1.b, 'poziomy');
const dA = shown(Z1.a, 'dzien'), dB = shown(Z1.b, 'dzien'), mA = mean(dA), mB = mean(dB);
const devB = dB.map((v) => v - mB), devA = dA.map((v) => v - mA);
const SUM_PRODUCTS = ((): number => { const t = devA.reduce((acc, v, i) => acc + v * devB[i], 0); return Math.abs(t) < 1e-9 ? 0 : t; })();
const TASK1: Box = { x0: -8.5, x1: 8.5, y0: -6, y1: 6 };
const z1Demo: Demo<null> = {
  params: [],
  init: () => null,
  view: () => ({
    camera: CAM_TASK,
    actors: linesPanel('g-', Z1.a, Z1.b, TASK1, { n: Z1.a.length, titleA: 'gracze w Galerii (setki)', titleB: 'ładowanie Tarasu (s)', color2: 'blueSoft', labelColor2: 'blue' }),
    caption: 'Cienka linia: gracze w Galerii (oś po lewej). Gruba linia: czas ładowania Tarasu (oś po prawej).',
  }),
};
const z1: NumericTask = {
  kind: 'liczbowe', id: '10.4-z1', title: 'Korelacja zmian w tygodniu',
  prompt: `Przez ${fmtCount(Z1.a.length, 'dzień', 'dni', 'dni')} zapisano liczbę graczy w Galerii (w setkach): ${Z1.a.map((v) => fmtNum(v)).join(', ')} oraz czas ładowania Tarasu (w sekundach): ${Z1.b.map((v) => fmtFixed(v, 1)).join('; ')}. Korelacja poziomów wynosi ${fmtR(Z1_LEVEL)}. **Policz korelację zmian dzień do dnia.** Podaj z dwoma miejscami po przecinku.`,
  answer: z1Change(), tolerance: 0.02, answerText: '0',
  mistakes: [
    { value: Z1_LEVEL, tolerance: 0.02, message: 'To korelacja poziomów, którą podano w treści. Pytanie dotyczy zmian dzień do dnia.' },
    { value: 1, tolerance: 0.02, message: 'Oba szeregi rosną, ale zmiany drugiego szeregu nie idą w parze ze zmianami pierwszego.' },
  ],
  hints: [
    `Wypisz ${fmtCount(dA.length, 'zmianę', 'zmiany', 'zmian')} każdego szeregu: wartość dziś minus wartość wczoraj.`,
    `Zmiany graczy: ${dA.map((v) => fmtNum(v)).join(', ')} (średnia ${fmtNum(mA, 2)}). Zmiany ładowania: ${dB.map((v) => fmtNum(v, 1)).join('; ')} s (średnia ${fmtNum(mB, 2)}). Policz odchylenie każdej zmiany od średniej swojego szeregu.`,
    `Odchylenia zmian ładowania to na przemian ${fmtNum(devB[0], 2)} i ${fmtNum(devB[1], 2)}. Iloczyny odchyleń obu szeregów: ${devA.map((v, i) => sgn(v * devB[i])).join('; ')}. Suma iloczynów wynosi ${fmtNum(SUM_PRODUCTS, 0)}, więc korelacja zmian wynosi ${fmtNum(z1Change(), 0)}.`,
  ],
  solution: [
    `zmiany graczy: ${dA.map((v) => fmtNum(v)).join(', ')} (średnia ${fmtNum(mA, 2)}); zmiany ładowania: ${dB.map((v) => fmtNum(v, 1)).join('; ')} s (średnia ${fmtNum(mB, 2)})`,
    `iloczyny odchyleń od średnich: ${devA.map((v, i) => sgn(v * devB[i])).join('; ')}`,
    `suma iloczynów = ${fmtNum(SUM_PRODUCTS, 0)}, więc korelacja zmian = ${fmtNum(z1Change(), 0)}`,
  ],
  explanation: `Poziomy rosną razem (korelacja ${fmtR(Z1_LEVEL)}), ale z dnia na dzień zmiany ładowania na przemian ${fmtNum(dB[0], 1)} i ${fmtNum(dB[1], 1)} s nie zależą od tego, czy graczy przybyło, czy ubyło. Wspólny wzrost to wspólne „wędrowanie”, a różnicowanie je usuwa.`,
  demo: z1Demo,
  samples: { correct: '0', wrong: fmtFixed(Z1_LEVEL, 2) },
};

// ───────────── 2: znajdź pozorną korelację i ją usuń ─────────────
const PAIR_TITLES: Record<PairId, string> = { P: 'P: gracze w Galerii i ładowanie Tarasu', R: 'R: gracze w Galerii i serwer Galerii', S: 'S: czas klatki w Arenie i sesje na dobę' };
const ROW_Y: Record<PairId, number> = { P: 5.8, R: 0, S: -5.8 };
const GAUGE = { x0: 5, x1: 11.4 };
const pick = (params: Record<string, unknown>, id: PairId): View => asView(params[`t${id}`]);
const viewName = (v: View): string => VIEW_OPTIONS.find((o) => o.value === v)?.label ?? v;
const normalized = (xs: readonly number[], lo: number, hi: number): number[] => { const a = Math.min(...xs), b = Math.max(...xs); return xs.map((v) => lo + (b > a ? (v - a) / (b - a) : 0.5) * (hi - lo)); };
export function triRows(tri: TriState, params: Record<string, unknown>): { id: PairId; v: View; r: number }[] {
  return (['P', 'R', 'S'] as PairId[]).map((id) => { const v = pick(params, id); return { id, v, r: corrOf(tri[id][0], tri[id][1], v) }; });
}
const colorOf = (id: PairId): 'orange' | 'blueSoft' => (id === 'R' ? 'orange' : 'blueSoft');
const z2Demo: Demo<TriState> = {
  params: (['P', 'R', 'S'] as PairId[]).map((id) => ({ id: `t${id}`, label: PAIR_TITLES[id], kind: 'choice' as const, default: 'poziomy', options: VIEW_OPTIONS })),
  init: (env) => drawTriple(env),
  view: (s, env) => {
    const actors: ActorSpec[] = [], labels: LabelItem[] = [];
    const X = (r: number): number => GAUGE.x0 + ((r + 1) / 2) * (GAUGE.x1 - GAUGE.x0);
    for (const { id, v, r } of triRows(s, env.params)) {
      const c = ROW_Y[id], xs = shown(s[id][0], v), ys = shown(s[id][1], v), lag = s[id][0].length - xs.length, n = s[id][0].length;
      const pts = (vals: number[]): Vec3[] => vals.map((y, i) => [-8.5 + ((i + lag) / (n - 1)) * 11, y, 0.05]);
      actors.push(
        { kind: 'lines', id: `l-${id}`, series: [
          { key: 'a', points: pts(normalized(xs, c - 1.7, c + 1.7)), color: 'blue', width: 1.6, tags: [`par${id}`] },
          { key: 'b', points: pts(normalized(ys, c - 1.7, c + 1.7)), color: colorOf(id), width: 3, tags: [`par${id}`] },
        ] },
        { kind: 'plane', id: `pas-${id}`, center: [X(0), c, -0.05], size: [X(BAND) - X(-BAND), 1.2], normal: 'z', color: 'blueSoft', opacity: 0.55 },
        { kind: 'axis', id: `os-${id}`, from: [GAUGE.x0, c - 0.6, 0], to: [GAUGE.x1, c - 0.6, 0], ticks: [-1, 0, 1].map((t) => ({ t: (t + 1) / 2, label: fmtNum(t) })), tickDir: [0, -1, 0] },
        { kind: 'lines', id: `znacznik-${id}`, series: [{ key: 'm', points: [[X(r), c - 0.6, 0.1], [X(r), c + 0.6, 0.1]], color: 'accent', width: 3.5, tags: [`par${id}`] }] },
      );
      labels.push(
        { key: `t-${id}`, pos: [-8.5, c + 2.3, 0], text: `${PAIR_TITLES[id]} · ${viewName(v)}`, anchor: 'left', keepLit: true },
        { key: `r-${id}`, pos: [GAUGE.x1 + 0.5, c + 1.2, 0], text: `r = ${fmtR(r)} · ${inBand(r) ? 'w pasie' : 'poza pasem'}`, style: 'value', color: 'accent', anchor: 'right', tags: [`par${id}`] },
      );
    }
    actors.push({ kind: 'labels', id: 'podpisy', items: labels });
    return { camera: CAM_TASK, actors, caption: `W każdym wierszu dwa szeregi pary w wybranym przekształceniu, każdy przeskalowany do wysokości wiersza. Po prawej korelacja pary (fioletowa kreska) na tle pasu ±${bandText}.` };
  },
};
const z2: ManipulationTask = {
  kind: 'manipulacja', id: '10.4-z2', title: 'Znajdź pozorną korelację i ją usuń',
  prompt: `Trzy pary szeregów po stu dniach: **P** (gracze w Galerii i ładowanie Tarasu, oba błądzą i są niezależne), **R** (gracze w Galerii i czas odpowiedzi serwera Galerii, prawdziwy związek) oraz **S** (czas klatki w Arenie i sesje na dobę, wspólny rytm tygodniowy i nic poza nim). Dla każdej pary wybierz przekształcenie: poziomy, zmiany dzień do dnia albo zmiany tydzień do tygodnia. **Ustaw je tak, żeby pary bez związku miały korelację w pasie ±${bandText}, a para ze związkiem — poza nim.**`,
  demo: z2Demo,
  check: (state, env) => {
    const rows = triRows(state as TriState, env.params), by = (id: PairId) => rows.find((r) => r.id === id)!;
    const ok = inBand(by('P').r) && inBand(by('S').r) && !inBand(by('R').r);
    const part = (id: PairId): string => `${id}: r = ${fmtR(by(id).r)} (${inBand(by(id).r) ? 'w pasie' : 'poza pasem'})`;
    return { ok, status: `${part('P')}; ${part('R')}; ${part('S')}. ${ok ? 'Warunek spełniony: obie pary bez związku w pasie, para ze związkiem poza nim.' : 'Warunek jeszcze niespełniony.'}` };
  },
  hints: [
    'Która para błądzi, a która ma tylko wspólny kalendarz? Każdy z tych dwóch powodów wymaga innego przekształcenia.',
    'Zmiany dzień do dnia usuwają wędrowanie, ale nie usuwają rytmu tygodnia.',
    `P: zmiany dzień do dnia. S: zmiany tydzień do tygodnia, czyli o ${WEEK} dni. R: dowolne przekształcenie.`,
  ],
  explanation: `Para P: oba szeregi błądzą, więc zmiany dzień do dnia usuwają pozorną korelację. Para S: wspólny rytm tygodniowy przechodzi przez zmiany dzień do dnia (przy takich danych ok. ${fmtFixed(OFFLINE_RHYTHM.day, 2)}), a znika dopiero przy zmianach o 7 dni (ok. ${fmtFixed(OFFLINE_RHYTHM.week, 2)}). Para R: prawdziwy związek tego samego dnia przeżywa każde z tych przekształceń (zmiany ok. ${fmtFixed(R_DIFF_TRUE, 2)}). Dla pary P zmiany tydzień do tygodnia też bywają dobre, ale nie zawsze: sąsiednie zmiany o 7 dni nakładają się na siebie, więc ich korelacja rozrzuca się szerzej (ok. ${fmtFixed(OFFLINE.weekWalkSd, 2)}) niż przy zmianach dzień do dnia.`,
  samples: { correct: { tP: 'dzien', tR: 'poziomy', tS: 'tydzien' }, wrong: { tP: 'poziomy', tR: 'poziomy', tS: 'poziomy' } },
};

// ───────────── 3: co robisz? ─────────────
const z3: ChoiceTask = {
  kind: 'wybor', id: '10.4-z3', title: 'Korelacja nowych graczy i zgłoszeń błędów',
  prompt: `Korelacja dziennej liczby nowych graczy i dziennej liczby zgłoszeń błędów przez ${fmtCount(Z3.days, 'dzień', 'dni', 'dni')} wynosi ${fmtNum(Z3.r)}. Oba szeregi błądzą (test na stały poziom odrzuca stały poziom, lekcja 8.G5). **Co robisz?**`,
  options: [
    { id: 'roznice', text: 'Liczę korelację zmian dzień do dnia (po usunięciu rytmu tygodnia) i dopiero ją oceniam.', correct: true, why: 'Zmiany szeregu błądzącego to szum bez pamięci, więc każda para dni znowu wnosi nową informację. Związek działający z dnia na dzień przeżyje różnicowanie.' },
    { id: 'p', text: `Korelacja ${fmtNum(Z3.r)} przy ${fmtCount(Z3.days, 'dniu', 'dniach', 'dniach')} ma p < 0,001, więc związek jest pewny.`, correct: false, why: `Kusi, bo test tak mówi. Ale test zakłada niezależne pary dni, a przy szeregach błądzących alarmuje w ok. ${fmtPct(OFFLINE.sig)} par niezależnych szeregów (dla ${fmtCount(N_DAYS, 'dnia', 'dni', 'dni')}), choć związku nie ma.` },
    { id: 'trend', text: 'Usuwam trend linią prostą i liczę korelację reszt.', correct: false, why: 'Kusi, bo wspólny „trend” wygląda jak przyczyna korelacji. Ale szereg błądzący nie ma jednej linii trendu: po odjęciu prostej reszty dalej błądzą, więc korelacja reszt wciąż bywa pozorna.' },
    { id: 'okno', text: 'Wydłużam okno do roku, wtedy przypadek zniknie.', correct: false, why: 'Kusi, bo „więcej danych” zwykle pomaga. Ale pozorna korelacja szeregów błądzących nie maleje z długością okna: dłuższe szeregi dalej „wędrują” razem albo osobno, a test alarmuje jeszcze częściej.' },
  ],
  hints: [
    'Czy kolejne dni szeregu błądzącego to niezależne pary obserwacji, tak jak zakłada test?',
    'Co robi różnicowanie z szeregiem błądzącym?',
    'Różnicowanie zamienia błądzenie na szum zmian bez pamięci. Dopiero korelację tych zmian ocenia się zwykłym testem; rytm tygodnia usuwa się wcześniej.',
  ],
  explanation: 'Przy szeregach błądzących wysoka korelacja poziomów i mała wartość p nic nie dowodzą. Koreluj zmiany dzień do dnia (po usunięciu rytmu tygodnia): związek działający z dnia na dzień przeżyje różnicowanie. Brak korelacji zmian nie wyklucza jednak związku opóźnionego albo powolnego (na przykład zgłoszenia przychodzą dzień po napływie graczy); wtedy koreluj zmiany przesunięte o dzień albo zmiany o dłuższy okres.',
  samples: { correct: ['roznice'], wrong: ['p'] },
};

export const tasks: Task[] = [z1, z2, z3];

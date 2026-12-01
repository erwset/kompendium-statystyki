// Lekcja 10.8 — Higiena okien czasowych: raport +6,1% rozbierany na błędy okien porównania.
import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  AFTER3, BEFORE, BEFORE_MIN_COMPLETE, BUILD_DAY, BUILD_NAME, CH_CALENDAR, CH_FINAL, CH_FULLDAYS, CH_REPORT, CH_SAMEDAYS, CH_UTC,
  COMPLETE_TARGET, DAYS, DAY_RATE, DEFAULT_SEED_X, F_CALENDAR, F_LATE, F_PARTIAL, HOLIDAY_DAY, HOLIDAY_EXTRA, HOLIDAY_FACTOR, IMMEDIATE,
  MEAN_DELAY, MON_LOCAL, MON_PASSED, MON_UTC, NOW, NOW_HOUR, REPORT, SAME, SHARE_KEEP, SHARE_NEXT, START_WD, SUN_C, SUN_LOCAL,
  UTC_CUT, WAIT, WAIT_MAX, WAIT_STEP, WEEK_BEFORE, W_AFTER3, W_BEFORE, W_REPORT, W_SAME, W_WEEK_AFTER, W_WEEK_BEFORE, ZONE,
  afterAt, chHoliday, chWait, completenessAfter, dayBar, dayInBase, drawCounts, stepNo, weekAfter, type WindowCalc,
} from './model';
import { calendarScene, checklistTable, errorsTable, fmtCh, fmtHourOf, fmtS, zoneScene, type CalendarOpts } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; counts: readonly number[] }

export const PARAMS: ParamDef[] = [
  { id: 'odczyt', label: 'Godzina odczytu', help: 'Chwila, w której liczymy raport: od poniedziałku 10:00 do czwartku 10:00.', kind: 'slider', default: WAIT, min: 0, max: WAIT_MAX, step: WAIT_STEP, format: (v) => fmtHourOf(NOW + v) },
  { id: 'doba', label: 'Jak baza liczy dobę', kind: 'choice', default: 'utc', options: [{ value: 'utc', label: 'doba UTC' }, { value: 'lokalna', label: 'doba lokalna graczy' }] },
  { id: 'swieto', label: 'Środa po wdrożeniu to dzień wolny', kind: 'toggle', default: true },
];
const wait = (env: Env): number => Number(env.params.odczyt ?? WAIT);
const utc = (env: Env): boolean => (env.params.doba ?? 'utc') === 'utc';
const holiday = (env: Env): boolean => env.params.swieto !== false;

/** Kompletność w procentach z dwoma miejscami — tyle, ile trzeba do przeliczenia „obserwowane / kompletność”. */
const pct2 = (x: number): string => fmtPct(x, 2);
/** Najkrótsze czekanie (pełne godziny po końcu doby), po którym kompletność przekracza 99%. */
export const WAIT99 = (() => { let T = 0; while (completenessAfter(T) < COMPLETE_TARGET) T++; return T; })();
const SUN_FIXED = AFTER3.values[2] / SUN_C;
export const PRODUCT = F_CALENDAR * F_PARTIAL * F_LATE;
const chText = (a: number, b: number, q: number, names = 'średnia po / średnia przed'): string => {
  const r = fmtFixed(1 + q, 3);
  return `${names} = ${fmtS(a)} / ${fmtS(b)} = ${r}, więc zmiana = ${r} − 1 = ${fmtCh(q)}`;
};
const pp = (x: number): string => fmtCount(Math.round(100 * Math.abs(x)), 'punkt procentowy', 'punkty procentowe', 'punktów procentowych');
export const CHECKLIST = ['pełne dni', 'pełne tygodnie albo te same dni tygodnia', `kompletność ≥ ${fmtPct(COMPLETE_TARGET)} albo przeliczenie`, 'doba w strefie czasowej graczy', 'święta i wydarzenia', 'ten sam czas trwania okien'];

const T = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
function meanFormula(label: string, w: WindowCalc, names: readonly string[], tag: 'przed' | 'po'): LiveFormula {
  const expr: LiveFormula['expr'] = ['('];
  w.values.forEach((v, i) => { if (i) expr.push('+'); expr.push(T(names[i], v, fmtS(v), tag)); });
  expr.push(')', '/', T('liczba dni', w.values.length, fmtInt(w.values.length)));
  return { result: T(label, w.mean, fmtS(w.mean), tag), expr };
}
function changeFormula(after: number, before: number, q: number, note?: string): LiveFormula[] {
  const r = 1 + q;
  const ratio: LiveFormula = { result: T('po / przed', r, fmtFixed(r, 3)), expr: [T('średnia po', after, fmtS(after), 'po'), '/', T('średnia przed', before, fmtS(before), 'przed')] };
  const f: LiveFormula = { result: T('zmiana', q, fmtCh(q), 'wynik'), expr: [T('po / przed', r, fmtFixed(r, 3)), '−', '1'] };
  if (note) f.note = note;
  return [ratio, f];
}
const N_REPORT = ['piątek', 'sobota', 'niedziela', 'poniedziałek do 10:00'], N_3 = ['piątek', 'sobota', 'niedziela'], N_WEEK = ['piątek', 'sobota', 'niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek'];

// ───────────── obraz ─────────────

const CAPTION_BARS = 'Słupek = sesje jednej doby z jednego losowania. Nadbudowa z przerywanym konturem = sesje, które już się odbyły, ale nie dotarły do bazy.';
function chainRows(phase: number, env: Env, R?: number): Array<{ header: string; value: string; strong?: boolean }> {
  const rows = [{ header: 'raport: pn–czw / pt–pn (pn 10:00)', value: fmtCh(CH_REPORT) }];
  if (phase >= 2) rows.push({ header: 'bez niepełnego poniedziałku', value: fmtCh(CH_FULLDAYS) });
  if (phase >= 3) rows.push({ header: 'te same dni tygodnia (pt–nd)', value: fmtCh(CH_SAMEDAYS) });
  if (phase >= 4) { const r = R ?? NOW + wait(env); rows.push({ header: `odczyt ${fmtHourOf(r)}`, value: fmtCh(chWait(r - NOW)) }); }
  if (phase >= 6) {
    rows.push({ header: 'pełne tygodnie, dane kompletne', value: fmtCh(CH_FINAL) });
    if (holiday(env)) rows.push({ header: 'to samo, środa wolna', value: fmtCh(chHoliday(true)) });
  }
  return rows.map((r, i) => ({ ...r, strong: i === rows.length - 1 }));
}
const barsAt = (s: State, R: number, hol = false): CalendarOpts['bars'] =>
  Array.from({ length: DAYS }, (_, d) => dayBar(s.counts, d, R, { factor: hol && d === HOLIDAY_DAY ? HOLIDAY_FACTOR : 1 }));
const base = { startWd: START_WD, buildDay: BUILD_DAY, buildLabel: `build ${BUILD_NAME}` };

function calendarAt(s: State, env: Env, phase: number, R: number): SceneSpec {
  const after = afterAt(R - NOW);
  return calendarScene({
    ...base, bars: barsAt(s, R), now: R,
    before: { range: W_SAME, label: `przed: ${fmtS(SAME.mean)}` },
    after: { range: W_AFTER3, label: `po: ${fmtS(after.mean)}` },
    result: `zmiana = ${fmtCh(chWait(R - NOW))}`, table: errorsTable(chainRows(phase, env, R)),
    caption: `Odczyt ${fmtHourOf(R)}: nadbudowy maleją, bo spóźnione sesje dochodzą do bazy. Dni „przed” liczymy jako kompletne.`,
  });
}

function view(s: State, env: Env): SceneSpec {
  const p = s.phase;
  if (p === 0) return calendarScene({ ...base, bars: barsAt(s, NOW), now: NOW, caption: CAPTION_BARS });
  if (p === 1) return calendarScene({ ...base, bars: barsAt(s, NOW), now: NOW, before: { range: W_BEFORE, label: `przed: ${fmtS(BEFORE.mean)}` }, after: { range: W_REPORT, label: `po: ${fmtS(REPORT.mean)}` }, result: `zmiana = ${fmtCh(CH_REPORT)}`, table: errorsTable(chainRows(1, env)), caption: 'Liczby w oknach porównania: oczekiwane sesje na dobę (bez losowania), widziane w chwili raportu.' });
  if (p === 2) return calendarScene({ ...base, bars: barsAt(s, NOW), now: NOW, before: { range: W_BEFORE, label: `przed: ${fmtS(BEFORE.mean)}` }, after: { range: W_AFTER3, label: `po: ${fmtS(AFTER3.mean)}` }, result: `zmiana = ${fmtCh(CH_FULLDAYS)}`, table: errorsTable(chainRows(2, env)), caption: 'Okno „po” bez niepełnego poniedziałku: trzy pełne dni.' });
  if (p === 3) return calendarScene({ ...base, bars: barsAt(s, NOW), now: NOW, before: { range: W_SAME, label: `przed: ${fmtS(SAME.mean)}` }, after: { range: W_AFTER3, label: `po: ${fmtS(AFTER3.mean)}` }, result: `zmiana = ${fmtCh(CH_SAMEDAYS)}`, table: errorsTable(chainRows(3, env)), caption: 'Oba okna porównania: piątek, sobota i niedziela.' });
  if (p === 4) return calendarAt(s, env, 4, NOW + wait(env));
  if (p === 5) return zoneScene({ fromDay: 9, nDays: 2, utc: utc(env), caption: utc(env) ? `Doba UTC dla graczy z UTC−${fmtInt(-ZONE)} zaczyna się o ${fmtInt(UTC_CUT)}:00 ich czasu: wieczór niedzieli liczy się jako poniedziałek.` : 'Doba lokalna: poniedziałek od 0:00 do 24:00 czasu graczy.' });
  const hol = p === 6 && holiday(env), wa = weekAfter(hol);
  return calendarScene({
    ...base, bars: barsAt(s, Infinity, hol), now: null, holidayDay: hol ? HOLIDAY_DAY : null,
    before: { range: W_WEEK_BEFORE, label: `przed: ${fmtS(WEEK_BEFORE.mean)}` },
    after: { range: W_WEEK_AFTER, label: `po: ${fmtS(wa.mean)}` },
    result: `zmiana = ${fmtCh(chHoliday(hol))}`,
    table: p === 6 ? errorsTable(chainRows(6, env)) : checklistTable(CHECKLIST),
    caption: p === 6 ? 'Pełne tygodnie, wszystkie dane już w bazie.' : 'Pełne tygodnie, pełne dni, dane kompletne, doby w czasie graczy, bez święta.',
  });
}

// ───────────── predykcja kroku 2 ─────────────

export const PREDICT_PARTIAL = '10.8-p-niepelny';
const predictPartial: PredictTask = {
  kind: 'predykcja', id: PREDICT_PARTIAL, title: 'Bez niepełnego poniedziałku',
  prompt: `Raport daje ${fmtCh(CH_REPORT)}. Usuwamy z okna „po” poniedziałek, z którego o ${fmtInt(NOW_HOUR)}:00 minęły dopiero noc i ranek. **Jaki będzie wynik?**`,
  input: { type: 'choice', options: [
    { id: 'mniejszy', text: 'Mniejszy — usuwamy część danych „po”' },
    { id: 'taki-sam', text: 'Mniej więcej taki sam — to tylko jeden dzień z czterech' },
    { id: 'troche', text: 'Trochę większy — o kilka punktów procentowych' },
    { id: 'duzo', text: 'Dużo większy — o kilkadziesiąt punktów procentowych' },
  ] },
  hints: ['Pomyśl, ile sesji ma poniedziałek o tej godzinie w porównaniu z pełnym dniem.', 'Ranek to mała część doby: wieczorny szczyt jeszcze nie nadszedł.', `Z poniedziałkiem: (${REPORT.values.map(fmtS).join(' + ')}) / ${fmtInt(REPORT.values.length)} = ${fmtS(REPORT.mean)}. Bez niego: (${AFTER3.values.map(fmtS).join(' + ')}) / ${fmtInt(AFTER3.values.length)} = ${fmtS(AFTER3.mean)}. Podziel przez ${fmtS(BEFORE.mean)} i odejmij 1.`],
  explanation: `Prawie pusty dzień ciągnął średnią okna „po” w dół; bez niego średnia rośnie o ${fmtPct(AFTER3.mean / REPORT.mean - 1)}, a wynik z ${fmtCh(CH_REPORT)} do ${fmtCh(CH_FULLDAYS)}.`,
  reveal: (answer) => {
    const a = String(answer), verdict = a === 'duzo' ? 'trafione' : a === 'troche' ? 'blisko' : 'daleko';
    const comment = a === 'duzo' ? 'Tak. Ten jeden dzień obniżał średnią mocniej, niż widać na pierwszy rzut oka.'
      : a === 'mniejszy' ? 'Usuwamy dane, ale bardzo małe: poniedziałek ciągnął średnią w dół, więc bez niego średnia rośnie.'
        : 'Kierunek trudno zgadnąć, ale skala jest duża: ten jeden dzień miał tylko ok. jednej ósmej zwykłych sesji.';
    return { truthText: `${fmtCh(CH_FULLDAYS)} (raport: ${fmtCh(CH_REPORT)})`, verdict, comment };
  },
  samples: { correct: 'duzo', wrong: 'mniejszy' },
};

// ───────────── kroki ─────────────

const steps: Array<Step<State>> = [
  {
    id: 'raport', title: 'Raport i okna porównania',
    what: `Raport bierze dwa [[okno porównania|okna porównania]] (comparison window), czyli zakresy czasu, z których liczymy „przed” i „po”: pn–czw oraz pt–pn aż do chwili raportu. Zmiana = średnia sesji na dobę po / średnia przed − 1. Tu ${chText(REPORT.mean, BEFORE.mean, CH_REPORT)}. Okno porównania to coś innego niż [[okno]] średniej kroczącej z lekcji 1.16.`,
    why: `Zanim zinterpretujemy ${fmtCh(CH_REPORT)}, sprawdzamy, co dokładnie siedzi w każdym oknie porównania. Słupki to jedno losowanie (szum rzędu ±${fmtPct(1 / Math.sqrt(BEFORE.mean))} na dobę); liczby w oknach to wartości oczekiwane, więc rachunki tej lekcji nie zależą od ziarna.`,
    formulas: () => [meanFormula('średnia po', REPORT, N_REPORT, 'po'), ...changeFormula(REPORT.mean, BEFORE.mean, CH_REPORT)],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'niepelny', title: 'Niepełny dzień', predict: predictPartial,
    what: `W poniedziałek o ${fmtInt(NOW_HOUR)}:00 minęły dopiero noc i ranek: według [[rytm dobowy|rytmu dobowego]] ${fmtPct(MON_PASSED, 1)} sesji doby. Części z nich nie ma jeszcze w bazie, więc jest tam ${fmtS(REPORT.values[3])} sesji (${fmtPct(REPORT.values[3] / DAY_RATE[10], 1)} doby) zamiast ${fmtS(DAY_RATE[10])}. To [[niepełny dzień]] (partial day). Usuwamy go: średnia po = (${AFTER3.values.map(fmtS).join(' + ')}) / ${fmtInt(AFTER3.values.length)} = ${fmtS(AFTER3.mean)}. Wtedy ${chText(AFTER3.mean, BEFORE.mean, CH_FULLDAYS)}.`,
    why: `Jeden niepełny dzień wśród czterech obniżył średnią okna „po” o ${fmtPct(1 - REPORT.mean / AFTER3.mean)} (z ${fmtInt(AFTER3.mean)} do ${fmtInt(REPORT.mean)}), a wynik raportu o ok. ${pp(CH_FULLDAYS - CH_REPORT)}. Następny błąd (skład dni, krok ${stepNo('sklad')}) działa w przeciwną stronę, a dane spóźnione (krok ${stepNo('spoznione')}) dokładają swoje. Razem dały niewinne ${fmtCh(CH_REPORT)}.`,
    formulas: () => [meanFormula('średnia po', AFTER3, N_3, 'po'), ...changeFormula(AFTER3.mean, BEFORE.mean, CH_FULLDAYS)],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'sklad', title: 'Skład dni tygodnia',
    what: `„Przed” to cztery dni robocze, „po” to piątek i weekend. Sam kalendarz, bez żadnych danych: ${chText(SAME.mean, BEFORE.mean, CH_CALENDAR, 'średnia pt–nd / średnia pn–czw')}. Porównujemy więc te same dni: pt–nd tydzień wcześniej z pt–nd po: ${chText(AFTER3.mean, SAME.mean, CH_SAMEDAYS)}. Reguła: [[pełny tydzień|pełne tygodnie]] (full week) albo te same dni tygodnia w obu oknach porównania.`,
    why: `[[rytm tygodniowy|Rytm tygodniowy]] (lekcja 1.16) jest większy niż prawie każdy efekt, którego szukamy: tu daje ${fmtCh(CH_CALENDAR)}. Okno porównania, które go nie znosi, mierzy kalendarz, a nie build.`,
    formulas: () => [meanFormula('średnia przed', SAME, N_3, 'przed'), ...changeFormula(AFTER3.mean, SAME.mean, CH_SAMEDAYS)],
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'spoznione', title: 'Dane spóźnione', controls: ['odczyt'],
    what: (_s, env) => {
      const R = NOW + wait(env), a = afterAt(wait(env));
      return `W poniedziałek o ${fmtInt(NOW_HOUR)}:00 w bazie jest ${pct2(dayInBase(NOW, 7))} piątku, ${pct2(dayInBase(NOW, 8))} soboty i tylko ${pct2(dayInBase(NOW, 9))} niedzieli. To [[dane spóźnione]] (late-arriving data): ${fmtPct(1 - IMMEDIATE)} sesji (klienci bez sieci) dociera z opóźnieniem, średnio ${fmtInt(MEAN_DELAY)} h. [[kompletność danych|Kompletność danych]] (data completeness) to część zdarzeń z danego okresu, która już jest w bazie. Naprawa pierwsza: czekać, aż kompletność przekroczy ${fmtPct(COMPLETE_TARGET)} (tu ${fmtInt(WAIT99)} h po końcu doby). Przy odczycie ${fmtHourOf(R)} ${chText(a.mean, SAME.mean, chWait(wait(env)))}. Naprawa druga, od razu: szacunek = obserwowane / kompletność, np. niedziela: ${fmtS(AFTER3.values[2])} / ${fmtFixed(SUN_C, 4)} = ${fmtInt(SUN_FIXED)} sesji, czyli tyle, ile ma naprawdę; zmiana wychodzi 0%. Dni „przed” mają już w bazie co najmniej ${fmtPct(BEFORE_MIN_COMPLETE, 1)}, więc liczymy je jako kompletne.`;
    },
    why: 'Ostatnie dni okna „po” zawsze wyglądają gorzej, dopóki dane nie dojdą: to fałszywy spadek przy każdym świeżym raporcie. Przesuń suwak „Godzina odczytu”: im później, tym bliżej zera.',
    formulas: (_s, env) => { const a = afterAt(wait(env)); return [meanFormula('średnia po', a, N_3, 'po'), ...changeFormula(a.mean, SAME.mean, chWait(wait(env)))]; },
    apply: (s) => ({ ...s, phase: 4 }),
    animate: {
      duration: 2.5, lead: 'Mijają godziny od raportu; spóźnione sesje dochodzą do bazy.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : calendarAt(next, env, 4, NOW + Math.round(ease(t) * wait(env)))),
    },
  },
  {
    id: 'strefa', title: 'Strefa czasowa doby', controls: ['doba'],
    what: (_s, env) => `Baza liczy doby w UTC. Dla graczy z UTC−${fmtInt(-ZONE)} godziny od ${fmtInt(UTC_CUT)}:00 do 23:59 czasu lokalnego to już następna doba UTC: według rytmu dobowego ${fmtPct(SHARE_NEXT, 1)} ich dziennych sesji. Poniedziałek UTC = część doby przed granicą × poniedziałek lokalny + część po granicy × niedziela lokalna = ${fmtFixed(SHARE_KEEP, 4)} × ${fmtS(MON_LOCAL)} + ${fmtFixed(SHARE_NEXT, 4)} × ${fmtS(SUN_LOCAL)} = ${fmtS(MON_UTC)}, czyli ${fmtCh(CH_UTC)} wobec poniedziałku lokalnego. ${utc(env) ? 'Przełącz na „doba lokalna graczy”, żeby zobaczyć poniedziałek bez wieczoru niedzieli.' : `Przy dobie lokalnej poniedziałek to ${fmtS(MON_LOCAL)} sesji, bez przecieku z niedzieli.`}`,
    why: `Weekend „przecieka” w poniedziałek, a wdrożenie o 00:00 czasu serwera wpada graczom w środek wieczoru (${fmtInt(UTC_CUT)}:00). Okna porównania trzeba ciąć w czasie, w którym żyją gracze, albo osobno dla regionów.`,
    formulas: (_s, env) => {
      const mon: LiveFormula = { result: T('poniedziałek UTC', MON_UTC, fmtS(MON_UTC), 'utc'), expr: [T('część przed granicą', SHARE_KEEP, fmtFixed(SHARE_KEEP, 4)), '×', T('poniedziałek lokalny', MON_LOCAL, fmtS(MON_LOCAL), 'lokalna'), '+', T('część po granicy', SHARE_NEXT, fmtFixed(SHARE_NEXT, 4)), '×', T('niedziela lokalna', SUN_LOCAL, fmtS(SUN_LOCAL), 'utc')] };
      const ratio: LiveFormula = { result: T('UTC / lokalny', 1 + CH_UTC, fmtFixed(1 + CH_UTC, 3)), expr: [T('poniedziałek UTC', MON_UTC, fmtS(MON_UTC), 'utc'), '/', T('poniedziałek lokalny', MON_LOCAL, fmtS(MON_LOCAL), 'lokalna')] };
      const q: LiveFormula = { result: T('przesunięcie', CH_UTC, fmtCh(CH_UTC), 'wynik'), expr: [T('UTC / lokalny', 1 + CH_UTC, fmtFixed(1 + CH_UTC, 3)), '−', '1'] };
      if (!utc(env)) q.note = 'Przy dobie lokalnej tego przesunięcia nie ma.';
      return [mon, ratio, q];
    },
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'swieto', title: 'Święta', controls: ['swieto'],
    what: (_s, env) => {
      const rule = 'Reguła: kalendarz świąt i wydarzeń dla każdego rynku; dzień wolny wyłącz albo porównaj z grupą, której nie dotyczy (lekcja 11.8).';
      if (!holiday(env)) return `Porównujemy pełne tygodnie pt–czw z kompletnymi danymi: ${chText(weekAfter(false).mean, WEEK_BEFORE.mean, CH_FINAL)}. Włącz przełącznik „Środa po wdrożeniu to dzień wolny”, żeby zobaczyć, co robi jedno święto. ${rule}`;
      const wa = weekAfter(true);
      return `Środa po wdrożeniu jest dniem wolnym: ruch × ${fmtNum(HOLIDAY_FACTOR)}. Porównujemy pełne tygodnie pt–czw z kompletnymi danymi. Święto dokłada ${fmtNum(HOLIDAY_FACTOR - 1)} × ${fmtS(DAY_RATE[HOLIDAY_DAY])} = ${fmtInt(HOLIDAY_EXTRA)} sesji, więc ${chText(wa.mean, WEEK_BEFORE.mean, chHoliday(true))}, prawie tyle, ile pierwotny raport przypisał buildowi. ${rule}`;
    },
    why: '[[zdarzenie współbieżne|Zdarzenia współbieżne]] udają efekt tak samo jak błędy okien porównania. Ich listę trzeba mieć przed analizą, nie po niej.',
    formulas: (_s, env) => { const h = holiday(env), wa = weekAfter(h); return [meanFormula('średnia po', wa, N_WEEK, 'po'), ...changeFormula(wa.mean, WEEK_BEFORE.mean, chHoliday(h))]; },
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź i lista kontrolna',
    what: `Pełny tydzień po (pt–czw) kontra pełny tydzień przed, tylko pełne dni, dane kompletne (odczyt, gdy kompletność przekroczy ${fmtPct(COMPLETE_TARGET)}, albo przeliczenie), doby w czasie graczy, bez świąt: ${chText(weekAfter(false).mean, WEEK_BEFORE.mean, CH_FINAL)}. Build nie zmienił ruchu, a całe ${fmtCh(CH_REPORT)} to sposób wycięcia okien. Skład dni (× ${fmtFixed(F_CALENDAR, 3)}), niepełny poniedziałek (× ${fmtFixed(F_PARTIAL, 3)}) i spóźnione dane (× ${fmtFixed(F_LATE, 3)}) mnożą się w ${fmtFixed(F_CALENDAR, 3)} × ${fmtFixed(F_PARTIAL, 3)} × ${fmtFixed(F_LATE, 3)} = ${fmtFixed(PRODUCT, 3)}, czyli przypadkiem w niewinne ${fmtCh(CH_REPORT)}.`,
    why: `Lista kontrolna w rogu (${fmtCount(CHECKLIST.length, 'reguła', 'reguły', 'reguł')}) wraca w lekcji 11.4 (zagrożenia przed/po) i przy projektowaniu wdrożenia w części 11. Sprawdzaj ją przed liczeniem efektu, nie po.`,
    formulas: () => [
      { result: T('raport / przed', PRODUCT, fmtFixed(PRODUCT, 3), 'wynik'), expr: [T('skład dni', F_CALENDAR, fmtFixed(F_CALENDAR, 3)), '×', T('niepełny poniedziałek', F_PARTIAL, fmtFixed(F_PARTIAL, 3)), '×', T('spóźnione dane', F_LATE, fmtFixed(F_LATE, 3))] },
      ...changeFormula(weekAfter(false).mean, WEEK_BEFORE.mean, CH_FINAL),
    ],
    apply: (s) => ({ ...s, phase: 7 }),
  },
];

const r0 = (x: number): string => fmtInt(x);
const pctRound = (q: number): string => `${fmtSigned(Math.round(100 * q))}%`;
const lesson: Lesson<State> = {
  id: '10.8',
  title: `${pctRound(CH_REPORT)}, ${pctRound(CH_FULLDAYS)}, ${pctRound(CH_SAMEDAYS)} czy ${pctRound(CH_FINAL)}? Ten sam build, cztery okna`,
  part: 10, level: 'rdzeń', requires: [], defaultSeed: DEFAULT_SEED_X,
  question: `Build ${BUILD_NAME} wszedł w piątek o 00:00. W poniedziałek o ${fmtInt(NOW_HOUR)}:00 analityk wysyła raport: „Przed (pn–czw): średnio ${fmtCount(Math.round(BEFORE.mean), 'sesja', 'sesje', 'sesji')} dziennie. Po (pt–pn): ${r0(REPORT.mean)}. Build zwiększył ruch o ${fmtInt(100 * CH_REPORT)}%”. Build nie zmieniał niczego, co mogłoby wpłynąć na liczbę sesji. Ile z tych ${fmtInt(100 * CH_REPORT)}% to build, a ile — sposób, w jaki wycięto okna czasu?`,
  params: PARAMS,
  setup: (env) => ({ phase: 0, counts: drawCounts(env) }),
  steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

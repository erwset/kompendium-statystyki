/**
 * Lekcja 14.19 „Efekt nowości i skutki długoterminowe": segment bazowy testu nowej mapy Areny (średni sprzęt, stali gracze, bez wzrostu aktywności).
 * Dane losowane raz na ziarno (model.ts: świat drawPlayerPopulation, efekt w każdym dniu ekspozycji i kalendarza, dopasowanie krzywej,
 * bootstrap po graczach, grupa wstrzymana); kroki tylko odsłaniają kolejne części tej samej analizy.
 */
import { clamp01, ease, lerp } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  type Analysis, type Fit, EX_DAY, TEST_DAYS, EX_FIRST, EX_OBS, DEFAULT_FIT_DAYS, DEFAULT_SEED_14_19, HOLD_FROM, HOLD_SHARE_DEFAULT, HOLD_TO, SEGMENT, SHOW2, STEP_ORDER,
  WEEK1, WEEK1_TRUTH, WEEK4, WEEK4_TRUTH, analyze, fitCurve, remaining, shown, stepNo, week4Verdict, weekStat,
} from './model';
import {
  HOLD, L_CAL, L_EXPO, L_FIT, L_TRUTH, type LegendEntry, type TableRow, type Week, XT, daysOf, rangeText, dotRows, holdActors, intervalText, m2, plotScene, tableOverlay, widthShown,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { stage: number; a: Analysis; fit: Fit | null; fit14: Fit | null }
const setup = (env: Env): State => ({ stage: 0, a: analyze(env, SEGMENT), fit: null, fit14: null });

// ───────────── liczby i teksty wspólne ─────────────
const stats = (s: State) => ({ w1: weekStat(s.a.exposure, WEEK1), w4: weekStat(s.a.exposure, WEEK4), cal4: weekStat(s.a.calendar, WEEK4) });
const fitOf = (s: State): Fit => (s.stage === 4 ? s.fit : s.fit14) as Fit;
const sumText = (values: readonly number[]): string => values.map((v) => m2(v)).join(' + ');
const share = (s: State): number => shown(stats(s).w4.mean) / shown(stats(s).w1.mean);
const T = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });
const weeks = (s: State, which: Array<1 | 4>): Week[] => {
  const { w1, w4 } = stats(s), out: Week[] = [];
  if (which.includes(1)) out.push({ range: WEEK1, value: w1.mean, label: `tydzień 1: ${m2(w1.mean)}`, tag: 'tydzien1', lift: 0.8 });
  if (which.includes(4)) out.push({ range: WEEK4, value: w4.mean, label: `tydzień 4: ${m2(w4.mean)}`, tag: 'tydzien4', lift: 4.6 - w4.mean });
  return out;
};
const fitCell = (f: Fit): string => `${m2(f.longRun)} min (${intervalText(f.lower, f.upper)})`;
function rowsOf(s: State): TableRow[] {
  const { w1, w4 } = stats(s), rows: TableRow[] = [{ header: `tydzień 1 (dni ${rangeText(WEEK1)})`, value: `${m2(w1.mean)} min`, truth: `${m2(WEEK1_TRUTH)} min`, tag: 'tydzien1' }];
  if (s.stage >= 3) rows.push({ header: `tydzień 4 (dni ${rangeText(WEEK4)})`, value: `${m2(w4.mean)} min`, truth: `${m2(WEEK4_TRUTH)} min`, tag: 'tydzien4' });
  if (s.stage >= 4) {
    const f = fitOf(s);
    rows.push({ header: 'efekt trwały (krzywa)', value: fitCell(f), truth: `${m2(SEGMENT.sustained)} min`, tag: 'trwaly' }, { header: 'półokres nowości', value: daysOf(f.halfLife), truth: daysOf(SEGMENT.half), tag: 'krzywa' });
  }
  if (s.stage >= 5) rows.push({ header: `grupa wstrzymana (dni ${HOLD_FROM}–${HOLD_TO})`, value: `${m2(s.a.hold.effect)} min (${intervalText(s.a.hold.lower, s.a.hold.upper)})`, truth: `${m2(SEGMENT.sustained)} min`, tag: 'wstrzymana' });
  return rows;
}

// ───────────── obrazy etapów ─────────────
function view(s: State, env: Env): SceneSpec {
  const a = s.a, truth = Boolean(env.params.truth), withTruth = (e: LegendEntry[]): LegendEntry[] => (truth ? [...e, L_TRUTH] : e);
  const overlays = s.stage >= 1 ? [tableOverlay(rowsOf(s), truth)] : undefined;
  switch (s.stage) {
    case 0: return plotScene({ xTitle: XT, analysis: a, caption: 'Oś pozioma: dni od pierwszego kontaktu gracza ze zmianą. Oś pionowa: o ile minut dziennie więcej grają gracze z wariantem B.' });
    case 1: return plotScene({ xTitle: XT, analysis: a, expo: { to: WEEK1[1] }, weeks: weeks(s, [1]), overlays, caption: 'Niebieskie kropki: efekt w kolejnych dniach od pierwszego kontaktu. Pomarańczowy pas: ich średnia.' });
    case 2: return plotScene({ xTitle: XT, analysis: a, expo: { to: SHOW2 }, cal: { to: SHOW2 }, weeks: weeks(s, [1]), legend: [L_EXPO, L_CAL], overlays, caption: 'Te same dane po dniu ekspozycji (niebieskie) i po dniu kalendarza (szare). Wielkość kropki: liczba aktywnych graczy.' });
    case 3: return plotScene({ xTitle: XT, analysis: a, expo: { to: 35 }, cal: { to: 35 }, weeks: weeks(s, [1, 4]), legend: [L_EXPO, L_CAL], overlays, caption: 'Pasy: średnia tygodnia 1 i tygodnia 4. Szare kropki opadają wolniej niż niebieskie.' });
    case 4: return plotScene({ xTitle: XT, analysis: a, expo: { to: 35 }, fit: s.fit, truth, legend: withTruth([L_EXPO, L_FIT]), overlays, caption: 'Linia ciągła: krzywa dopasowana do dni z danymi. Przerywana: jej przedłużenie. Pozioma przerywana: efekt trwały.' });
    case 5: return plotScene({ chart: HOLD, xTitle: XT, analysis: a, expo: { to: 35 }, fit: s.fit14, truth, legend: withTruth([L_EXPO, L_FIT]), overlays,
      extra: holdActors(a, `wdrożeni: ${fmtPct(1 - HOLD_SHARE_DEFAULT)} graczy, ze zmianą`, `grupa wstrzymana: ${fmtPct(HOLD_SHARE_DEFAULT)} graczy, bez zmiany`),
      caption: 'Pas na wykresie: okno pomiaru. Dwa pasy pod wykresem: wdrożeni i grupa wstrzymana w czasie.' });
    default: return plotScene({ xTitle: XT, analysis: a, expo: { to: 35 }, fit: s.fit14, weeks: weeks(s, [1]), truth, legend: withTruth([L_EXPO, L_FIT]), overlays, caption: 'Pas: średnia z tygodnia 1. Pozioma przerywana: efekt trwały. Różnica między nimi to nowość.' });
  }
}

/** Krok 2: dni 7–13 przesuwają się z wysokości „po kalendarzu" na wysokość „po ekspozycji", szare kropki wchodzą. */
function morph(s: State, p: number): SceneSpec {
  const a = s.a, cal = new Map(dotRows(a.calendar, 0, SHOW2).map((r) => [r.d, r]));
  const rows = dotRows(a.exposure, 0, SHOW2).map((r) => (r.d <= WEEK1[1] ? r : { ...r, y: lerp(cal.get(r.d)?.y ?? r.y, r.y, p), g: Math.max(0.001, p) }));
  return plotScene({ xTitle: XT, analysis: a, expo: { to: SHOW2, rows }, cal: { to: SHOW2, opacity: Math.max(0.001, p) }, weeks: weeks(s, [1]),
    legend: [{ ...L_EXPO, opacity: p }, { ...L_CAL, opacity: p }], overlays: [tableOverlay(rowsOf(s), false)], caption: 'Dni od 7. przesuwają się z wysokości „po kalendarzu” na wysokość „po ekspozycji”.' });
}

// ───────────── wzory ─────────────
function weekFormula(w: ReturnType<typeof weekStat>, label: string, tag: string): LiveFormula {
  return { result: T(label, w.mean, m2(w.mean), tag), expr: [T('suma dziennych efektów', w.sum, m2(w.sum), 'dzien'), '/', T('liczba dni', w.values.length, fmtInt(w.values.length))] };
}
function ratioFormula(s: State): LiveFormula {
  const { w1, w4 } = stats(s), r = share(s);
  return { result: T('część efektu z tygodnia 1, która zostaje', r, fmtPct(r)), expr: [T('efekt tygodnia 4', shown(w4.mean), m2(w4.mean), 'tydzien4'), '/', T('efekt tygodnia 1', shown(w1.mean), m2(w1.mean), 'tydzien1')] };
}
const exampleOf = (f: Fit): { rest: number; total: number } => {
  const rest = shown(remaining(EX_DAY, f.halfLife));
  return { rest, total: shown(shown(f.longRun) + shown(f.novelty) * rest) };
};

// ───────────── predykcja ─────────────
export const PREDICT_W4 = '14.19-p-tydzien4';
const predictW4: PredictTask = {
  kind: 'predykcja', id: PREDICT_W4, title: 'efekt w 4. tygodniu',
  prompt: 'Na wykresie widać pierwsze dwa tygodnie ekspozycji (dni 0–13), ułożone po dniu ekspozycji. Pomarańczowy pas pokazuje średni efekt tygodnia 1. **Ile wyniesie średni efekt w 4. tygodniu ekspozycji (dni 21–27)?** Ustaw suwak na oko.',
  input: { type: 'slider', min: 0, max: 6, step: 0.1, format: (v) => `${fmtFixed(v, 1)} min` },
  hints: ['Efekt z pierwszych dni zawiera ciekawość nowej mapy. Zastanów się, co z niej zostaje po czterech tygodniach.',
    'Dodatek nowości słabnie o połowę co kilka dni, ale nie cały efekt jest nowością: zmiana może też po prostu działać.',
    `Prawdziwy efekt w dniu 0 to ${fmtNum(SEGMENT.sustained + SEGMENT.novelty)}, w dniu ${fmtInt(SEGMENT.half)} to ${fmtNum(SEGMENT.sustained + SEGMENT.novelty / 2)}, w dniu ${fmtInt(2 * SEGMENT.half)} to ${fmtNum(SEGMENT.sustained + SEGMENT.novelty / 4)}. W tygodniu 4 dodatek nowości jest bliski zera i zostaje część stała: średnio ${m2(WEEK4_TRUTH)}.`],
  explanation: 'Po czterech tygodniach ekspozycji dodatek nowości prawie znika i zostaje głównie stała część efektu.',
  reveal: (answer, state) => {
    const st = stats(state as State), g = Number(answer), v = week4Verdict(g, st.w1.mean);
    const off = Math.abs(st.w4.mean - WEEK4_TRUTH) > 0.4;
    const comment = v === 'trafione'
      ? (off ? 'Zgadza się z rachunkiem z krzywej. W tym losowaniu późne dni wyszły inaczej, bo aktywnych graczy jest mało i dzienne efekty są rozrzucone.' : 'Dobre oko: nowość słabnie i zostaje to, co stałe.')
      : g <= 0.3 ? 'Nowość mija, ale nie cała zmiana jest nowością: po jej wygaśnięciu zostaje stała część efektu.'
        : Math.abs(g - st.w1.mean) < Math.abs(g - WEEK4_TRUTH) ? 'Tak wysoko leży efekt z tygodnia 1, a w nim jest jeszcze sporo nowości.'
          : v === 'blisko' ? 'Kierunek dobry, rachunek niedokładny: dodatek nowości po czterech tygodniach jest już bliski zera.' : 'Za daleko od tego, co zostaje po wygaśnięciu nowości.';
    return { truthText: `${m2(st.w4.mean)} min w tym losowaniu (prawdziwie ${m2(WEEK4_TRUTH)} min)`, verdict: v, comment };
  },
  samples: { correct: Math.round(WEEK4_TRUTH * 10) / 10, wrong: Math.round(WEEK1_TRUTH * 10) / 10 },
};

// ───────────── kroki ─────────────
const steps: Array<Step<State>> = [
  { id: 'tydzien', title: 'Średnia z pierwszego tygodnia',
    what: (s) => {
      const w = stats(s).w1;
      return `Nowa mapa Areny trafiła do wariantu B. Dla każdego dnia od pierwszego kontaktu gracza z mapą liczymy różnicę: średni czas gry w B minus średni czas gry w A wśród graczy aktywnych tego dnia. Dni ${rangeText(WEEK1)} dają ${fmtCount(w.values.length, 'różnicę', 'różnice', 'różnic')}: ${w.values.map((v) => m2(v)).join('; ')} min. Suma dziennych efektów = ${sumText(w.values)} = ${m2(w.sum)}. Efekt tygodnia 1 = ${m2(w.sum)} / ${w.values.length} = ${m2(w.mean)} min dziennie. To liczba, którą zespół chce zapisać jako „+${fmtNum(WEEK1_TRUTH, 1)} min na stałe”. Prawdziwa średnia z tych dni (bez losowania) to ${m2(WEEK1_TRUTH)}.`;
    },
    why: `To liczba z nagłówka raportu. Czy opisuje zmianę, czy tylko jej pierwszy tydzień? W kroku ${stepNo('os')} ułożymy te same dane na dwa sposoby, żeby to sprawdzić.`,
    formulas: (s) => [weekFormula(stats(s).w1, 'efekt tygodnia 1', 'tydzien1')], apply: (s) => ({ ...s, stage: 1 }) },
  { id: 'os', title: 'Dzień ekspozycji zamiast kalendarza',
    what: (s) => {
      const ex = s.a.exposure[SHOW2], ca = s.a.calendar[SHOW2];
      const lead = Number.isFinite(ex.effect) && Number.isFinite(ca.effect) && ca.effect > ex.effect ? 'szara kropka leży wyżej niż niebieska' : 'obie kropki leżą blisko siebie';
      return `Gracze trafiają na nową mapę w różnych dniach testu. Dlatego układamy wyniki według [[dzień ekspozycji|dnia ekspozycji]] (exposure day): ile dni minęło od pierwszego zetknięcia gracza ze zmianą. Przykład: dzień ekspozycji = dzień obserwacji − dzień pierwszego kontaktu = ${EX_OBS} − ${EX_FIRST} = ${EX_OBS - EX_FIRST}. Niebieskie kropki układają dane po dniu ekspozycji, szare po dniu kalendarza testu. W dniu ${SHOW2}: niebieska ${m2(ex.effect)} min, szara ${m2(ca.effect)} min, więc ${lead}. Prawdziwy efekt po dniu ekspozycji maleje od ${m2(SEGMENT.sustained + SEGMENT.novelty)} w dniu 0 do ${m2(SEGMENT.sustained + SEGMENT.novelty / 4)} w dniu ${2 * SEGMENT.half}.`;
    },
    why: `Efekt zmiany u gracza zależy od jego dnia ekspozycji, nie od dnia kalendarza. W dniu kalendarza ${SHOW2} leżą obok siebie gracze po ${fmtCount(SHOW2, 'dniu', 'dniach', 'dniach')} z mapą i tacy, którzy zaczęli wczoraj. Ich efekty się mieszają, więc szare kropki opadają wolniej. Czy umiesz z osi ekspozycji odczytać, ile zostaje po miesiącu? Zgadnij w kroku ${stepNo('predykcja')}.`,
    formulas: () => [{ result: T('dzień ekspozycji', EX_OBS - EX_FIRST, fmtInt(EX_OBS - EX_FIRST)), expr: [T('dzień obserwacji', EX_OBS, fmtInt(EX_OBS)), '−', T('dzień pierwszego kontaktu', EX_FIRST, fmtInt(EX_FIRST))] }],
    apply: (s) => ({ ...s, stage: 2 }),
    animate: { duration: 2.5, lead: 'Układamy te same dni według dnia ekspozycji.', frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : morph(next, ease(clamp01(t)))) } },
  { id: 'predykcja', title: 'Ile zostaje po miesiącu', predict: predictW4,
    what: (s) => {
      const { w1, w4, cal4 } = stats(s), r = share(s);
      return `Odsłaniamy cały miesiąc. Suma dziennych efektów w dniach ${rangeText(WEEK4)} = ${sumText(w4.values)} = ${m2(w4.sum)}. Efekt tygodnia 4 = ${m2(w4.sum)} / ${w4.values.length} = ${m2(w4.mean)} min dziennie. To ${fmtPct(r)} efektu z tygodnia 1 (${m2(w4.mean)} / ${m2(w1.mean)} = ${fmtPct(r)}). Po kalendarzu ten sam test pokazałby w dniach ${rangeText(WEEK4)} aż ${m2(cal4.mean)} min, czyli ${fmtPct(shown(cal4.mean) / shown(w1.mean))} efektu z tygodnia 1. Prawdziwy efekt w tym tygodniu to ${m2(WEEK4_TRUTH)}.`;
    },
    why: `Pytanie z nagłówka rozstrzyga dopiero oś ekspozycji, i to tylko wtedy, gdy ktoś ma za sobą cztery tygodnie ekspozycji. Późne dni są bardziej rozrzucone, bo aktywnych graczy ubywa (kropki są mniejsze). W kroku ${stepNo('krzywa')} ujmiemy spadek efektu we wzór.`,
    formulas: (s) => [weekFormula(stats(s).w4, 'efekt tygodnia 4', 'tydzien4'), ratioFormula(s)], apply: (s) => ({ ...s, stage: 3 }) },
  { id: 'krzywa', title: 'Efekt trwały i półokres', controls: ['days', 'truth'],
    what: (s, env) => {
      const f = s.fit as Fit, f14 = s.fit14 as Fit, ex = exampleOf(f), days = Number(env.params.days);
      const slider = days === DEFAULT_FIT_DAYS
        ? 'Przesuń suwak „Dni ekspozycji w dopasowaniu” na kilka dni: przedział efektu trwałego zwykle robi się wtedy dużo szerszy.'
        : `Suwak „Dni ekspozycji w dopasowaniu” ustawia ${fmtCount(f.days, 'dzień', 'dni', 'dni')} w dopasowaniu: przedział efektu trwałego ma szerokość ${m2(widthShown(f.lower, f.upper))} min wobec ${m2(widthShown(f14.lower, f14.upper))} min przy ${fmtCount(DEFAULT_FIT_DAYS, 'dniu', 'dniach', 'dniach')}.`;
      return `Dopasowujemy krzywą do dni ekspozycji 0–${f.days - 1} z całego, ${fmtInt(TEST_DAYS)}-dniowego testu: efekt(dzień) = trwały + nowość × 0,5 do potęgi (dzień / półokres). [[efekt trwały]] (long-term effect) to część efektu, która zostaje, gdy ciekawość mija. Nowość to dodatek w dniu 0, czyli [[efekt nowości]] z lekcji 11.4. [[półokres nowości]] (novelty half-life) to liczba dni, po których dodatek spada o połowę. Dni z mniejszym rozrzutem liczą się bardziej. Wynik: trwały ${m2(f.longRun)}, nowość ${m2(f.novelty)}, półokres ${daysOf(f.halfLife)}. Przykład, dzień ${EX_DAY}: dzień / półokres = ${EX_DAY} / ${fmtFixed(f.halfLife, 1)} = ${m2(EX_DAY / f.halfLife)} półokresu, ułamek nowości = 0,5 do potęgi ${m2(EX_DAY / f.halfLife)} = ${m2(ex.rest)}, efekt = ${m2(f.longRun)} + ${m2(f.novelty)} × ${m2(ex.rest)} = ${m2(ex.total)}. Przedział 95% efektu trwałego z [[bootstrap|bootstrapu]] po graczach: ${intervalText(f.lower, f.upper)}. To nie jest test trwający ${fmtCount(f.days, 'dzień', 'dni', 'dni')}: liczba aktywnych graczy nawet w dniu ekspozycji ${f.days - 1} to ${fmtInt(s.a.exposure[f.days - 1].n)}. W zadaniu 3 skrócisz cały test i zobaczysz, że przedział rośnie wtedy dużo bardziej. ${slider}`;
    },
    why: (s) => `Z pierwszych dni ekspozycji da się oszacować, dokąd efekt zmierza, ale tylko przy założeniu kształtu krzywej: przedłużenie jej poza dane to rachunek, nie pomiar (lekcja 14.8). Przy ${fmtCount((s.fit as Fit).days, 'dniu', 'dniach', 'dniach')} dopasowania przedział ma szerokość ${m2(widthShown((s.fit as Fit).lower, (s.fit as Fit).upper))} min. W kroku ${stepNo('wstrzymana')} sprawdzimy krzywą pomiarem, który niczego nie zakłada.`,
    formulas: (s) => {
      const f = s.fit as Fit, ex = exampleOf(f), out: LiveFormula[] = [{
        result: T(`efekt w dniu ${EX_DAY}`, ex.total, m2(ex.total), 'krzywa'),
        expr: [T('efekt trwały', shown(f.longRun), m2(f.longRun), 'trwaly'), '+', T('nowość', shown(f.novelty), m2(f.novelty)), '×', T('ułamek nowości 0,5 do potęgi (dzień / półokres)', ex.rest, m2(ex.rest), 'krzywa')] }];
      if (Number.isFinite(f.lower) && Number.isFinite(f.upper)) {
        out.push({ result: T('szerokość przedziału', widthShown(f.lower, f.upper), m2(widthShown(f.lower, f.upper)), 'trwaly'), expr: [T('górny koniec', shown(f.upper), m2(f.upper)), '−', T('dolny koniec', shown(f.lower), m2(f.lower))] });
      }
      return out;
    },
    apply: (s, env) => {
      const days = Number(env.params.days), fit = fitCurve(env, SEGMENT, s.a, days);
      return { ...s, stage: 4, fit, fit14: days === DEFAULT_FIT_DAYS ? fit : fitCurve(env, SEGMENT, s.a, DEFAULT_FIT_DAYS) };
    } },
  { id: 'wstrzymana', title: 'Grupa wstrzymana na długo', controls: ['truth'],
    what: (s) => {
      const h = s.a.hold, f = s.fit14 as Fit, wh = widthShown(h.lower, h.upper), wf = widthShown(f.lower, f.upper);
      const cmp = wh > wf ? `szerszy niż z krzywej (${m2(wh)} wobec ${m2(wf)}), bo grupa wstrzymana jest mała` : `tym razem nie szerszy niż z krzywej (${m2(wh)} wobec ${m2(wf)}), choć grupa wstrzymana jest mała`;
      return `Krzywa to model, a nam zależy na pomiarze. Po decyzji o wdrożeniu [[grupa wstrzymana]] (holdout group), czyli ${fmtPct(HOLD_SHARE_DEFAULT)} graczy, zostaje bez zmiany przez ${fmtCount(HOLD_TO, 'dzień', 'dni', 'dni')}, a reszta ją dostaje. Różnica między wdrożonymi a grupą wstrzymaną w dniach ${HOLD_FROM}–${HOLD_TO} mierzy efekt trwały bez założeń o kształcie krzywej: w tym losowaniu ${m2(h.effect)} min (${intervalText(h.lower, h.upper)}). Grupa wstrzymana to ${fmtCount(h.players, 'gracz', 'gracze', 'graczy')}. Przedział jest ${cmp}.`;
    },
    why: 'Krzywa jest modelem, grupa wstrzymana jest pomiarem (lekcja 11.15). Pomiar niczego nie zakłada, ale kosztuje: część graczy długo nie dostaje zmiany, a przedział jest szeroki. Dopiero zgodność krzywej i pomiaru pozwala raportować efekt trwały z większą pewnością.',
    formulas: (s) => {
      const h = s.a.hold;
      return Number.isFinite(h.lower) ? [{ result: T('szerokość przedziału z grupy wstrzymanej', widthShown(h.lower, h.upper), m2(widthShown(h.lower, h.upper)), 'wstrzymana'), expr: [T('górny koniec', shown(h.upper), m2(h.upper)), '−', T('dolny koniec', shown(h.lower), m2(h.lower))] }] : [];
    },
    apply: (s) => ({ ...s, stage: 5 }) },
  { id: 'odpowiedz', title: 'Odpowiedź', controls: ['truth'],
    what: (s) => {
      const { w1, w4 } = stats(s), f = s.fit14 as Fit, h = s.a.hold;
      return `Nie: z ${m2(w1.mean)} min z pierwszego tygodnia po miesiącu zostaje ${m2(w4.mean)} min dziennie, czyli ${fmtPct(share(s))}. Krzywa wskazuje efekt trwały ${m2(f.longRun)} min (${intervalText(f.lower, f.upper)}), a grupa wstrzymana ${m2(h.effect)} min (${intervalText(h.lower, h.upper)}). Reszta to ciekawość nowej mapy, która słabnie o połowę co ${daysOf(f.halfLife)} (${daysOf(f.halfLife) === daysOf(SEGMENT.half) ? 'tyle samo co naprawdę' : `naprawdę co ${daysOf(SEGMENT.half)}`}). W raporcie piszemy efekt trwały z krzywej po dniach ekspozycji, z przedziałem, i potwierdzenie z grupy wstrzymanej, a nie średnią z pierwszego tygodnia ani wykres po kalendarzu.`;
    },
    why: 'Średnia z tygodnia 1 opisuje okres nowości, wykres po kalendarzu miesza dni ekspozycji, a efekt trwały mówi, co zespół naprawdę dostanie. W pułapkach zobaczysz, jak oś kalendarza zawyża późny efekt i jak [[efekt oswajania się]] (primacy effect) odwraca kierunek.',
    formulas: (s) => [ratioFormula(s)], apply: (s) => ({ ...s, stage: 6 }) },
];
if (steps.some((s, k) => s.id !== STEP_ORDER[k])) throw new Error('Lekcja 14.19: STEP_ORDER nie zgadza się z krokami.');

const lesson: Lesson<State> = {
  id: '14.19', title: `W pierwszym tygodniu +${fmtNum(WEEK1_TRUTH, 1)} minuty gry. Ile zostanie po miesiącu?`, part: 14, level: 'pogłębienie', requires: ['14.18', '11.4'], defaultSeed: DEFAULT_SEED_14_19,
  question: `Nowa mapa Areny w [[eksperyment A/B|teście A/B]]: w pierwszym tygodniu gracze z wariantem B grali średnio o **${fmtNum(WEEK1_TRUTH, 1)} minuty dziennie** dłużej. Zespół chce raportować „+${fmtNum(WEEK1_TRUTH, 1)} min dziennie na stałe”. Część graczy zagląda do nowej mapy z ciekawości i po kilku dniach wraca do starych nawyków. Czy różnica z pierwszego tygodnia przetrwa miesiąc i jak to sprawdzić, zanim minie rok?`,
  params: [
    { id: 'days', label: 'Dni ekspozycji w dopasowaniu', help: 'Ile pierwszych dni ekspozycji bierze udział w dopasowaniu krzywej.', kind: 'slider', default: DEFAULT_FIT_DAYS, min: 7, max: 35, step: 1, format: (v) => fmtCount(v, 'dzień', 'dni', 'dni') },
    { id: 'truth', label: 'Prawda', help: 'Pokaż prawdziwy efekt ze świata (linia i druga kolumna tabeli).', kind: 'toggle', default: false },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

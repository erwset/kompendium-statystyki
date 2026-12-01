/**
 * Lekcja 14.23 — ocena prognoz na historii: kroczące okno, MAE, MAPE i jego pułapka, porównanie z naiwną,
 * test porównania błędów, pokrycie pasa. Świat (kroki 1–2) z ziarna, kroki 3–8 na stałych z raportu oceny.
 */
import { ease, phase as phaseOf } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtP, fmtPct } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  COVER, C_BAND, C_EVENING, DAILY_DIFF, DEFAULT_SEED_X, DM_DIGITS, EVAL_DAYS, EVAL_HOURS, EXPECTED_IN, HIT_MARGIN, HIT_SD, HOURS, LEVEL, METHODS,
  METHOD_NAME, NIGHT_CUT, SIX_HOURS, SIX_TRUTH, SQRT_DAYS, absErr6, bestOf, coverShare, dayIdx6, dmP, dmSe, dmZ,
  evalMae, evalMape, HIT_K, mae6, round, mae6Shown, mape6, pctErr6, pctSum6, rel6, stepNo, trainMae, worldCover, worldData, worldDiff, type MethodId, type WorldData,
} from './model';
import { fmtHour, fmtMae, fmtPctPts, methodTable, reportScene, worldScene } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; w: WorldData }

const selOf = (env: Env): MethodId => (METHODS.includes(env.params.sel as MethodId) ? (env.params.sel as MethodId) : 'B');
const futureOn = (env: Env): boolean => env.params.przyszlosc === true;
const firstDay = (w: WorldData): number => w.initial / HOURS;
const lastDay = (w: WorldData): number => w.y.length / HOURS;
const rec = (f: (m: MethodId) => string): Record<MethodId, string> => ({ A: f('A'), B: f('B'), C: f('C') });
/** „C (4,33), potem B (6,50), na końcu A (11,11)” — od najmniejszej wartości. */
function ranking(values: Record<MethodId, number>): string {
  const order = [...METHODS].sort((a, b) => values[a] - values[b]);
  return `${order[0]} (${fmtMae(values[order[0]])}), potem ${order[1]} (${fmtMae(values[order[1]])}), na końcu ${order[2]} (${fmtMae(values[order[2]])})`;
}
const trainOf = (w: WorldData): Record<MethodId, number> => ({ A: trainMae(w, 'A'), B: trainMae(w, 'B'), C: trainMae(w, 'C') });
const evalOf = (w: WorldData): Record<MethodId, number> => ({ A: evalMae(w, 'A'), B: evalMae(w, 'B'), C: evalMae(w, 'C') });

const CAPTION: Record<number, string> = {
  0: 'Niebieskie kropki: liczba sesji serwera 4 w każdej godzinie.',
  1: 'Linie na lewo od kreski „dziś” to dopasowanie prognoz do historii, której się uczyły.',
  2: 'Każda doba prognozowana tylko z przeszłości; słupki pod osią to średnia pomyłka doby.',
  3: 'Odcinek od prawdy do prognozy to pomyłka tej godziny w sesjach.',
  4: 'Te same odcinki, liczby to pomyłki w procentach prawdy.',
  5: 'Szare tło: godziny nocne, w których prawda jest mała.',
  6: 'Tabela: błąd każdej prognozy podzielony przez błąd prognozy naiwnej.',
  7: 'Tabela: porównanie dzień po dniu z prognozą naiwną.',
  8: 'Paski: ile z godzin oceny wpadło do pasa 95%, ile pod i ile nad nim.',
  9: 'Cały raport: błąd w sesjach, porównanie z naiwną i pokrycie pasa.',
};

function worldTableOf(s: State, env: Env) {
  const w = s.w;
  if (s.phase === 1) {
    const rows = [{ header: 'średnia pomyłka na historii', cells: rec((m) => fmtMae(trainMae(w, m))) }];
    if (futureOn(env)) rows.push({ header: `na kolejnych ${fmtInt(EVAL_DAYS)} dobach`, cells: rec((m) => fmtMae(evalMae(w, m))) });
    return methodTable('Średnia pomyłka w sesjach na godzinę', rows);
  }
  return methodTable('Ocena kroczącym oknem', [{ header: `średnia pomyłka, ${fmtCount(EVAL_HOURS, 'godzina', 'godziny', 'godzin')}`, cells: rec((m) => fmtMae(evalMae(w, m))) }]);
}

function view(s: State, env: Env): SceneSpec {
  const sel = selOf(env), w = s.w;
  if (s.phase <= 2) {
    return worldScene(w, {
      today: s.phase === 2 ? lastDay(w) : firstDay(w), revealed: s.phase === 2 ? EVAL_DAYS : 0, fits: s.phase === 1,
      table: s.phase === 0 ? null : worldTableOf(s, env), caption: CAPTION[s.phase], sel,
    });
  }
  const cover = s.phase >= 8 ? 1 : 0;
  return reportScene({ phase: s.phase, sel, six: 1 - cover, grow: cover, cover, caption: CAPTION[s.phase] });
}

const setup = (env: Env): State => ({ phase: 0, w: worldData(env) });

// ─────────────────────────── wzory ───────────────────────────

const errSumText = (m: MethodId): string => absErr6(m).map((e) => fmtInt(e)).join(' + ');
function maeFormula(m: MethodId): LiveFormula {
  const s = absErr6(m).reduce((a, b) => a + b, 0);
  return {
    result: { label: `MAE ${m}`, value: mae6Shown(m), text: fmtMae(mae6(m)), tag: `m-${m}` },
    expr: [{ label: `suma pomyłek ${m} (${errSumText(m)})`, value: s, text: fmtInt(s), tag: 'blad' }, '/', { label: 'liczba godzin', value: SIX_TRUTH.length, text: fmtInt(SIX_TRUTH.length) }],
  };
}
function mapeFormula(m: MethodId, dayOnly: boolean): LiveFormula {
  const n = dayOnly ? dayIdx6.length : SIX_TRUTH.length;
  return {
    result: { label: `${dayOnly ? 'MAPE bez nocy' : 'MAPE'} ${m} [%]`, value: mape6(m, dayOnly), text: fmtFixed(mape6(m, dayOnly), 1), tag: `m-${m}` },
    expr: [{ label: `suma błędów procentowych ${m}`, value: pctSum6(m, dayOnly), text: fmtFixed(pctSum6(m, dayOnly), 1), tag: 'blad' }, '/', { label: 'liczba godzin', value: n, text: fmtInt(n) }],
  };
}
const relFormula = (m: MethodId): LiveFormula => ({
  result: { label: `${m} względem naiwnej`, value: rel6(m), text: fmtFixed(rel6(m), 2), tag: `m-${m}` },
  expr: [{ label: `MAE ${m}`, value: mae6Shown(m), text: fmtMae(mae6Shown(m)) }, '/', { label: 'MAE naiwnej A', value: mae6Shown('A'), text: fmtMae(mae6Shown('A')) }],
});
const zFormula = (m: 'B' | 'C'): LiveFormula => ({
  result: { label: `z dla A − ${m}`, value: dmZ(m), text: fmtFixed(dmZ(m), DM_DIGITS), tag: `m-${m}` },
  expr: [{ label: `średnia różnica dziennego MAE A − ${m}`, value: DAILY_DIFF[m].mean, text: fmtFixed(DAILY_DIFF[m].mean, 1) }, '/', { label: 'błąd tej średniej', value: dmSe(m), text: fmtFixed(dmSe(m), 2) }],
});
const coverFormula = (m: MethodId): LiveFormula => ({
  result: { label: `pokrycie ${m}`, value: coverShare(m), text: fmtPctPts(coverShare(m) * 100), tag: `m-${m}` },
  expr: [{ label: 'godziny w pasie', value: COVER[m].inside, text: fmtInt(COVER[m].inside), tag: 'w-pasie' }, '/', { label: 'wszystkie godziny', value: EVAL_HOURS, text: fmtInt(EVAL_HOURS) }],
});

// ─────────────────────────── teksty pomocnicze ───────────────────────────

const maeLine = (m: MethodId): string => `${m}: (${errSumText(m)}) / ${fmtInt(SIX_TRUTH.length)} = ${fmtInt(absErr6(m).reduce((a, b) => a + b, 0))} / ${fmtInt(SIX_TRUTH.length)} = ${fmtMae(mae6(m))}`;
const mapeLine = (m: MethodId, dayOnly: boolean): string => {
  const n = dayOnly ? dayIdx6.length : SIX_TRUTH.length;
  return `${m} ${fmtFixed(pctSum6(m, dayOnly), 1)} / ${fmtInt(n)} = ${fmtFixed(mape6(m, dayOnly), 1)}`;
};
const mapeValues = (dayOnly = false): Record<MethodId, number> => ({ A: mape6('A', dayOnly), B: mape6('B', dayOnly), C: mape6('C', dayOnly) });
const maeValues = (): Record<MethodId, number> => ({ A: mae6Shown('A'), B: mae6Shown('B'), C: mae6Shown('C') });
const bestMape = (): MethodId[] => bestOf(mapeValues(), 1);
const bestMae = (): MethodId[] => bestOf(maeValues(), 2);
const night = SIX_TRUTH.map((t, i) => (t < NIGHT_CUT ? i : -1)).filter((i) => i >= 0);
const iLast = SIX_TRUTH.length - 1;
const pctOf = (err: number, truth: number): string => `${fmtInt(err)} / ${fmtInt(truth)} = ${fmtPct(err / truth)}`;

type Diff = { mean: number; sd: number; z: number };
const SURE_Z = 1.96;
/** Zdanie o teście par policzonym na dobowych MAE z losowania na scenie (krok 7). */
export function worldDiffText(wB: Diff, wC: Diff): string {
  const same = ([['B', wB], ['C', wC]] as const).every(([m, d]) => (Math.abs(d.z) > SURE_Z) === (Math.abs(dmZ(m)) > SURE_Z));
  const head = `W tym losowaniu ze sceny: A − B średnio ${fmtFixed(wB.mean, 2)}, z = ${fmtFixed(wB.z, 1)}; A − C średnio ${fmtFixed(wC.mean, 2)}, z = ${fmtFixed(wC.z, 1)}.`;
  return same ? `${head} Wniosek ten sam.` : `${head} Tu wniosek wychodzi inny niż w raporcie: przy ${fmtInt(EVAL_DAYS)} dobach oceny z waha się między losowaniami, więc granicę ${fmtFixed(SURE_Z, 2)} czytamy ostrożnie.`;
}
/** Zdanie o pokryciu pasów w losowaniu ze sceny (krok 8). */
export function worldCoverText(w: WorldData): string {
  return `W tym losowaniu ze sceny: ${METHODS.map((m) => `${m} ${fmtPctPts(worldCover(w, m).coverage * 100)}`).join(', ')}.`;
}

export const PREDICT_MAPE = '14.23-p-mape';
const predictMape: PredictTask = {
  kind: 'predykcja', id: PREDICT_MAPE, title: 'Która prognoza ma najmniejszy błąd w procentach',
  prompt: 'Teraz każdą pomyłkę dzielimy przez prawdę tej godziny i wyrażamy w procentach, a potem uśredniamy godziny z tabeli. **Która prognoza wypadnie najlepiej w tej mierze?**',
  input: { type: 'choice', options: METHODS.map((m) => ({ id: m, text: `${m} — ${METHOD_NAME[m]}` })) },
  hints: [
    'Spójrz, w których godzinach prawda jest bardzo mała.',
    'Pomyłka o 2 sesje przy prawdzie 3 to dużo procent, przy prawdzie 120 prawie nic.',
    'Policz procenty w nocnych godzinach dla każdej prognozy: tam rozstrzyga się średnia.',
  ],
  explanation: 'Średnia z procentów dzieli każdą pomyłkę przez prawdę, więc nocne godziny z kilkoma sesjami ważą najwięcej. Prognoza, która trafia w nocy, wygrywa tę miarę nawet z dużymi pomyłkami wieczorem.',
  reveal: (answer) => {
    const best = bestMape(), a = String(answer) as MethodId, vals = mapeValues();
    const truthText = `${fmtList(best)}: ${best.map((m) => `${fmtPctPts(vals[m])}`).join(', ')}`;
    if (best.includes(a)) return { truthText, verdict: 'trafione', comment: `Tak. ${a} trafia w nocy, a tam procenty są największe. Jej MAE (${fmtMae(mae6Shown(a))}) wcale nie jest najmniejszy.` };
    if (bestMae().includes(a)) {
      return { truthText, verdict: 'daleko', comment: `${a} ma najmniejszy MAE, ale procenty ważą godziny nierówno: o ${fmtHour(SIX_HOURS[night[0]])} pomyłka ${a} o ${fmtInt(absErr6(a)[night[0]])} sesje to aż ${fmtPctPts(pctErr6(a)[night[0]])}.` };
    }
    return { truthText, verdict: 'daleko', comment: `${a} myli się w nocy o kilka sesji, a w nocy każda sesja to dziesiątki procent. Dlatego ma tu najgorszy wynik (${fmtPctPts(vals[a])}).` };
  },
  samples: { correct: bestMape()[0], wrong: bestMae().find((m) => !bestMape().includes(m)) ?? 'A' },
};

// ─────────────────────────── kroki ───────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'uczace', title: 'Dlaczego nie na historii, na której model się uczył', controls: ['sel', 'przyszlosc'],
    what: (s, env) => {
      const w = s.w, base = `Na lewo od kreski „dziś” leży ${fmtCount(firstDay(w), 'doba', 'doby', 'dób')} historii: to [[dane uczące]] (training data). Trzy prognozy dopasowujemy do nich i liczymy średnią pomyłkę w sesjach na godzinę (tabela). W tym losowaniu najlepiej pasuje ${ranking(trainOf(w))}. Linia C na historii to bardzo ciasne dopasowanie zespołu: w każdej godzinie średnia z tej godziny i dwóch sąsiednich, więc częściowo widzi samą prawdę.`;
      return futureOn(env)
        ? `${base}\n\nDrugi wiersz tabeli to te same prognozy na kolejnych ${fmtInt(EVAL_DAYS)} dobach, których nie widziały: ${ranking(evalOf(w))}.`
        : `${base}\n\nWłącz „pokaż błąd na przyszłości”, żeby zobaczyć, jak te same prognozy radzą sobie na dobach, których nie widziały.`;
    },
    formulas: (s) => {
      const w = s.w, best = bestOf(trainOf(w), 2)[0], n = w.fit[best].length, total = round(trainMae(w, best) * n, 1);
      return [{ result: { label: `średnia pomyłka ${best} na historii`, value: total / n, text: fmtMae(total / n), tag: `m-${best}` }, expr: [{ label: `suma pomyłek ${best} na historii`, value: total, text: fmtFixed(total, 1) }, '/', { label: 'liczba godzin historii z dopasowaniem', value: n, text: fmtInt(n) }] }];
    },
    why: `Ocena na danych, które model widział, nagradza dopasowanie do szumu, czyli [[przeuczenie]] (overfitting, lekcja 9.13). Model, który najlepiej pasuje do historii, wcale nie musi najlepiej prognozować. Dlatego prognozę oceniamy tylko na przyszłości, której nie widziała. Jak to zrobić uczciwie na historii, pokazuje krok ${stepNo('okno')}.`,
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'okno', title: 'Kroczące okno', controls: ['sel'],
    what: (s) => `Kreska „dziś” startuje na końcu doby ${fmtInt(firstDay(s.w))}. W każdej z ${fmtInt(EVAL_DAYS)} dób: (a) uczymy prognozy na wszystkim do północy, (b) prognozujemy następne ${fmtCount(HOURS, 'godzinę', 'godziny', 'godzin')}, (c) odsłaniamy prawdę, (d) zapisujemy błędy (słupki pod osią), (e) przesuwamy kreskę o dobę. To [[ocena kroczącym oknem]] (rolling-origin evaluation, backtest). Porównań: ${fmtInt(EVAL_DAYS)} × ${fmtInt(HOURS)} = ${fmtInt(EVAL_HOURS)}.\n\nW tym losowaniu średnia pomyłka w całej ocenie: ${ranking(evalOf(s.w))}.`,
    why: `W każdej dobie prognoza jest w tej samej sytuacji co na produkcji: zna tylko przeszłość ([[podział po czasie]], lekcja 14.16). ${fmtCount(EVAL_DAYS, 'doba', 'doby', 'dób')} daje ${fmtCount(EVAL_HOURS, 'porównanie', 'porównania', 'porównań')} zamiast jednego. Teraz trzeba je streścić miarą.`,
    formulas: () => [{ result: { label: 'porównań', value: EVAL_HOURS, text: fmtInt(EVAL_HOURS) }, expr: [{ label: 'doby oceny', value: EVAL_DAYS, text: fmtInt(EVAL_DAYS) }, '×', { label: 'godziny w dobie', value: HOURS, text: fmtInt(HOURS) }] }],
    apply: (s) => ({ ...s, phase: 2 }),
    animate: {
      duration: 5, lead: 'Kreska „dziś” przesuwa się doba po dobie, a za nią odsłaniamy prawdę i błędy.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const r = EVAL_DAYS * ease(t), w = next.w;
        return worldScene(w, { today: firstDay(w) + r, revealed: r, fits: false, table: worldTableOf({ ...next, phase: 1 }, env), caption: CAPTION[2], sel: selOf(env) });
      },
    },
  },
  {
    id: 'mae', title: 'Średni błąd bezwzględny', controls: ['sel'],
    what: (s) => `Bierzemy ${fmtCount(SIX_TRUTH.length, 'godzinę', 'godziny', 'godzin')} jednej doby z oceny. Od prawdy do prognozy rysujemy odcinek: to pomyłka w sesjach, bez znaku. Średnia tych pomyłek to [[średni błąd bezwzględny]] (mean absolute error, MAE): suma pomyłek / liczba godzin. ${maeLine('A')}; ${maeLine('B')}; ${maeLine('C')}.\n\nW całej ocenie z kroku ${stepNo('okno')} (w tym losowaniu): ${ranking(evalOf(s.w))}.`,
    why: 'Pomyłka w sesjach na godzinę to jednostka, w której autoskalowanie płaci: za mało instancji to gracze bez miejsca, za dużo to opłacone puste maszyny. Raport C chwali się jednak inną liczbą, procentową.',
    formulas: () => METHODS.map(maeFormula),
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'mape', title: 'Błąd procentowy', predict: predictMape, controls: ['sel'],
    what: () => {
      const b = bestMape(), i0 = night[0];
      return `Błąd procentowy godziny = |prawda − prognoza| / prawda × 100% (pionowe kreski: pomyłka bez znaku). O ${fmtHour(SIX_HOURS[i0])} dla A: ${pctOf(absErr6('A')[i0], SIX_TRUTH[i0])}. [[średni bezwzględny błąd procentowy]] (mean absolute percentage error, MAPE) to średnia tych procentów. Suma procentów / liczba godzin: ${mapeLine('A', false)}; ${mapeLine('B', false)}; ${mapeLine('C', false)}.\n\nNajmniejszy MAPE ma ${fmtList(b)}, choć jej MAE (${fmtMae(mae6Shown(b[0]))}) ${mae6Shown(b[0]) === mae6Shown('A') ? 'jest równy MAE prognozy naiwnej' : 'nie jest najmniejszy'}.`;
    },
    why: `Procenty dobrze brzmią w raporcie i wydają się porównywalne między godzinami. Ale ważą godziny bardzo nierówno. Krok ${stepNo('male')} pokazuje, skąd bierze się ta kolejność.`,
    formulas: () => METHODS.map((m) => mapeFormula(m, false)),
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'male', title: 'Pułapka małych wartości', controls: ['sel'],
    what: () => {
      const i0 = night[0];
      return `O ${fmtHour(SIX_HOURS[i0])} prawda to ${fmtCount(SIX_TRUTH[i0], 'sesja', 'sesje', 'sesji')}. B myli się o ${fmtInt(absErr6('B')[i0])}, czyli ${pctOf(absErr6('B')[i0], SIX_TRUTH[i0])}. C trafia dokładnie: ${pctOf(absErr6('C')[i0], SIX_TRUTH[i0])}. O ${fmtHour(SIX_HOURS[iLast])} C myli się o ${fmtCount(absErr6('C')[iLast], 'sesję', 'sesje', 'sesji')}, czyli tylko ${pctOf(absErr6('C')[iLast], SIX_TRUTH[iLast])}.\n\nBez godzin z prawdą poniżej ${fmtInt(NIGHT_CUT)} (szare tło) MAPE wynosi: ${mapeLine('A', true)}; ${mapeLine('B', true)}; ${mapeLine('C', true)}. Najlepsza jest wtedy ${fmtList(bestOf(mapeValues(true), 1))}.`;
    },
    why: 'MAPE nagradza trafianie tam, gdzie wartości są małe i pomyłka prawie nic nie kosztuje, a za pomyłkę o pojedyncze sesje w nocy karze dziesiątkami procent. Przy prawdzie równej zero nie da się go w ogóle policzyć (dzielenie przez zero). Potrzebna jest miara, która mówi, czy model w ogóle coś wnosi.',
    formulas: () => METHODS.map((m) => mapeFormula(m, true)),
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'naiwna', title: 'Porównanie z prognozą naiwną',
    what: () => {
      const word = (m: MethodId): string => (rel6(m) < 1 ? 'lepsza od naiwnej' : rel6(m) > 1 ? 'gorsza od naiwnej' : 'niczego nie dodaje');
      return `[[błąd względem prognozy naiwnej]] (relative MAE; skalowany wariant: MASE) = MAE prognozy / MAE prognozy naiwnej na tych samych godzinach. B: ${fmtMae(mae6Shown('B'))} / ${fmtMae(mae6Shown('A'))} = ${fmtFixed(rel6('B'), 2)}, czyli ${word('B')}. C: ${fmtMae(mae6Shown('C'))} / ${fmtMae(mae6Shown('A'))} = ${fmtFixed(rel6('C'), 2)}, czyli ${word('C')}. Poniżej 1 prognoza jest lepsza od „ta sama godzina wczoraj”, a 1 znaczy, że model niczego nie dodaje.`;
    },
    why: 'Każdy model trzeba porównać z czymś, co da się zrobić za darmo. Prognoza naiwna sezonowa ([[prognoza naiwna sezonowa]], lekcja 10.5) to jedna linijka kodu. Zostaje pytanie, czy przewaga B to nie szczęście kilku godzin.',
    formulas: () => [relFormula('B'), relFormula('C')],
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'przypadek', title: 'Czy przewaga nie jest przypadkiem',
    what: (s) => {
      const line = (m: 'B' | 'C'): string => `A − ${m}: średnia ${fmtFixed(DAILY_DIFF[m].mean, 1)}, odchylenie ${fmtFixed(DAILY_DIFF[m].sd, 1)}, błąd średniej = ${fmtFixed(DAILY_DIFF[m].sd, 1)} / ${fmtFixed(SQRT_DAYS, 2)} = ${fmtFixed(dmSe(m), 2)}, z = ${fmtFixed(DAILY_DIFF[m].mean, 1)} / ${fmtFixed(dmSe(m), 2)} = ${fmtFixed(dmZ(m), DM_DIGITS)} (p ${dmP(m) < 0.001 ? fmtP(dmP(m)) : `≈ ${fmtFixed(dmP(m), 2)}`})`;
      const verdict = (m: 'B' | 'C'): string => (Math.abs(dmZ(m)) > SURE_Z ? `przewaga ${m} nie wygląda na przypadek` : `${m} jest nie do odróżnienia od naiwnej`);
      const wB = worldDiff(s.w, 'B'), wC = worldDiff(s.w, 'C');
      return `Raport oceny serwera 4 (liczby z raportu, jak w tabeli z kroków ${stepNo('mae')}–${stepNo('naiwna')}, nie z losowania na scenie) porównuje prognozy dzień po dniu: dla każdej z ${fmtInt(EVAL_DAYS)} dób MAE prognozy naiwnej A minus MAE drugiej prognozy. ${fmtFixed(SQRT_DAYS, 2)} to pierwiastek z ${fmtInt(EVAL_DAYS)}. ${line('B')}: ${verdict('B')}. ${line('C')}: ${verdict('C')}.\n\n${worldDiffText(wB, wC)}\n\nTo [[test t dla par]] na dobowych średnich. Jego wersja dla godzin, z poprawką na to, że błędy sąsiednich godzin są podobne ([[autokorelacja]], lekcja 10.2), to [[test Diebolda–Mariano]] (Diebold–Mariano test).`;
    },
    why: 'Przy krótkiej ocenie jedna prognoza może „wygrać” samym szczęściem. Porównanie na tych samych dobach usuwa wspólny szum: trudna doba jest trudna dla obu prognoz. Zostaje ostatnia obietnica raportu: pas 95%.',
    formulas: () => [zFormula('B'), zFormula('C')],
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'pokrycie', title: 'Pokrycie pasa', controls: ['sel'],
    what: (s) => `[[pokrycie pasa]] (interval coverage) = godziny w pasie / wszystkie godziny. W raporcie: ${METHODS.map((m) => `${m} ${fmtInt(COVER[m].inside)} / ${fmtInt(EVAL_HOURS)} = ${fmtPctPts(coverShare(m) * 100)}`).join('; ')}. ${worldCoverText(s.w)}\n\nGdyby godziny były niezależne, do pasa powinno wpaść ${fmtFixed(LEVEL, 2)} × ${fmtInt(EVAL_HOURS)} = ${fmtFixed(EXPECTED_IN, 1)} godziny, z typowym rozrzutem pierwiastek z (${fmtInt(EVAL_HOURS)} × ${fmtFixed(1 - LEVEL, 2)} × ${fmtFixed(LEVEL, 2)}), czyli ${fmtFixed(HIT_SD, 2)}. Zasięg błędu (19 z 20), czyli dwa typowe rozrzuty: ${fmtInt(HIT_K)} × ${fmtFixed(HIT_SD, 2)} = ${fmtFixed(HIT_MARGIN, 1)} godziny. Godziny są jednak skorelowane, więc prawdziwa granica jest szersza i ta liczba jest tylko orientacyjna.`,
    why: () => `Pas obiecuje ${fmtPct(LEVEL)}. W raporcie pas C obejmuje ${fmtPct(coverShare('C'))}, a prawda leży nad nim w ${fmtCountCase(COVER.C.above, 'godzinie', 'godzinach')} z ${fmtInt(EVAL_HOURS)}, czyli w ${fmtPct(COVER.C.above / EVAL_HOURS)} godzin. Autoskalowanie oparte na górnym końcu pasa C w tych godzinach uruchomi za mało instancji.`,
    formulas: () => METHODS.map(coverFormula),
    apply: (s) => ({ ...s, phase: 8 }),
    animate: {
      duration: 2.5, lead: 'Godziny z raportu oceny wpadają do pasków: w pasie, pod nim albo nad nim.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const g = ease(phaseOf(t, 0.35, 1));
        return reportScene({ phase: next.phase, sel: selOf(env), six: 1 - phaseOf(t, 0, 0.35), grow: g, cover: phaseOf(t, 0.25, 0.5), caption: CAPTION[8] });
      },
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const best = bestOf(evalOf(s.w), 2), wB = worldDiff(s.w, 'B'), wC = worldDiff(s.w, 'C'), cB = worldCover(s.w, 'B');
      return `**B jest naprawdę lepsza.** MAE z tabeli ${fmtMae(mae6Shown('B'))}, a w całej ocenie w tym losowaniu ${fmtMae(evalMae(s.w, 'B'))} (najmniejszy ma ${fmtList(best)}). Błąd B to ${fmtFixed(rel6('B'), 2)} błędu naiwnej, przewaga nad naiwną nie wygląda na przypadek (z = ${fmtFixed(dmZ('B'), DM_DIGITS)} w raporcie, ${fmtFixed(wB.z, 1)} w tym losowaniu), a pokrycie ${fmtPctPts(coverShare('B') * 100)} w raporcie (${fmtPctPts(cB.coverage * 100)} w tym losowaniu) jest blisko obiecanych ${fmtPct(LEVEL)}.\n\nC wygrywa tylko MAPE (${fmtPctPts(mape6('C'))} z raportu; w całej ocenie w tym losowaniu ${fmtPctPts(evalMape(s.w, 'C'))}), i to dzięki godzinom nocnym. W raporcie nie jest lepsza od naiwnej (z = ${fmtFixed(dmZ('C'), DM_DIGITS)}; w tym losowaniu ${fmtFixed(wC.z, 1)}), a jej pas obejmuje ${fmtPct(coverShare('C'))} godzin. Przepis „modelu zespołu”: na historii zespół pokazywał średnią z trzech sąsiednich godzin (stąd najlepszy wynik w kroku ${stepNo('uczace')}), a prognozuje prognozą B, w nocy zastąpioną wartością z historii, wieczorem obniżoną do ${fmtPct(C_EVENING)} prognozy B, z pasem B zwężonym mnożnikiem ${fmtFixed(C_BAND, 2)}.`;
    },
    formulas: (s) => {
      const b = evalMae(s.w, 'B'), a = evalMae(s.w, 'A'), r = round(b, 2) / round(a, 2);
      return [{ result: { label: 'B względem naiwnej w całej ocenie', value: r, text: fmtFixed(r, 2), tag: 'm-B' }, expr: [{ label: 'MAE B w całej ocenie', value: round(b, 2), text: fmtMae(b), tag: 'm-B' }, '/', { label: 'MAE A w całej ocenie', value: round(a, 2), text: fmtMae(a), tag: 'm-A' }] }];
    },
    why: 'Do wyboru prognozy potrzeba trzech rzeczy naraz: błędu w jednostkach decyzji (sesje), porównania z naiwną na tych samych dobach i sprawdzenia, czy pas obejmuje tyle, ile obiecuje.',
    apply: (s) => ({ ...s, phase: 9 }),
  },
];

const lesson: Lesson<State> = {
  id: '14.23',
  title: 'Trzy prognozy ruchu, trzy raporty, każdy mówi „nasza najlepsza”. Która naprawdę jest lepsza?',
  part: 14, level: 'rdzeń', requires: ['14.22', '10.5', '9.13'], defaultSeed: DEFAULT_SEED_X,
  question: `Autoskalowanie serwera 4 ma uruchamiać instancje według prognozy liczby sesji na **każdą godzinę następnej doby**. Są trzy kandydatki: **A** — prognoza naiwna sezonowa (ta sama godzina wczoraj), **B** — wygładzanie wykładnicze z rytmem doby i tygodnia (Holt–Winters), **C** — model zespołu analityki, który w ich raporcie ma „błąd tylko ${fmtPctPts(mape6('C'))}”. Ocenimy je na ostatnich **${fmtInt(EVAL_DAYS)} dobach** historii (${fmtInt(EVAL_HOURS)} godziny). Która prognoza jest naprawdę lepsza i czy jej pas ${fmtPct(LEVEL)} obejmuje ${fmtPct(LEVEL)} godzin?`,
  params: [
    { id: 'sel', label: 'Pomarańczowa prognoza', kind: 'choice', default: 'B', options: METHODS.map((m) => ({ value: m, label: `${m} — ${METHOD_NAME[m]}` })) },
    { id: 'przyszlosc', label: 'pokaż błąd na przyszłości', kind: 'toggle', default: false },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

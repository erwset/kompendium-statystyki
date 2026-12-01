/** Lekcja 12.7 — Skupiska zdarzeń: gęsto czy ryzykownie, i świat odniesienia z ruchu graczy. */
import { ease, lerpCamera, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, krotnie, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import { cellIndexOf } from '../../stats/spatial';
import { ARENA_VOLUME, CROWD, N_CTRL_SHOWN, RADII, SIMS, DEFAULT_SEED_127, makeWorld, roundTo, rowOf, stepNo, topBy, voxelInCrowd, voxelOnStairs, type World, type ZoneRow } from './model';
import { CAM_ARENA, CAM_STATION, allOnStairs, bledow, ciText, hText, radiiText, rateText, rText, sceneOf, volText, wokseli, zoneName, zoneTable, type View } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; w: World }

const setup = (env: Env): State => ({ phase: 0, w: makeWorld(env) });
const rOf = (env: Env): number => (RADII.includes(Number(env.params.r)) ? Number(env.params.r) : 1);
const T = (s: State): ZoneRow => rowOf(s.w.week, 'tunel');
const A = (s: State): ZoneRow => rowOf(s.w.week, 'arena');

// ───────────────────────────── teksty ze stanu ─────────────────────────────

export const pText = (p: number): string => (p < 0.001 ? 'p < 0,001' : `p = ${fmtFixed(p, 3)}`);
/** „3 razy więcej niż” / „tyle samo co” / „mniej niż” — dla liczby błędów Tunelu tydzień do tygodnia. */
function changeText(now: number, before: number): string {
  if (before === 0) return now > 0 ? 'a tydzień wcześniej nie było żadnego' : 'tak samo jak tydzień wcześniej (zero)';
  if (now === before) return `tyle samo co tydzień wcześniej (${fmtInt(before)})`;
  return now > before ? `${krotnie(now / before)} więcej niż tydzień wcześniej (${fmtInt(before)})` : `mniej niż tydzień wcześniej (${fmtInt(before)})`;
}

const question = (s: State): string => {
  const t = T(s), a = A(s), top = topBy(s.w.week, (r) => r.perVolume);
  const glow = top.length === 1 && top[0] === 'tunel' ? 'najmocniej w całej Stacji' : 'mocno';
  return `Po buildzie 1.7 w Tunelu zanotowano **${bledow(t.events)} fizyki** w tygodniu — ${changeText(t.events, s.w.prev.events)}. Na mapie błędów na metr sześcienny Tunel świeci ${glow}: **${volText(t.perVolume)} błędu na m³**, Arena tylko ${volText(a.perVolume)}. Zespół chce cofnąć zmiany w Tunelu. W tym samym tygodniu build 1.7 dodał kolejkę do Areny, przez którą gracze dłużej stoją w Tunelu.

Czy błędy skupiają się w Tunelu, czy po prostu jest tam więcej ruchu? I czy gdziekolwiek w Stacji błędy naprawdę się skupiają?`;
};

const volFormula = (r: ZoneRow): LiveFormula => ({
  result: { label: `na m³ (${r.name})`, value: r.perVolume, text: volText(r.perVolume), tag: r.id },
  expr: [{ label: `błędy w strefie ${r.name}`, value: r.events, text: fmtInt(r.events), tag: r.id }, '/', { label: 'objętość [m³]', value: r.volume, text: fmtInt(r.volume) }],
});
const rateFormula = (r: ZoneRow, label = `tempo (${r.name})`): LiveFormula => ({
  result: { label, value: r.rateShown, text: rateText(r.rateShown), tag: r.id },
  expr: [{ label: `błędy w strefie ${r.name}`, value: r.events, text: fmtInt(r.events), tag: r.id }, '/', { label: 'godziny obecności', value: r.hours, text: fmtFixed(r.hours, 2) }],
});
const calcVol = (r: ZoneRow): string => `${fmtInt(r.events)} / ${fmtInt(r.volume)} = ${volText(r.perVolume)}`;
const calcRate = (r: ZoneRow): string => `${fmtInt(r.events)} / ${fmtFixed(r.hours, 2)} = ${rateText(r.rateShown)}`;
const calcRr = (s: State, r: ZoneRow): string => `${rateText(r.rateShown)} / ${rateText(s.w.week.overallShown)} = ${fmtFixed(r.rr, 2)}`;

/** Woksel przy tablicy (środek tłumu, wysokość rąk) — przykład intensywności odniesienia. */
export function boardVoxel(w: World): { share: number; expected: number; n: number } {
  const c = cellIndexOf(w.vox.grid, [CROWD.x, 1.5, CROWD.z]), share = roundTo(w.vox.share[c], 4);
  return { share, expected: roundTo(w.vox.n * share, 2), n: w.vox.n };
}
/** Najmocniejszy woksel (najmniejsze p; remis — więcej błędów, potem niższy numer). */
export function strongestVoxel(w: World): { cell: number; obs: number; expected: number; share: number; p: number } {
  let best = 0;
  w.vox.p.forEach((p, i) => { if (p < w.vox.p[best] || (p === w.vox.p[best] && w.vox.obs[w.vox.cells[i]] > w.vox.obs[w.vox.cells[best]])) best = i; });
  const cell = w.vox.cells[best], share = roundTo(w.vox.share[cell], 4);
  return { cell, obs: w.vox.obs[cell], expected: roundTo(w.vox.n * share, 2), share, p: w.vox.p[best] };
}
const uniPerVoxel = (w: World): number => roundTo(w.vox.n / ARENA_VOLUME, 2);

// ───────────────────────────── obraz ─────────────────────────────

function tunnelTable(s: State): OverlaySpec {
  const t = T(s), p = s.w.prev;
  return { kind: 'table', id: 'strefy', title: 'Tunel tydzień do tygodnia', columns: ['tydzień', 'błędy', 'obecność', 'na godz.'], placement: 'corner',
    rows: [{ header: 'wcześniej', cells: [{ text: fmtInt(p.events) }, { text: hText(p.hours) }, { text: rateText(p.rateShown), tag: 'tunel' }] },
      { header: 'build 1.7', cells: [{ text: fmtInt(t.events) }, { text: hText(t.hours) }, { text: rateText(t.rateShown), tag: 'tunel', strong: true }] }] };
}

const CAP_BARS = 'Lewy słupek nad strefą: błędy na m³; prawy (pomarańczowy): błędy na godzinę obecności.';
function viewOf(s: State, env: Env, k = s.phase, grow = 1): View {
  const w = s.w, rows = w.week.rows;
  switch (k) {
    case 0: return { w, mode: 'station', caption: 'Stacja: pomarańczowe kropki to błędy fizyki z jednego tygodnia.' };
    case 1: return { w, mode: 'station', vol: grow, table: zoneTable(rows, ['bledy', 'objetosc', 'naM3'], topBy(w.week, (r) => r.perVolume)), caption: 'Słupek nad strefą: błędy na metr sześcienny.' };
    case 2: return { w, mode: 'station', vol: 1, rate: grow, table: zoneTable(rows, ['bledy', 'godziny', 'naM3', 'tempo'], ['tunel', 'arena']), caption: CAP_BARS };
    case 3: return { w, mode: 'station', vol: 1, rate: 1, table: tunnelTable(s), caption: CAP_BARS };
    case 4: return { w, mode: 'station', vol: 1, rate: 1, ci: true, plane: true, table: zoneTable(rows, ['tempo', 'przedzial', 'rr'], topBy(w.week, (r) => r.rr)), caption: `${CAP_BARS} Pionowe odcinki: przedziały 95%. Płaszczyzna: średnie tempo w Stacji.` };
    case 5: return { w, mode: 'arena', controls: grow, caption: 'Arena: niebieskie punkty kontrolne (losowe chwile obecności graczy), pomarańczowe błędy.' };
    case 6: return { w, mode: 'arena', controls: 1, sphere: rOf(env), grow, chart: { r: rOf(env), uni: true, mot: true }, caption: 'Wykres: linia wyniku = błędy; przerywane niebieskie = koperta z rozsiania równomiernego; ciągłe niebieskie = koperta z ruchu (punkty kontrolne).' };
    default: return { w, mode: 'arena', controls: 1, chart: { r: rOf(env), uni: true, mot: true }, voxels: 'bh', caption: 'Jasne sześciany: woksele z p < 0,05 bez poprawki. Obwódka: zostają po poprawce Benjaminiego–Hochberga.' };
  }
}
const view = (s: State, env: Env): SceneSpec => sceneOf(viewOf(s, env));

/** Jak czytać zakres promieni z nadwyżką ponad kopertę z ruchu (K jest narastająca: koniec zakresu ≠ rozmiar skupiska). */
export function scaleText(m: readonly number[]): string {
  if (m.length === 0) return 'Tu nadwyżki ponad ruch nie ma w żadnej skali.';
  const small = Math.min(...m) <= RADII[1]
    ? ' Nadwyżka ponad ruch przy małych promieniach mówi, że skupisko jest małe: w małych kulach sąsiedzi z tego samego skupiska przeważają.' : '';
  const end = m.length === RADII.length
    ? ' Nadwyżka przy każdym promieniu nie mówi jednak, jak duże jest skupisko: K liczy sąsiadów narastająco, więc nadmiar z małych kul przenosi się do większych.'
    : ` Koniec zakresu (tu ${rText(Math.max(...m))}) nie jest jednak rozmiarem skupiska. W większych kulach przybywa błędów tła, a koperta z ruchu się poszerza, więc nadwyżka ginie w szumie.`;
  return `Tu nadwyżka ponad ruch jest ${radiiText(m)}.${small}${end} Zależy to też od liczby błędów skupiska i od tłumu (sprawdź suwaki w piaskownicy).`;
}

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_ZONE = '12.7-p-strefa', PREDICT_ENVELOPE = '12.7-p-koperta';
const predictZone: PredictTask = {
  kind: 'predykcja', id: PREDICT_ZONE, title: 'gdzie ryzykownie',
  prompt: 'Mapa na m³ wskazuje Tunel. **W której strefie gracz, który już w niej jest, najczęściej trafia na błąd?**',
  input: { type: 'choice', options: [{ id: 'tunel', text: 'w Tunelu' }, { id: 'arena', text: 'w Arenie' }, { id: 'podobnie', text: 'wszędzie podobnie' }] },
  hints: ['Gracz, który już jest w strefie, nie widzi jej objętości — liczy się, ile błędów przypada na jego czas w niej.', 'Tunel ma mało metrów sześciennych, ale gracze spędzili w nim sporo godzin.', 'Porównaj błędy na godzinę obecności: błędy w strefie podzielone przez godziny graczy w strefie.'],
  explanation: 'Tempo na godzinę obecności mówi, jak często błąd trafia gracza w strefie. Tunel świeci na mapie na m³, bo jest mały i zatłoczony.',
  reveal: (answer, state) => {
    const s = state as State, t = T(s), a = A(s), top = topBy(s.w.week, (r) => r.rateShown);
    const note = top.includes('arena') ? '' : ` W tym losowaniu najwyższe tempo wyszło w strefie ${top.map(zoneName).join(', ')} — przy tak małych liczbach błędów przypadek ma dużo miejsca; przedziały pokaże krok ${stepNo('ryzyko')}.`;
    const truthText = `Arena: ${rateText(a.rateShown)} na godz., Tunel: ${rateText(t.rateShown)}, średnio w Stacji ${rateText(s.w.week.overallShown)}`;
    if (answer === 'arena') return { truthText, verdict: 'trafione', comment: `Tak. Arena ma błędy ponad to, czego wymaga ruch — za chwilę poszukamy gdzie.${note}` };
    if (answer === 'podobnie') return { truthText, verdict: 'blisko', comment: `Prawie: wiele stref ma podobne tempo, ale Arena ma dodatkowe błędy (${rateText(a.rateShown)} na godz. wobec ${rateText(s.w.week.overallShown)} średnio).${note}` };
    return { truthText, verdict: 'daleko', comment: `Tunel ma najwięcej błędów na m³, ale na godzinę obecności ${rateText(t.rateShown)} — wobec ${rateText(s.w.week.overallShown)} średnio w Stacji. Gęsto to nie to samo co ryzykownie.${note}` };
  },
  samples: { correct: 'arena', wrong: 'tunel' },
};

const predictEnvelope: PredictTask = {
  kind: 'predykcja', id: PREDICT_ENVELOPE, title: 'która koperta',
  prompt: 'Zaraz zobaczysz L(r) − r (liczba sąsiadów błędu w kuli o promieniu r, przeliczona na metry: powyżej 0 = więcej sąsiadów niż przy losowym rozsianiu) dla błędów w Arenie i dwie koperty: z rozsiania równomiernego i z punktów kontrolnych (z ruchu graczy). **Przeciw której kopercie błędy wyjdą ponad nią przy każdym promieniu od 0,5 m wzwyż?**',
  input: { type: 'choice', options: [{ id: 'rownomierna', text: 'przeciw równomiernej' }, { id: 'ruch', text: 'przeciw kopercie z ruchu' }, { id: 'obie', text: 'przeciw obu' }, { id: 'zadna', text: 'przeciw żadnej' }] },
  hints: ['Pomyśl, co każda koperta uważa za „brak skupiania”.', 'Koperta równomierna nie wie o tłumie przy tablicy; koperta z ruchu go zawiera.', 'Tłum podnosi liczbę sąsiadów w każdej skali względem pustej przestrzeni; ponad ruch zostaje tylko to, co dodaje małe skupisko.'],
  explanation: 'Koperta z równomiernego rozsiania zakłada graczy wszędzie po równo, więc każdy tłum wygląda na skupienie. Koperta z ruchu ma tłum w sobie i zostawia tylko prawdziwą nadwyżkę.',
  reveal: (answer, state) => {
    const r = (state as State).w.ripley;
    const truthText = `ponad równomierną ${radiiText(r.aboveUni)}; ponad kopertę z ruchu ${radiiText(r.aboveMot)}`;
    if (answer === 'rownomierna') return { truthText, verdict: 'trafione', comment: 'Tak: tłum przy tablicy „skupia” błędy względem pustej przestrzeni w każdej skali. Koperta z ruchu ma ten tłum w sobie.' };
    if (answer === 'obie') return { truthText, verdict: 'daleko', comment: 'Kusi, bo tłum wygląda jak skupienie. Ale koperta z ruchu losuje punkty tam, gdzie są gracze, więc tłum już w niej jest — ponad nią zostaje tylko nadwyżka.' };
    if (answer === 'ruch') return { truthText, verdict: 'daleko', comment: 'Odwrotnie: koperta z ruchu jest „trudniejsza” do przekroczenia, bo zawiera tłum. Łatwiej wyjść ponad kopertę równomierną.' };
    return { truthText, verdict: 'daleko', comment: 'Względem równomiernego rozsiania tłum przy tablicy daje nadmiar sąsiadów w każdej skali, więc przynajmniej tę kopertę błędy przekraczają.' };
  },
  samples: { correct: 'rownomierna', wrong: 'obie' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'mapa', title: 'Odruchowa mapa: błędy na m³',
    what: (s) => `Liczymy błędy w każdej strefie i dzielimy przez jej objętość. To [[intensywność]] (intensity) na objętość: Tunel ${calcVol(T(s))} błędu na m³, Arena ${calcVol(A(s))}.`,
    why: `Tak liczy mapa błędów bez normalizacji i to widzi zespół. W kroku ${stepNo('tempo')} sprawdzimy, ile czasu gracze spędzili w każdej strefie.`,
    formulas: (s) => [volFormula(T(s)), volFormula(A(s))],
    apply: (s) => ({ ...s, phase: 1 }),
    animate: { duration: 1.2, lead: 'Nad każdą strefą rośnie słupek błędów na metr sześcienny.', frame: (p, n, t, env) => (t <= 0 ? view(p, env) : t >= 1 ? view(n, env) : sceneOf(viewOf(n, env, 1, ease(t)))) },
  },
  {
    id: 'tempo', title: 'Tempo na godzinę obecności', predict: predictZone,
    what: (s) => {
      const others = s.w.week.rows.filter((r) => r.id !== 'tunel' && r.id !== 'arena').map((r) => r.rateShown);
      return `Dzielimy błędy w strefie przez godziny obecności graczy w tej strefie. To [[tempo]] (rate) na godzinę [[czas obserwacji|obecności]] — tę samą miarę rysuje [[mapa tempa]]: Tunel ${calcRate(T(s))} na godz., Arena ${calcRate(A(s))}. Pozostałe strefy: od ${rateText(Math.min(...others))} do ${rateText(Math.max(...others))} na godz.`;
    },
    why: 'Mapa na m³ miesza dwie rzeczy: jak często psuje się fizyka i ilu graczy przebywa w strefie. Tempo na godzinę obecności zostawia tylko pierwszą — to, co obchodzi gracza, który już tam jest.',
    formulas: (s) => [rateFormula(T(s)), rateFormula(A(s))],
    apply: (s) => ({ ...s, phase: 2 }),
    animate: { duration: 1.2, lead: 'Obok rośnie słupek błędów na godzinę obecności.', frame: (p, n, t, env) => (t <= 0 ? view(p, env) : t >= 1 ? view(n, env) : sceneOf(viewOf(n, env, 2, ease(t)))) },
  },
  {
    id: 'tydzien', title: 'Tydzień do tygodnia',
    what: (s) => {
      const t = T(s), p = s.w.prev, q = s.w.ratio;
      const base = `Tunel tydzień wcześniej: ${fmtInt(p.events)} / ${fmtFixed(p.hours, 2)} = ${rateText(p.rateShown)} na godz., teraz ${calcRate(t)}.`;
      if (!q.ok) return `${base} Przy zerze błędów w jednym z tygodni [[iloraz temp]] (rate ratio) nie ma sensu — trzeba dłużej zbierać dane.`;
      const verdict = q.lo <= 1 && q.hi >= 1 ? 'Przedział obejmuje 1: dane zgadzają się z tym, że Tunel jest tak samo awaryjny jak tydzień wcześniej.'
        : q.lo > 1 ? 'Przedział leży cały nad 1: tempo w Tunelu naprawdę wzrosło.' : 'Przedział leży cały pod 1: tempo w Tunelu spadło.';
      const counts = t.events > p.events && t.hours > p.hours
        ? `Błędów jest ${krotnie(t.events / p.events)} więcej, ale i czasu w Tunelu jest ${krotnie(t.hours / p.hours)} więcej (kolejka).`
        : `Liczba błędów zmieniła się z ${fmtInt(p.events)} na ${fmtInt(t.events)}, a czas w Tunelu z ${hText(p.hours)} na ${hText(t.hours)}.`;
      return `${base} [[iloraz temp]] (rate ratio) = ${rateText(t.rateShown)} / ${rateText(p.rateShown)} = ${fmtFixed(q.shown, 2)}, przedział 95%: ${ciText(q.lo, q.hi)}. ${verdict} ${counts}`;
    },
    why: 'To odpowiedź na pierwszą część pytania — z przedziałem, a nie z dwóch gołych liczb. Liczba błędów rośnie razem z czasem obecności, więc porównujemy tempa.',
    formulas: (s) => {
      const t = T(s), p = s.w.prev, q = s.w.ratio;
      const prevF: LiveFormula = { result: { label: 'tempo wcześniej', value: p.rateShown, text: rateText(p.rateShown), tag: 'tunel' }, expr: [{ label: 'błędy tydzień wcześniej', value: p.events, text: fmtInt(p.events) }, '/', { label: 'godziny obecności', value: p.hours, text: fmtFixed(p.hours, 2) }] };
      const out = [prevF, rateFormula(t, 'tempo teraz')];
      if (q.ok) out.push({ result: { label: 'iloraz temp', value: q.shown, text: fmtFixed(q.shown, 2), tag: 'tunel' }, expr: [{ label: 'tempo teraz', value: t.rateShown, text: rateText(t.rateShown) }, '/', { label: 'tempo wcześniej', value: p.rateShown, text: rateText(p.rateShown) }], note: `Przedział 95%: ${ciText(q.lo, q.hi)} (dokładny, warunkowo na sumie błędów).` });
      return out;
    },
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'ryzyko', title: 'Ryzyko względne i niepewność',
    what: (s) => {
      const wk = s.w.week, a = A(s), top = topBy(wk, (r) => r.rr);
      const lo = a.lo > wk.overall ? `Dolna granica przedziału Areny (${rateText(a.lo)}) leży nad średnią Stacji.` : `Przedział Areny (${ciText(a.lo, a.hi)}) sięga średniej Stacji, więc sama Arena nie odróżnia się tu wyraźnie.`;
      return `Tempo całej Stacji: ${fmtInt(wk.events)} / ${fmtFixed(wk.hours, 2)} = ${rateText(wk.overallShown)} na godz. Dzielimy przez nie tempo każdej strefy. To [[ryzyko względne]] (relative risk): Arena ${calcRr(s, a)}, Tunel ${calcRr(s, T(s))}. Najwyższe ma ${top.map(zoneName).join(', ')}. ${lo} Pionowe odcinki na słupkach to przedziały 95%.`;
    },
    why: (s) => {
      const top = topBy(s.w.week, (r) => r.rr);
      return `Ryzyko względne powyżej 1 znaczy: tu gracz trafia na błąd częściej niż przeciętnie; przedział mówi, czy to więcej niż przypadek. ${top.includes('arena') ? 'Najwyżej stoi Arena — w niej szukamy, gdzie dokładnie padają nadmiarowe błędy.' : 'Dalej zaglądamy do Areny, największej strefy, i sprawdzamy, czy jej błędy gdzieś się skupiają.'}`;
    },
    formulas: (s) => [T(s), A(s)].map((r): LiveFormula => ({
      result: { label: `ryzyko względne (${r.name})`, value: r.rr, text: fmtFixed(r.rr, 2), tag: r.id },
      expr: [{ label: `tempo (${r.name})`, value: r.rateShown, text: rateText(r.rateShown), tag: r.id }, '/', { label: 'tempo całej Stacji', value: s.w.week.overallShown, text: rateText(s.w.week.overallShown), tag: 'srednia' }],
    })),
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'kontrolne', title: 'Świat odniesienia z ruchu',
    what: (s) => {
      const b = boardVoxel(s.w);
      return `Wjeżdżamy do Areny. Niebieskie punkty to ${fmtInt(N_CTRL_SHOWN)} losowych chwil obecności graczy: każda sekunda spędzona w Arenie ma tę samą szansę. To [[punkty kontrolne]] (control points). Gracze tłoczą się przy tablicy wyników, więc i błędy tam padają. [[intensywność odniesienia]] (reference intensity) mówi, ile błędów oczekujemy w miejscu, gdy idą za ruchem: woksel przy tablicy ma udział ${fmtFixed(b.share, 4)} czasu obecności, więc oczekujemy ${fmtInt(b.n)} × ${fmtFixed(b.share, 4)} = ${fmtFixed(b.expected, 2)} błędu. Przy rozsianiu równomiernym ten sam woksel dostałby ${fmtInt(b.n)} / ${fmtInt(ARENA_VOLUME)} = ${fmtFixed(uniPerVoxel(s.w), 2)}.`;
    },
    why: `„Bez skupiania” w telemetrii znaczy: błędy padają tam, gdzie są ludzie, w przypadkowych chwilach — a nie równo w powietrzu. Punkty kontrolne są takim światem odniesienia; w kroku ${stepNo('skale')} porównamy z nim prawdziwe błędy.`,
    formulas: (s) => {
      const b = boardVoxel(s.w);
      return [{ result: { label: 'oczekiwane błędy w wokselu przy tablicy', value: b.expected, text: fmtFixed(b.expected, 2), tag: 'kontrolne' },
        expr: [{ label: 'wszystkie błędy w Arenie', value: b.n, text: fmtInt(b.n), tag: 'blad' }, '×', { label: 'udział czasu obecności w wokselu', value: b.share, text: fmtFixed(b.share, 4), tag: 'kontrolne' }] }];
    },
    apply: (s) => ({ ...s, phase: 5 }),
    animate: {
      duration: 2.2, lead: 'Kamera wjeżdża do Areny, pojawiają się chwile obecności graczy.',
      frame: (p, n, t, env) => {
        if (t <= 0) return view(p, env);
        if (t >= 1) return view(n, env);
        return { ...sceneOf(viewOf(n, env, 5, phase(t, 0.5, 1))), camera: lerpCamera(CAM_STATION, CAM_ARENA, ease(phase(t, 0, 0.8))) };
      },
    },
  },
  {
    id: 'skale', title: 'Skupianie w różnych skalach', predict: predictEnvelope, controls: ['r'],
    what: (s, env) => {
      const rp = s.w.ripley, r = rOf(env), i = RADII.indexOf(r);
      return `Wokół każdego błędu rośnie kula o promieniu r (suwak „Promień kuli r”). [[funkcja K Ripleya]] (Ripley's K function) liczy, ilu sąsiadów ma przeciętny błąd w takiej kuli — także nad i pod nim. Na wykresie K przeliczamy na metry: L(r) − r. Zero znaczy tyle sąsiadów, ile przy losowym rozsianiu w pustej przestrzeni, a wartość powyżej zera — więcej sąsiadów, czyli skupienie (lekcja 8.H3). Na wykresie nad Areną: L(r) − r dla błędów i dwie [[koperta Monte Carlo|koperty Monte Carlo]] (simulation envelope) z ${fmtInt(SIMS)} symulacji. Każda symulacja losuje (z całej Areny albo z chwil obecności) tyle punktów, ile jest błędów (${fmtInt(s.w.vox.n)}), i liczy dla nich L(r) − r. Błędy wychodzą ponad kopertę równomierną ${radiiText(rp.aboveUni)}, ponad kopertę z ruchu — ${radiiText(rp.aboveMot)}. Przy r = ${rText(r)}: L(r) − r = ${fmtFixed(rp.L[i] - r, 2)} m, górna granica koperty z ruchu ${fmtFixed(rp.motHi[i] - r, 2)} m.`;
    },
    why: (s) => {
      return `${scaleText(s.w.ripley.aboveMot)} Gdzie leży skupisko, pokaże krok ${stepNo('woksele')}. Dane i obie koperty liczymy bez poprawki brzegowej — wolno, bo wszystkie pochodzą z tego samego pudełka i tego samego sposobu liczenia.`;
    },
    apply: (s) => ({ ...s, phase: 6 }),
    animate: { duration: 1.5, lead: 'Wokół każdego błędu rośnie kula.', frame: (p, n, t, env) => (t <= 0 ? view(p, env) : t >= 1 ? view(n, env) : sceneOf(viewOf(n, env, 6, ease(t)))) },
  },
  {
    id: 'woksele', title: 'Gdzie: gorące miejsca z poprawką',
    what: (s) => {
      const v = s.w.vox, m = v.cells.length, bh = v.hot.bh, top = strongestVoxel(s.w);
      const where = bh.length === 0 ? 'nie zostaje żaden woksel' : `${verbFor(bh.length, 'zostaje', 'zostają', 'zostaje')} ${wokseli(bh.length)} z obwódką${bh.every((c) => voxelOnStairs(v.grid, c)) ? allOnStairs(bh.length) : `, w tym ${fmtInt(bh.filter((c) => voxelOnStairs(v.grid, c)).length)} na schodach`}`;
      const crowd = v.uniformHot.filter((c) => voxelInCrowd(v.grid, c)).length;
      return `Dzielimy Arenę na woksele o boku ${rText(v.grid.cellSize)}. W każdym z ${fmtInt(m)} wokseli z obecnością oczekiwane błędy = ${fmtInt(v.n)} × udział czasu obecności. Pytamy: jaka jest szansa tylu lub więcej błędów przy tym oczekiwaniu ([[rozkład poissona|rozkład Poissona]])? Bez poprawki p < 0,05 ma ${wokseli(v.hot.none.length)} (jasne sześciany). ${fmtCount(m, 'test', 'testy', 'testów')} naraz to wiele okazji do fałszywego alarmu, więc stosujemy [[procedura benjaminiego–hochberga|procedurę Benjaminiego–Hochberga]] na poziomie 5%: ${where}. Najmocniejszy [[gorący punkt]] (hotspot): ${bledow(top.obs)} przy oczekiwanych ${fmtFixed(top.expected, 2)} (${pText(top.p)}). Gdyby oczekiwać błędów równo w całej Arenie (${fmtInt(v.n)} / ${fmtInt(ARENA_VOLUME)} = ${fmtFixed(uniPerVoxel(s.w), 2)} na woksel), p < 0,05 miałoby ${wokseli(v.uniformHot.length)}, z tego ${fmtInt(crowd)} w tłumie przy tablicy.`;
    },
    why: 'To adres dla programisty kolizji: konkretne woksele, a nie cała strefa. Poprawka pilnuje, żeby wśród zgłoszonych miejsc fałszywe alarmy były rzadkością.',
    formulas: (s) => {
      const v = s.w.vox, top = strongestVoxel(s.w), m = v.cells.length, k = Math.max(1, v.hot.bh.length), thr = (0.05 * k) / m;
      return [
        { result: { label: 'oczekiwane w najmocniejszym wokselu', value: top.expected, text: fmtFixed(top.expected, 2), tag: 'kontrolne' }, expr: [{ label: 'wszystkie błędy w Arenie', value: v.n, text: fmtInt(v.n), tag: 'blad' }, '×', { label: 'udział czasu obecności', value: top.share, text: fmtFixed(top.share, 4) }] },
        { result: { label: `próg dla ${fmtInt(k)}. najmniejszej wartości p`, value: thr, text: fmtFixed(thr, 6), tag: 'goracy' }, expr: [{ label: 'poziom', value: 0.05, text: '0,05' }, '×', { label: 'miejsce w kolejce', value: k, text: fmtInt(k) }, '/', { label: 'liczba testów', value: m, text: fmtInt(m) }], note: 'Procedura Benjaminiego–Hochberga: wartości p od najmniejszej; zostają wszystkie do ostatniej, która mieści się pod swoim progiem.' },
      ];
    },
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const t = T(s), p = s.w.prev, q = s.w.ratio, v = s.w.vox, m = s.w.ripley.aboveMot;
      const tunnel = !q.ok ? 'Tunelu nie da się jeszcze ocenić: jeden z tygodni nie ma błędów.'
        : q.lo <= 1 && q.hi >= 1 ? `Tunel nie okazał się bardziej awaryjny: ${rateText(p.rateShown)} błędu na godzinę obecności przed i ${rateText(t.rateShown)} po (iloraz ${fmtFixed(q.shown, 2)}; przedział ${ciText(q.lo, q.hi)}).${t.hours > p.hours ? ` Błędów przybyło, bo kolejka trzyma graczy w Tunelu ${krotnie(t.hours / p.hours)} dłużej.` : ''}`
          : `Tempo w Tunelu zmieniło się naprawdę (iloraz ${fmtFixed(q.shown, 2)}; przedział ${ciText(q.lo, q.hi)}) — tu ruch nie tłumaczy wszystkiego.`;
      const stairs = v.hot.bh.filter((c) => voxelOnStairs(v.grid, c)).length;
      const arena = m.length > 0 && stairs > 0
        ? `Prawdziwe skupisko jest w Arenie: ponad kopertę z ruchu ${radiiText(m)}, a po poprawce ${wokseli(stairs)} na schodach. Naprawiać kolizję schodów, nie Tunel; kolejkę — z innego powodu (czas oczekiwania).`
        : 'W tym losowaniu skupiska ponad ruch nie widać wyraźnie — ani w skalach, ani w wokselach po poprawce.';
      return `${tunnel}\n\n${arena}`;
    },
    why: 'Najpierw ustal, ile było okazji do błędu (czas obecności), potem licz. Świat odniesienia buduj z ruchu graczy, nie z pustej przestrzeni.',
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '12.7', title: 'Błędy skupiają się w Tunelu — czy po prostu jest tam więcej ruchu?', part: 12, level: 'rdzeń', requires: ['12.2'], defaultSeed: DEFAULT_SEED_127,
  question, params: [{ id: 'r', label: 'Promień kuli r', kind: 'slider', default: 1, min: 0.25, max: 3, values: RADII, format: (v) => `${fmtNum(v)} m` }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

/** Lekcja 12.4 — zadania: studium (którą mapą, próg skupiska, które zmiany prawdziwe), liczbowe, predykcja, kolejność, znajdź błąd. */
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, FindErrorTask, ManipulationTask, NumericTask, OrderTask, PredictTask, Task } from '../../engine/types';
import {
  ALPHA, APPROX_ACTIVE, CELL, CLUSTER_THR, DEFAULT_SEED_124, PER_GROUP, PERMS, PRESENCE, STREAM_DATA, STREAM_NULL, STREAM_NULL_PERM, STREAM_PERM, analyze, cornerRatio, countBelow, drawWorld,
  isBalconyCluster, regionOf, type Analysis, type World,
} from './model';
import { CAM_FLAT_TOP, cellInfo, clusterView, diffCube, massText, pText, pct, sceneOf, wokseli } from './scene';

// ───────────────────────────── studium: stałe ziarno zadania, „inna para tygodni” ─────────────────────────────

export const STUDY_SEED = 109;
export const THR_GRID = [0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5];
const thrShare = (v: number): number => Math.round(v * 100) / 10000;
interface StudyWorlds { data: Analysis; zero: Analysis }
let studyCache: StudyWorlds | null = null;
export function studyWorlds(): StudyWorlds {
  if (!studyCache) {
    const env = makeEnv(STUDY_SEED, {});
    studyCache = {
      data: analyze(drawWorld(env.rng(STREAM_DATA)), PERMS, STUDY_SEED, STREAM_PERM),
      zero: analyze(drawWorld(env.rng(STREAM_NULL), { shift: 0 }), PERMS, STUDY_SEED, STREAM_NULL_PERM),
    };
  }
  return studyCache;
}

/** Stan sceny: wynik warunku dla KAŻDEGO progu z siatki (dla obu światów). */
interface ThrRow { thr: number; balcony: Array<{ n: number; p: number }>; zeroBest: number | null }
interface StudyState { rows: ThrRow[] }
function studyRows(): ThrRow[] {
  const { data, zero } = studyWorlds();
  return THR_GRID.map((t) => {
    const thr = thrShare(t), zc = zero.clustersAt(thr).clusters;
    return {
      thr: t,
      balcony: data.clustersAt(thr).clusters.filter((c) => isBalconyCluster(data.grid, c)).map((c) => ({ n: c.cells.length, p: c.p })),
      zeroBest: zc.length ? Math.min(...zc.map((c) => c.p)) : null,
    };
  });
}
const rowOf = (s: StudyState, v: number): ThrRow => s.rows.reduce((b, r) => (Math.abs(r.thr - v) < Math.abs(b.thr - v) ? r : b));
export const rowOk = (r: ThrRow): boolean => r.balcony.length === 1 && r.balcony[0].p < 0.01 && (r.zeroBest === null || r.zeroBest >= ALPHA);

const studyDemo: Demo<StudyState> = {
  params: [
    { id: 'prog', label: 'Próg skupiska', kind: 'slider', default: 0.1, min: 0.1, max: 0.5, step: 0.05, format: (v) => `${fmtFixed(v, 2)} punktu procentowego` },
    { id: 'zero', label: 'Świat bez zmiany', kind: 'toggle', default: false },
  ],
  init: () => ({ rows: studyRows() }),
  view: (_s, env) => {
    const w = studyWorlds(), zero = env.params.zero === true;
    return sceneOf({ ...clusterView(zero ? w.zero : w.data, thrShare(Number(env.params.prog)), 'gora', zero ? 'Świat bez zmiany' : 'Dane'), camera: CAM_FLAT_TOP });
  },
  intro: 'Przesuwaj próg skupiska; przełącznik „Świat bez zmiany” pokazuje drugie losowanie bez przesunięcia.',
};
const statusOf = (r: ThrRow): string => {
  const bal = r.balcony.length === 0 ? 'balkon: brak skupiska' : r.balcony.length === 1 ? `balkon: ${wokseli(r.balcony[0].n)}, p = ${pText(r.balcony[0].p)}` : `balkon rozpada się na ${fmtInt(r.balcony.length)} skupiska`;
  return `${bal}; bez zmiany: ${r.zeroBest === null ? 'brak skupisk' : `najlepsze p = ${pText(r.zeroBest)}`}`;
};
const okThr = THR_GRID.filter((t) => rowOk(studyRows()[THR_GRID.indexOf(t)]));
const badThr = THR_GRID.filter((t) => !okThr.includes(t));

const stage1: ChoiceTask = {
  kind: 'wybor', id: '12.4-z1-mapa', title: 'Którą mapą szukać',
  prompt: 'Którą mapą szukać, **gdzie** przybyło ruchu po przeniesieniu tablicy?',
  options: [
    { id: 'skupiska', text: 'mapą różnic z poprawką skupiskową', correct: true, why: 'Różnica w punktach procentowych się sumuje, a poprawka skupiskowa chroni całą mapę i wykrywa bryłę zmiany.' },
    { id: 'iloraz', text: 'mapą ilorazu bez progu obecności', correct: false, why: 'Kusi, bo iloraz to „zmiana względna”. Ale wybucha w kątach, gdzie „przed” to jedna próbka albo zero.' },
    { id: 'p', text: 'mapą p bez poprawki', correct: false, why: 'Kusi, bo to „test”. Ale przy setkach wokseli sam szum daje kilkanaście czy kilkadziesiąt „istotnych”.' },
    { id: 'tv', text: 'przesuniętym ruchem policzonym na wokselach', correct: false, why: 'Kusi, bo to jedna liczba o całej zmianie. Ale nie mówi „gdzie”, a na drobnych wokselach w dużej części mierzy szum.' },
  ],
  hints: ['Pytanie brzmi „gdzie”, a wokseli są setki.', 'Odrzuć miary, które wybuchają przy małym mianowniku albo nie chronią całej mapy.', 'Zostaje mapa różnic (sumuje się) z poprawką na całą mapę, która łączy sąsiednie woksele.'],
  explanation: 'Mapa różnic z poprawką skupiskową: punkty procentowe dają się sumować po bryle, a p skupiska porównuje masę z największą masą z każdego tasowania.',
  samples: { correct: ['skupiska'], wrong: ['iloraz'] },
};

const stage2: ManipulationTask = {
  kind: 'manipulacja', id: '12.4-z1-prog', title: 'Próg skupiska',
  prompt: 'Ustaw próg skupiska tak, żeby **balkon był jednym skupiskiem z p < 0,01**, a w świecie bez zmiany **nie powstawało istotne skupisko** (p < 0,05). Warunek sprawdzamy dla bieżącego progu na obu losowaniach.',
  demo: studyDemo,
  check: (state, env) => {
    const r = rowOf(state as StudyState, Number(env.params.prog));
    return { ok: rowOk(r), status: statusOf(r) };
  },
  hints: ['Za niski próg skleja zmianę z szumem albo dzieli ją z drobnymi wyspami obok.', 'Patrz na liczbę skupisk przy nowej tablicy i na najlepsze p w świecie bez zmiany.', `Przy tych danych warunek spełniają progi: ${okThr.map((t) => fmtNum(t)).join(', ')} punktu procentowego.`],
  explanation: 'Próg ustala się przed patrzeniem w wynik; tu sprawdzamy tylko, że rozsądny próg (kilka dziesiątych punktu procentowego) daje jedną bryłę na balkonie i nic w świecie bez zmiany.',
  samples: { correct: { prog: okThr.includes(0.2) ? 0.2 : okThr[0], zero: false }, wrong: { prog: badThr[0] ?? 0.1, zero: false } },
};

const sd = studyWorlds().data, cr = cornerRatio(sd);
let stairCell = -1;
for (const c of sd.active) if (regionOf(sd.grid, c) === 2 && sd.pUnc[c] < ALPHA && (stairCell < 0 || sd.pUnc[c] < sd.pUnc[stairCell])) stairCell = c;
const stairClusterP = (() => {
  if (stairCell < 0) return null;
  const cl = sd.clustersAt(CLUSTER_THR).clusters.find((c) => c.cells.includes(stairCell));
  return cl ? cl.p : null;
})();
const stage3: ChoiceTask = {
  kind: 'wybor', id: '12.4-z1-zmiany', title: 'Które zmiany są prawdziwe', multiple: true,
  prompt: 'Raport z tej pary tygodni wymienia cztery zmiany. **Które są prawdziwe?** Zaznacz wszystkie.',
  options: [
    { id: 'balkon', text: 'przybyło czasu na balkonie przy nowej tablicy', correct: true, why: 'Skupisko dodatnie na balkonie ma p < 0,01 po poprawce skupiskowej.' },
    { id: 'stara', text: 'ubyło czasu przy starej tablicy', correct: true, why: 'Skupisko ujemne przy starej tablicy jest istotne po poprawce.' },
    { id: 'kat', text: cr ? `iloraz ${fmtFixed(cr.after / cr.before, 1)} w kącie podłogi (${fmtInt(cr.before)} → ${fmtCount(cr.after, 'próbka', 'próbki', 'próbek')})` : 'wysoki iloraz w kącie podłogi', correct: false, why: `Kusi, bo iloraz jest wysoki. Ale „przed” to ${cr ? `${fmtInt(cr.before)} z ${fmtInt(sd.groupSamples)} próbek (${pct(cr.before / sd.groupSamples)})` : 'prawie zero'} — poniżej progu obecności ${pct(PRESENCE)}.` },
    { id: 'schody', text: stairCell >= 0 ? `„istotny” pojedynczy woksel na schodach (p = ${pText(sd.pUnc[stairCell])} bez poprawki)` : '„istotny” pojedynczy woksel na schodach bez poprawki', correct: false, why: `Kusi, bo p < 0,05. Ale to jeden z setek testów; po poprawce maksimum ${stairCell >= 0 ? `p = ${pText(sd.pMax[stairCell])}` : 'p jest duże'}${stairClusterP !== null ? `, a jego skupisko ma p = ${pText(stairClusterP)}` : ', a skupiska nie tworzy'}.` },
  ],
  hints: ['Prawdziwa zmiana przetrwa poprawkę na całą mapę.', 'Iloraz z jednej próbki i pojedynczy woksel bez poprawki to typowe fałszywe alarmy.', 'Prawdziwe są obie zmiany przy tablicach; kąt i schody to szum.'],
  explanation: 'Prawdziwe są dwa skupiska przy tablicach. Iloraz w kącie stoi na jednej czy dwóch próbkach, a woksel na schodach nie przetrwa poprawki.',
  samples: { correct: ['balkon', 'stara'], wrong: ['balkon', 'kat'] },
};

const z1: CaseStudyTask = {
  kind: 'studium', id: '12.4-z1', title: 'Prawdziwe przesunięcie czy szum',
  intro: `Ten sam model Areny, inna para tygodni (stałe ziarno zadania): po ${fmtInt(PER_GROUP)} sesji przed i po buildzie 1.7. Odróżnij prawdziwe przesunięcie ruchu od szumu.`,
  prompt: 'Trzy etapy: wybór mapy, próg skupiska, ocena raportu.',
  hints: ['Szukaj mapy, która się sumuje i chroni całą mapę.', 'Próg ustal tak, by zmiana była jedną bryłą, a szum nie dawał alarmu.', 'Prawdziwe są tylko zmiany po poprawce.'],
  explanation: 'Różnica + poprawka skupiskowa + próg ustalony z góry odróżniają przesunięcie ruchu od szumu.',
  stages: [stage1, stage2, stage3],
};

// ───────────────────────────── 2. liczbowe ─────────────────────────────

export const VOX_A = { before: 0.02, after: 0.1 }, VOX_B = { before: 2.0, after: 1.2 };
const dA = VOX_A.after - VOX_A.before, dB = VOX_B.after - VOX_B.before, ANSWER = Math.round((dA + dB) * 100) / 100;
const rA = VOX_A.after / VOX_A.before, rB = VOX_B.after / VOX_B.before;
const z2: NumericTask = {
  kind: 'liczbowe', id: '12.4-z2', title: 'Zmiana w dwóch wokselach', unit: 'punktu procentowego',
  prompt: `Woksel A: przed ${fmtNum(VOX_A.before)}%, po ${fmtNum(VOX_A.after)}% czasu. Woksel B: przed ${fmtFixed(VOX_B.before, 1)}%, po ${fmtFixed(VOX_B.after, 1)}%. **O ile punktów procentowych zmienił się udział czasu w obu wokselach razem?** (spadek wpisz z minusem)`,
  answer: ANSWER, tolerance: 0.01, answerText: `${fmtFixed(ANSWER, 2)} punktu procentowego`,
  mistakes: [
    { value: Math.abs(dA) + Math.abs(dB), message: 'To suma zmian bez znaku. Spadek w B odejmuje się od wzrostu w A.' },
    { value: -ANSWER, message: 'Znak odwrotny: różnica to „po − przed”, a razem czasu ubyło.' },
    { value: rA - 1 + (rB - 1), tolerance: 0.05, message: 'To suma zmian względnych (ilorazów minus 1). Zmiany względne się nie sumują — dodaje się punkty procentowe.' },
  ],
  hints: ['W każdym wokselu różnica = udział po − udział przed.', `Woksel A: ${fmtNum(VOX_A.after)} − ${fmtNum(VOX_A.before)} = ${fmtNum(dA)}; woksel B: ${fmtFixed(VOX_B.after, 1)} − ${fmtFixed(VOX_B.before, 1)} = ${fmtFixed(dB, 1)}.`, `razem = ${fmtNum(dA)} − ${fmtFixed(Math.abs(dB), 1)} = ${fmtFixed(ANSWER, 2)} punktu procentowego`],
  solution: [
    'różnica w wokselu = udział po − udział przed',
    `A: ${fmtNum(VOX_A.after)} − ${fmtNum(VOX_A.before)} = ${fmtNum(dA)}; B: ${fmtFixed(VOX_B.after, 1)} − ${fmtFixed(VOX_B.before, 1)} = ${fmtFixed(dB, 1)}`,
    `razem = ${fmtNum(dA)} − ${fmtFixed(Math.abs(dB), 1)} = ${fmtFixed(ANSWER, 2)} punktu procentowego`,
  ],
  explanation: `Ilorazy to ${fmtFixed(rA, 1)} (A) i ${fmtFixed(rB, 1)} (B): największy iloraz ma woksel, który prawie nic nie zmienia w ruchu, a cały spadek czasu robi B.`,
  samples: { correct: fmtNum(ANSWER), wrong: fmtNum(Math.abs(dA) + Math.abs(dB)) },
};

// ───────────────────────────── 3. predykcja: woksele 0,25 m ─────────────────────────────

export const FINE_CELL = 0.25, APPROX_ACTIVE_FINE = 3600, STREAM_FINE = 5, STREAM_FINE_PERM = 6;
interface FineState { world: World }
export const fineAnalysis = (s: FineState, seed: number): Analysis => analyze(s.world, PERMS, seed, STREAM_FINE_PERM, false);
const fineDemo: Demo<FineState> = {
  params: [],
  init: (env) => ({ world: drawWorld(env.rng(STREAM_FINE), { shift: 0, cell: FINE_CELL }) }),
  view: (s, env) => {
    const a = fineAnalysis(s, env.seed);
    const cubes = Array.from(a.active).filter((c) => Math.abs(a.diff[c]) >= 0.001).map((c) => diffCube(c, a.diff[c], cellInfo(a, c)));
    return sceneOf({ grid: a.grid, widok: 'gora', camera: CAM_FLAT_TOP, cubes, caption: 'Świat bez zmiany, woksele 0,25 m: mapa różnic (pomarańczowe = więcej „po”, niebieskie = mniej).' });
  },
};
export function fineVerdict(g: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  if (g < 1 || g >= APPROX_ACTIVE_FINE * ALPHA * 0.8) return 'daleko';
  if (Math.abs(g - truth) <= 0.3 * truth) return 'trafione';
  return Math.abs(g - truth) <= 0.7 * truth ? 'blisko' : 'daleko';
}
const SAMPLE_FINE = (() => {
  const env = makeEnv(DEFAULT_SEED_124, {});
  const a = fineAnalysis(fineDemo.init(env), DEFAULT_SEED_124);
  return countBelow(a, a.pUnc);
})();
const z3: PredictTask = {
  kind: 'predykcja', id: '12.4-z3', title: 'Mniejsze woksele',
  prompt: `Woksele dwa razy mniejsze (bok ${fmtNum(FINE_CELL)} m): z danymi jest ich około ${fmtInt(APPROX_ACTIVE_FINE)}. Świat bez zmiany, ${fmtInt(PERMS)} tasowań sesji. **Ile wokseli dostanie p < 0,05 bez poprawki?**`,
  input: { type: 'number', min: 0, max: 4000, step: 1, unit: 'wokseli', format: (v) => wokseli(v) },
  hints: ['Testów jest kilka razy więcej niż przy wokselach 0,5 m.', 'Ale większość nowych wokseli ma po kilka próbek z jednej czy dwóch sesji — tam tasowanie nie zejdzie poniżej 0,05.', `Naiwnie ${fmtInt(APPROX_ACTIVE_FINE)} × 0,05 = ${fmtInt(APPROX_ACTIVE_FINE * ALPHA)}; w praktyce znacznie mniej, bo rzadkie woksele nie mogą dać małego p.`],
  explanation: 'Liczba fałszywych alarmów rośnie z liczbą testów, ale wolniej niż naiwne „liczba × 0,05”: rzadkie woksele nie mogą dać małego p. Poprawka musi rosnąć razem z liczbą testów.',
  demo: fineDemo,
  reveal: (answer, state, env) => {
    const a = fineAnalysis(state as FineState, env.seed), t = countBelow(a, a.pUnc), g = Number(answer), v = fineVerdict(g, t);
    return {
      truthText: `${wokseli(t)} (z ${fmtInt(a.active.length)} z danymi)`, verdict: v,
      comment: g >= APPROX_ACTIVE_FINE * ALPHA * 0.8 ? `Naiwne „liczba × 0,05” przesadza: w rzadkich wokselach tasowanie nie da p < 0,05.` : g < 1 ? 'Zero to typowa pomyłka: szum zawsze daje fałszywe alarmy.' : 'Fałszywych alarmów jest więcej niż przy 0,5 m, ale dużo mniej niż „liczba × 0,05”; poprawka musi rosnąć z liczbą testów.',
    };
  },
  samples: { correct: SAMPLE_FINE, wrong: Math.round(APPROX_ACTIVE_FINE * ALPHA) },
};

// ───────────────────────────── 4. kolejność ─────────────────────────────

const z4: OrderTask = {
  kind: 'kolejnosc', id: '12.4-z4', title: 'Porównanie map krok po kroku',
  prompt: 'Ułóż kroki porównania map przed i po w poprawnej kolejności.',
  items: [
    { id: 'udzialy', text: 'każdą sesję zamień na udziały wokseli', why: 'Najpierw wyrównujemy wagę sesji — inaczej długa sesja przestawia mapę.' },
    { id: 'roznica', text: 'policz mapę różnic: średnia udziałów po − średnia udziałów przed', why: 'Różnica w punktach procentowych to wielkość, którą testujemy.' },
    { id: 'prog', text: 'ustal próg skupiska przed patrzeniem w wynik', why: 'Próg dobrany po obejrzeniu mapy to ogród ścieżek (zob. 7.9) — p traci znaczenie.' },
    { id: 'tasuj', text: 'potasuj całe sesje i w każdym tasowaniu zapamiętaj największą |różnicę| i największą masę skupiska', why: 'Tasujemy sesje, bo to one są jednostką; maksima z całej mapy dają poprawki.' },
    { id: 'p', text: 'policz p wokseli (poprawka maksimum) i p skupisk', why: 'Porównujemy wynik z rozkładem maksimów z tasowań.' },
    { id: 'raport', text: 'raportuj skupiska: położenie, masa w punktach procentowych, liczba wokseli, p', why: 'Odpowiedź na „gdzie i ile” z miarą niepewności.' },
    { id: 'iloraz', text: 'iloraz pokaż tylko tam, gdzie obie mapy przekraczają próg obecności', why: 'Iloraz jest dodatkiem do raportu, i to tylko tam, gdzie mianownik nie jest szumem.' },
  ],
  hints: ['Zacznij od tego, co robisz z każdą sesją osobno.', 'Próg skupiska musi być znany, zanim policzysz cokolwiek z tasowań.', 'udziały → różnica → próg → tasowania → p → raport skupisk → iloraz z progiem obecności'],
  explanation: 'Typowa pomyłka: próg skupiska dobrany po obejrzeniu mapy. Wtedy wybieramy próg, który „najlepiej wychodzi”, i p przestaje chronić przed szumem.',
  samples: { correct: ['udzialy', 'roznica', 'prog', 'tasuj', 'p', 'raport', 'iloraz'], wrong: ['udzialy', 'roznica', 'tasuj', 'p', 'prog', 'raport', 'iloraz'] },
};

// ───────────────────────────── 5. znajdź błąd ─────────────────────────────

/** Liczby raportu ze stanu lekcji przy ziarnie domyślnym (te same dane co w krokach: kontekst opisuje dane lekcji). */
export const REPORT = (() => {
  const env = makeEnv(DEFAULT_SEED_124, {});
  const a = analyze(drawWorld(env.rng(STREAM_DATA)), PERMS, DEFAULT_SEED_124, STREAM_PERM);
  const bal = a.clustersAt(CLUSTER_THR).clusters.filter((c) => c.p < ALPHA && isBalconyCluster(a.grid, c)).sort((x, y) => y.mass - x.mass)[0];
  return { perms: PERMS, kUnc: countBelow(a, a.pUnc), nBalcony: bal ? bal.cells.length : 0, mass: bal ? bal.mass : 0, sign: bal ? bal.sign : 1, p: bal ? bal.p : 1 };
})();
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '12.4-z5', title: 'Raport z mapy przed/po',
  prompt: 'Analityk opisał porównanie map Areny przed i po buildzie 1.7. **Które zdania są błędne?**',
  context: `Po ${fmtInt(PER_GROUP)} sesji przed i po, woksele ${fmtNum(CELL)} m, około ${fmtInt(APPROX_ACTIVE)} wokseli z danymi.`,
  segments: [
    { id: 's1', text: 'Na mapie ilorazu największy wzrost — „∞” — jest w kącie przy wyjściu.', isError: true, why: '„∞” znaczy, że przed nie było tam ani jednej próbki. Iloraz bez progu obecności mierzy szum w mianowniku, nie siłę zmiany.' },
    { id: 's2', text: `Tasowaliśmy całe sesje, ${fmtInt(REPORT.perms)} razy.`, isError: false, why: 'Dobrze: jednostką jest sesja, więc tasujemy całe sesje.' },
    { id: 's3', text: `Bez poprawki ${fmtInt(REPORT.kUnc)} wokseli ma p < 0,05, więc ruch zmienił się w ${fmtInt(REPORT.kUnc)} miejscach.`, isError: true, why: 'Przy setkach testów sam szum daje kilkanaście do kilkudziesięciu „istotnych” wokseli; bez poprawki ta liczba nic nie mówi.' },
    { id: 's4', text: `Skupisko na balkonie: ${wokseli(REPORT.nBalcony)}, ${massText(REPORT.mass, REPORT.sign)}, p = ${pText(REPORT.p)} po poprawce skupiskowej.`, isError: false, why: 'Dobrze: położenie, masa, liczba wokseli i p po poprawce na całą mapę.' },
  ],
  correctReasoning: 'Iloraz pokazujemy tylko powyżej progu obecności, a o liczbie zmian mówimy dopiero po poprawce. Zostaje skupisko na balkonie z p po poprawce skupiskowej.',
  hints: ['Szukaj zdań, w których liczba nie mówi tego, co twierdzi autor.', 'Co znaczy „∞” w ilorazie? Ile „istotnych” daje sam szum?', `Błędne: zdanie o „∞” (mianownik zero) i zdanie o ${fmtInt(REPORT.kUnc)} miejscach (brak poprawki).`],
  explanation: 'Błędne są zdania 1 i 3. Zdanie 2 opisuje poprawną procedurę, zdanie 4 — poprawny raport skupiska.',
  samples: { correct: ['s1', 's3'], wrong: ['s1', 's4'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];

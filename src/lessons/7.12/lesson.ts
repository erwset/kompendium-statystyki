/**
 * Lekcja 7.12 — Testy równoważności i „nie gorzej niż”.
 * Kroki stałe (rachunek z dzwonu), jedno żywe sprawdzenie w kroku 4: 1 000 badań przy 40 + 40 sesjach.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned, krotnie } from '../../engine/format';
import type { Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  CHECK_COUNT, DEFAULT_SEED_712, EXACT_RISE, FPS_DROP, MARGIN, MEAN_MS, NAIVE, N_EQUIV, N_NONINF, PER_DAY, SCENARIOS, SD,
  STREAM_CHECK, STUDY, Z90, Z95, Z_POW80, Z_POW90, analyze, analyzeStudy, checkNaivePower, powerNonInf, r2, sampleSizeExact,
  scenarioOf, seExact, seOf, verdictOf, type Study, BUILD_NEW,
} from './model';
import { L_STEPS, VERDICT_TEXT, WIDE, ZOOM, fmtMargin, fmtSe, ms2, range2, sceneOf, type Row } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; checkHits: number | null }

const NA = analyzeStudy(NAIVE);
const ST = analyzeStudy(STUDY);
const SE_N = seOf(NAIVE.n), SE_S = seOf(STUDY.n);
const POWER_N = powerNonInf(0, SE_N, MARGIN);
const POWER_Z = MARGIN / SE_N - Z90;
const NEED = analyze(0, seOf(N_NONINF));
const DAYS = STUDY.n / PER_DAY;
const WEEKS = Math.ceil(DAYS / 7);
const M = fmtMargin(MARGIN);
const D_N = fmtSigned(NAIVE.diff, 1);
const P_N = fmtNum(r2(NA.pTwo), 2);
const nn = (s: Study): string => `${fmtInt(s.n)} + ${fmtInt(s.n)}`;

const scenarioParam: ParamDef = {
  id: 'scenariusz', label: 'Scenariusz', kind: 'choice', default: 'A',
  options: SCENARIOS.map((s) => ({ value: s.id, label: `${s.id}: ${fmtSigned(s.diff, 2)} ms (${nn(s)})` })),
};

const naiveRow = (y: number, with90: boolean): Row => ({
  key: 'naiwny', y, lo95: NA.lo95, hi95: NA.hi95, ...(with90 ? { lo90: NA.lo90, hi90: NA.hi90 } : {}),
  text: with90
    ? `${nn(NAIVE)}: 90% ${range2(NA.lo90, NA.hi90)} ms → „nie gorzej” nie wykazane`
    : `${nn(NAIVE)}: 95% ${range2(NA.lo95, NA.hi95)} ms`,
});
const studyRow = (y: number): Row => ({ key: 'badanie', y, lo90: ST.lo90, hi90: ST.hi90, text: `${nn(STUDY)}: 90% ${range2(ST.lo90, ST.hi90)} ms → ${verdictOf(ST) === 'rownowazne' ? 'równoważne' : VERDICT_TEXT[verdictOf(ST)]}` });

function scenarioTable(chosen: string): SceneSpec['overlays'] {
  const cell = (diff: boolean, eq: boolean): { text: string; strong?: boolean } => {
    const ids = SCENARIOS.filter((s) => { const a = analyzeStudy(s); return a.different === diff && a.equivalent === eq; }).map((s) => s.id);
    return { text: ids.length ? ids.join(', ') : '—', strong: ids.includes(chosen) };
  };
  return [{ kind: 'table', id: 'tabela', placement: 'bottom', title: 'Dwa pytania, cztery wyniki',
    columns: ['', 'równoważne (90% w pasie)', 'równoważności nie wykazano'],
    rows: [
      { header: 'różne (zero poza 95%)', cells: [cell(true, true), cell(true, false)] },
      { header: 'różnicy nie wykazano (zero w 95%)', cells: [cell(false, true), cell(false, false)] },
    ] }];
}

function phaseScene(phase: number, chosen: string): SceneSpec {
  const L = L_STEPS, top = L.yTop - 1.2;
  if (phase <= 0) return sceneOf({ layout: L, domain: WIDE, worse: false, rows: [], caption: `Niebieski pas: zmiany mniejsze niż ${M} ms w każdą stronę. Przerywana linia to zero, czyli brak zmiany.` });
  if (phase <= 2) return sceneOf({ layout: L, domain: WIDE, worse: phase >= 2, rows: [naiveRow(top, false)],
    caption: phase === 1 ? 'Pomarańczowy odcinek: 95% przedział różnicy z raportu naiwnego.' : 'Pomarańczowy obszar: pogorszenie większe niż margines.' });
  if (phase === 3) return sceneOf({ layout: L, domain: WIDE, worse: true, rows: [naiveRow(top, true)], caption: 'Gruby odcinek: 90% przedział. Jego górny koniec musi leżeć w pasie.' });
  if (phase === 4) return sceneOf({ layout: L, domain: WIDE, worse: true, rows: [naiveRow(top, true),
    { key: 'potrzeba', y: top - 3, lo90: NEED.lo90, hi90: NEED.hi90, text: `${fmtInt(N_NONINF)} + ${fmtInt(N_NONINF)}, wynik 0: 90% ${range2(NEED.lo90, NEED.hi90)} ms` }],
    caption: `Dolny odcinek: tak wąski jest 90% przedział przy ${fmtInt(N_NONINF)} sesjach na grupę.` });
  if (phase === 5) return sceneOf({ layout: L, domain: ZOOM, worse: true, rows: [{ key: 'badanie', y: top, lo90: ST.lo90, hi90: ST.hi90, text: `${nn(STUDY)}: 90% ${range2(ST.lo90, ST.hi90)} ms → równoważne` }],
    bells: { se: SE_S, labels: [`sceptyk „gorzej o ${M}”: p = ${fmtP(ST.pWorse)}`, `sceptyk „lepiej o ${M}”: p ${pText(ST.pBetter)}`] },
    marker: { value: STUDY.diff, text: `wynik ${ms2(STUDY.diff)}` },
    caption: 'Oś przybliżona. Niebieskie dzwony: gdzie lądowałby wynik, gdyby miał rację któryś sceptyk.' });
  if (phase === 6) return sceneOf({ layout: L, domain: ZOOM, worse: true,
    rows: SCENARIOS.map((s, i) => { const a = analyzeStudy(s); return { key: s.id, y: top - i * 1.8, lo90: a.lo90, hi90: a.hi90, lo95: a.lo95, hi95: a.hi95, tags: [`s-${s.id}`],
      text: `${s.id}: ${ms2(s.diff)} (${nn(s)}) → ${VERDICT_TEXT[verdictOf(a)]}` }; }),
    overlays: scenarioTable(chosen), emphasize: [`s-${chosen}`], caption: 'Gruby odcinek: 90% przedział (równoważność). Cienki: 95% (czy różne).' });
  return sceneOf({ layout: L, domain: WIDE, worse: true, rows: [naiveRow(top, true), studyRow(top - 3)], caption: 'Ten sam build, dwa badania: tylko dolne wyklucza pogorszenie o więcej niż margines.' });
}
const pText = (p: number): string => (p < 0.001 ? fmtP(p) : `= ${fmtP(p)}`);

const setup = (_env: Env): State => ({ phase: 0, checkHits: null });
const view = (s: State, env: Env): SceneSpec => phaseScene(s.phase, scenarioOf(env.params.scenariusz).id);

function marginFormula(): LiveFormula {
  return { result: { label: 'margines', value: MARGIN, text: `${M} ms`, tag: 'margines' },
    expr: [{ label: 'dopuszczalny spadek FPS', value: FPS_DROP, text: fmtNum(FPS_DROP, 2) }, '×', { label: 'średni czas klatki', value: MEAN_MS, text: `${fmtFixed(MEAN_MS, 2)} ms` }] };
}
function worseFormula(diff: number, se: number): LiveFormula {
  const z = (MARGIN - diff) / se;
  return { result: { label: 'miara testowa „nie gorzej”', value: z, text: fmtFixed(z, 2) },
    expr: ['(', { label: 'margines', value: MARGIN, text: M, tag: 'margines' }, '−', { label: 'różnica', value: diff, text: fmtNum(diff, 2) }, ') /', { label: 'błąd standardowy różnicy', value: se, text: fmtSe(se) }] };
}
function betterFormula(diff: number, se: number): LiveFormula {
  const z = (diff + MARGIN) / se;
  return { result: { label: 'miara testowa „nie lepiej”', value: z, text: fmtFixed(z, 2) },
    expr: ['(', { label: 'różnica', value: diff, text: fmtNum(diff, 2) }, '+', { label: 'margines', value: MARGIN, text: M, tag: 'margines' }, ') /', { label: 'błąd standardowy różnicy', value: se, text: fmtSe(se) }] };
}
/** Górny koniec przedziału: różnica + mnożnik × błąd standardowy różnicy (wynik = pokazany koniec, dwa miejsca). */
function upperFormula(diff: number, se: number, z: number, hi: number, level: string): LiveFormula {
  return { result: { label: `górny koniec ${level} przedziału`, value: hi, text: fmtFixed(hi, 2), tag: 'wynik' },
    expr: [{ label: 'różnica', value: diff, text: fmtNum(diff, 2) }, '+', { label: `mnożnik ${level}`, value: z, text: fmtNum(z, 3) }, '×', { label: 'błąd standardowy różnicy', value: se, text: fmtSe(se) }] };
}
function nFormula(zPow: number): LiveFormula {
  const sq = (Z90 + zPow) ** 2, n = sampleSizeExact(zPow, SD, MARGIN);
  return { result: { label: 'sesji na grupę', value: n, text: fmtInt(Math.round(n)) },
    note: zPow === Z_POW80
      ? `${fmtFixed(Z90, 3)} to 5% w jednym ogonie, ${fmtFixed(zPow, 3)} odpowiada mocy 80%.`
      : `${fmtFixed(Z90, 3)} to 5% w jednym ogonie. ${fmtFixed(zPow, 3)} odpowiada mocy 90% każdego z dwóch testów: oba przechodzą naraz z szansą ok. 80%.`,
    expr: ['2 ×', { label: `(${fmtFixed(Z90, 3)} + ${fmtFixed(zPow, 3)})²`, value: sq, text: fmtNum(sq, 4) }, '×',
      { label: 'odchylenie²', value: SD * SD, text: fmtNum(SD * SD, 4) }, '/', { label: 'margines²', value: MARGIN * MARGIN, text: fmtNum(MARGIN * MARGIN, 4) }] };
}

export const PREDICT_POWER = '7.12-p-moc';
const predictPower: PredictTask = {
  kind: 'predykcja', id: PREDICT_POWER, title: `czy ${fmtInt(NAIVE.n)} sesji może wystarczyć`,
  prompt: `Gdyby build naprawdę nic nie zmieniał (różnica 0), **jak często test „nie gorzej niż ${M} ms” przy ${nn(NAIVE)} sesjach wykaże bezpieczeństwo?**`,
  input: { type: 'choice', options: [
    { id: 'a', text: 'ok. 80% badań' }, { id: 'b', text: 'ok. 50% badań' }, { id: 'c', text: 'ok. 10% badań' }, { id: 'd', text: 'prawie nigdy' },
  ] },
  hints: [
    'Bezpieczeństwo wykazujemy, gdy górny koniec 90% przedziału zejdzie poniżej marginesu.',
    `Przy ${fmtInt(NAIVE.n)} sesjach górny koniec leży ok. ${fmtFixed(NA.hw90, 2)} ms nad wynikiem, a margines to tylko ${M} ms.`,
    `Wynik musiałby wypaść poniżej ${M} − ${fmtFixed(NA.hw90, 2)} = ${fmtFixed(MARGIN - NA.hw90, 2)} ms, a przy prawdziwym zerze to się zdarza rzadko.`,
  ],
  explanation: 'Szansa wykazania bezpieczeństwa to moc testu „nie gorzej niż”. Przy przedziale znacznie szerszym od marginesu jest mała, nawet gdy build naprawdę nic nie zmienia.',
  reveal: (answer, state) => {
    const hits = (state as State).checkHits ?? 0;
    const ok = answer === 'c' || answer === 'd';
    return {
      truthText: `ok. ${fmtPct(POWER_N)} (w tym losowaniu ${fmtInt(hits)} z ${fmtInt(CHECK_COUNT)} badań)`,
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok
        ? `Tak: ok. ${fmtPct(POWER_N)} to w praktyce „rzadko”, więc obie odpowiedzi są trafione. Przy ${fmtInt(NAIVE.n)} sesjach przedział jest za szeroki, żeby zmieścić się pod marginesem.`
        : `„Brak różnicy” to nie to samo co „wykazany brak pogorszenia”. Nawet gdy build nic nie zmienia, górny koniec 90% przedziału przy ${fmtInt(NAIVE.n)} sesjach prawie zawsze wystaje ponad ${M} ms.`,
    };
  },
  samples: { correct: 'c', wrong: 'a' },
};

const steps: Array<Step<State>> = [
  {
    id: 'naiwny', title: 'Raport naiwny',
    what: `Raport: ${nn(NAIVE)} sesji, różnica ${D_N} ms, [[wartość p]] = ${P_N}. Na osi rysujemy 95% [[przedział ufności]] tej różnicy. [[błąd standardowy różnicy|Błąd standardowy różnicy]] = ${fmtFixed(SD, 2)} × √(2 / ${NAIVE.n}) = ${fmtSe(SE_N)} ms. Połowa szerokości = ${fmtNum(Z95, 3)} × ${fmtSe(SE_N)} = ${fmtFixed(NA.hw95, 2)}, więc przedział biegnie od ${fmtNum(NAIVE.diff)} − ${fmtFixed(NA.hw95, 2)} = ${fmtFixed(NA.lo95, 2)} do ${fmtNum(NAIVE.diff)} + ${fmtFixed(NA.hw95, 2)} = ${fmtFixed(NA.hi95, 2)} ms. Górny koniec to ${fmtFixed(NA.hi95, 2)} / ${fmtFixed(MEAN_MS, 2)} = ${fmtPct(NA.hi95 / MEAN_MS)} średniego czasu klatki. Niebieski pas ±${M} ms wyjaśnimy w następnym kroku.`,
    why: `„Nieistotne” znaczy tylko tyle, że zero jest zgodne z danymi. Ale pogorszenie o ${fmtFixed(NA.hi95, 2)} ms też jest z nimi zgodne. Przy ${fmtInt(NAIVE.n)} sesjach test łatwo przeocza prawdziwe pogorszenie, czyli popełnia [[błąd drugiego rodzaju]] (lekcja 7.3); przedział (lekcja 7.6) pokazuje, czego dane nie wykluczają.`,
    formulas: () => [upperFormula(NAIVE.diff, SE_N, Z95, NA.hi95, '95%')],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'margines', title: 'Margines z góry',
    what: `Wymaganie produktu: FPS nie gorszy o więcej niż ${fmtPct(FPS_DROP)}. Liczymy je w czasie klatki, bo uśrednia się czasy klatek, a nie FPS (lekcja 12.8). Przy spadku FPS o ${fmtPct(FPS_DROP)} czas klatki rośnie 1 / ${fmtNum(1 - FPS_DROP, 2)} = ${fmtFixed(1 + EXACT_RISE, 4)} raza, czyli o ${fmtPct(EXACT_RISE, 2)}. Dla małych procentów to prawie to samo, więc margines = ${fmtNum(FPS_DROP, 2)} × ${fmtFixed(MEAN_MS, 2)} = ${M} ms. To [[margines równoważności]] (equivalence margin): [[próg ważności]] z lekcji 7.5 użyty jako granica testu. Pomarańczowy obszar powyżej +${M} ms to pogorszenie, które się liczy.`,
    why: `Margines ustala się przed zebraniem danych, z wymagania produktu, a nie z wyniku. Bez niego zdanie „brak różnicy” nie ma treści: każde badanie ma jakąś rozdzielczość i nie widzi zmian mniejszych od niej. Z marginesem da się zapytać konkretnie: czy pogorszenie jest mniejsze niż ${M} ms?`,
    formulas: () => [marginFormula()],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'nie-gorzej', title: 'Odwrócone pytanie: „nie gorzej niż”',
    what: `Odwracamy role. [[hipoteza zerowa|Hipoteza zerowa]] (sceptyk) mówi teraz: „build pogorszył czas klatki o ${M} ms albo więcej”. Dane muszą ją obalić. To [[test jednostronny]] (lekcja 7.4): [[miara testowa]] = (margines − różnica) / błąd standardowy różnicy = (${M} − ${fmtNum(NAIVE.diff)}) / ${fmtSe(SE_N)} = ${fmtFixed(NA.zWorse, 2)}, p = ${fmtP(NA.pWorse)}. Ten sam wynik widać w przedziale. Połowa 90% przedziału = ${fmtNum(Z90, 3)} × ${fmtSe(SE_N)} = ${fmtFixed(NA.hw90, 2)}, więc przedział biegnie od ${fmtNum(NAIVE.diff)} − ${fmtFixed(NA.hw90, 2)} = ${fmtFixed(NA.lo90, 2)} do ${fmtNum(NAIVE.diff)} + ${fmtFixed(NA.hw90, 2)} = ${fmtFixed(NA.hi90, 2)} ms (gruby odcinek). Brak pogorszenia jest wykazany, gdy górny koniec 90% przedziału leży poniżej marginesu. Tu górny koniec to ${ms2(NA.hi90)} ms — nie wykazano. To [[test „nie gorzej niż”]] (non-inferiority test).`,
    why: `Dlaczego 90%: test jest jednostronny na poziomie 5%, a nad górnym końcem 90% przedziału zostaje dokładnie 5% dzwonu (lekcja 7.6). Wynik „bezpieczny” musi wykluczyć pogorszenie, a nie tylko go nie wykazać. Pytanie na następny krok: ile danych trzeba, żeby to w ogóle było możliwe?`,
    formulas: () => [worseFormula(NAIVE.diff, SE_N)],
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'ile-danych', title: `Czy ${fmtInt(NAIVE.n)} sesji może wystarczyć?`, predict: predictPower,
    what: (s) => `Załóżmy, że build nic nie zmienia. Wynik skacze wtedy wokół zera z typowym rozrzutem ${fmtSe(SE_N)} ms, a górny koniec 90% przedziału leży ${fmtFixed(NA.hw90, 2)} ms nad wynikiem. Żeby zszedł poniżej marginesu, wynik musi wypaść poniżej ${M} − ${fmtFixed(NA.hw90, 2)} = ${fmtFixed(MARGIN - NA.hw90, 2)} ms. Szansa = szansa dzwonu poniżej (${M} / ${fmtSe(SE_N)} − ${fmtNum(Z90, 3)}) = szansa poniżej ${fmtFixed(POWER_Z, 2)}, czyli ${fmtPct(POWER_N)}. To [[moc testu]] „nie gorzej niż” przy ${fmtInt(NAIVE.n)} sesjach. Sprawdzenie symulacją: w tym losowaniu bezpieczeństwo wykazało ${fmtInt(s.checkHits ?? 0)} z ${fmtInt(CHECK_COUNT)} badań. [[analiza mocy|Analiza mocy]] (lekcja 7.7) mówi, ile sesji trzeba dla mocy 80%: 2 × (${fmtNum(Z90, 3)} + ${fmtNum(Z_POW80, 3)})² × ${fmtFixed(SD, 2)}² / ${M}² = ${fmtInt(N_NONINF)} na grupę.`,
    why: `Wykazanie braku pogorszenia wymaga przedziału węższego niż margines. Przy ${fmtInt(NAIVE.n)} sesjach połowa 90% przedziału (${fmtFixed(NA.hw90, 2)} ms) jest ${krotnie(NA.hw90 / MARGIN)} większa od marginesu. Potrzeba ${fmtInt(N_NONINF)} / ${fmtInt(NAIVE.n)} = ${fmtInt(Math.round(N_NONINF / NAIVE.n))} razy więcej sesji niż w raporcie naiwnym.`,
    formulas: () => [nFormula(Z_POW80)],
    apply: (s, env) => ({ ...s, phase: 4, checkHits: checkNaivePower(env.rng(STREAM_CHECK)) }),
  },
  {
    id: 'tost', title: 'Równoważność: dwa testy jednostronne',
    what: `Właściwe badanie: ${nn(STUDY)} sesji. Przy ok. ${fmtInt(PER_DAY)} sesjach Areny dziennie na stronę to ${fmtInt(STUDY.n)} / ${fmtInt(PER_DAY)} = ${fmtInt(Math.round(DAYS))} dni, w praktyce ${fmtCount(WEEKS, 'pełny tydzień', 'pełne tygodnie', 'pełnych tygodni')}, żeby każdy dzień tygodnia trafił do obu grup tyle samo razy (lekcja 11.15). Wynik: ${ms2(STUDY.diff)} ms. Błąd standardowy różnicy = ${fmtFixed(SD, 2)} × √(2 / ${fmtInt(STUDY.n)}) = ${fmtSe(SE_S)} ms. Na granicach marginesu stoi dwóch sceptyków (niebieskie dzwony). Test 1, „pogorszenie o ${M} albo więcej”: (${M} − ${fmtNum(STUDY.diff)}) / ${fmtSe(SE_S)} = ${fmtFixed(ST.zWorse, 2)}, p ${pText(ST.pWorse)}. Test 2, „poprawa o ${M} albo więcej”: (${fmtNum(STUDY.diff)} + ${M}) / ${fmtSe(SE_S)} = ${fmtFixed(ST.zBetter, 2)}, p ${pText(ST.pBetter)}. Oba p są poniżej ${fmtNum(0.05, 2)}: wynik (fioletowy) wypadł w ogonach obu dzwonów, za ich granicami 5%, więc równoważne. To samo z przedziału: ${fmtNum(Z90, 3)} × ${fmtSe(SE_S)} = ${fmtFixed(ST.hw90, 2)}, więc 90% przedział biegnie od ${fmtNum(STUDY.diff)} − ${fmtFixed(ST.hw90, 2)} = ${fmtFixed(ST.lo90, 2)} do ${fmtNum(STUDY.diff)} + ${fmtFixed(ST.hw90, 2)} = ${fmtFixed(ST.hi90, 2)} ms i leży cały w pasie ±${M}. To [[test równoważności]] (equivalence test, TOST — two one-sided tests).`,
    why: `Dlaczego 90%, a nie 95%: każdy z dwóch testów zostawia 5% dzwonu po swojej stronie, a 90% przedział ma po 5% nad sobą i pod sobą (lekcje 7.4 i 7.6). Równoważność jest potrzebna, gdy liczą się obie strony: np. czas ładowania ma się nie zmienić ani w górę, ani w dół, bo pod niego skalibrowano animację. Gdy liczy się tylko pogorszenie, wystarczy „nie gorzej niż”.`,
    formulas: () => [worseFormula(STUDY.diff, SE_S), betterFormula(STUDY.diff, SE_S)],
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'cztery', title: 'Cztery wyniki', controls: ['scenariusz'],
    what: (_s, env) => {
      const sc = scenarioOf(env.params.scenariusz), a = analyzeStudy(sc), v = verdictOf(a);
      const why = {
        rownowazne: `Zero leży w 95% przedziale, więc różnicy nie wykazano; 90% przedział mieści się w pasie, więc równoważne.`,
        nierozstrzygniete: `Zero leży w 95% przedziale, więc różnicy nie wykazano. Ale górny koniec 90% przedziału wystaje ponad ${M}, więc równoważności też nie wykazano: wynik nierozstrzygnięty, potrzeba więcej danych.`,
        gorzej: `Zero leży poza 95% przedziałem, po stronie pogorszenia: istotnie gorzej. Górny koniec 90% przedziału jest ponad ${M}, więc „nie gorzej niż” nie wykazano.`,
        lepiej: `Zero leży poza 95% przedziałem, po stronie poprawy: istotnie lepiej.`,
        'rozne-i-rownowazne': `Zero leży poza 95% przedziałem, więc zmiana jest wykryta. Ale cały 90% przedział leży w pasie, więc jest mniejsza od marginesu: istotnie różne i równoważne zarazem.`,
      }[v];
      return `Cztery badania na tle marginesu ±${M} ms. Dwa pytania: „czy różne?” — zero poza 95% przedziałem (cienki odcinek); „czy równoważne?” — 90% przedział (gruby) cały w pasie. Wynik ${sc.id} (${nn(sc)} sesji): różnica ${ms2(sc.diff)} ms, 90% przedział ${range2(a.lo90, a.hi90)} ms, 95% przedział ${range2(a.lo95, a.hi95)} ms, p zwykłego testu ${pText(a.pTwo)}. ${why} Przełączaj „Scenariusz”.`;
    },
    why: 'Zwykły test pyta „czy jest jakakolwiek zmiana?”, test równoważności — „czy zmiana jest mniejsza od marginesu?”. To dwa różne pytania, więc mogą dać każdą z czterech kombinacji. Raport musi powiedzieć, o które pytał.',
    formulas: (_s, env) => {
      const sc = scenarioOf(env.params.scenariusz), a = analyzeStudy(sc);
      return [upperFormula(sc.diff, a.se, Z90, a.hi90, '90%')];
    },
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `Raport naiwny (p = ${P_N}) nie wykazuje bezpieczeństwa: jego 95% przedział sięga ${ms2(NA.hi95)} ms, więc dane są zgodne z pogorszeniem ${krotnie(NA.hi95 / MARGIN)} większym niż margines. Żeby wykazać „nie gorzej niż ${fmtPct(FPS_DROP)} FPS”, trzeba: przed badaniem ustalić margines ${M} ms z wymagania produktu; zebrać ok. ${fmtInt(N_NONINF)} sesji na grupę; ogłosić bezpieczeństwo dopiero wtedy, gdy górny koniec 90% przedziału leży poniżej ${M} ms. Badanie ${nn(STUDY)} to spełnia: górny koniec ${ms2(ST.hi90)} ms.`,
    why: `Brak dowodu pogorszenia to nie dowód jego braku. Test „nie gorzej niż” zamienia role, więc obalić trzeba pogorszenie. Gdy liczą się obie strony, robimy dwa takie testy naraz (równoważność); przy tej samej mocy 80% trzeba wtedy ${fmtInt(N_EQUIV)} sesji na grupę, bo każdy z dwóch testów musi przejść z szansą ok. 90%, więc w miejsce ${fmtNum(Z_POW80, 3)} wchodzi ${fmtNum(Z_POW90, 3)}.`,
    formulas: () => [nFormula(Z_POW90)],
    apply: (s) => ({ ...s, phase: 7 }),
  },
];

const lesson: Lesson<State> = {
  id: '7.12',
  title: 'Jak wykazać, że nowy build nie pogorszył wydajności?',
  part: 7,
  level: 'rdzeń',
  requires: ['7.4', '7.6'],
  defaultSeed: DEFAULT_SEED_712,
  question: `Build ${BUILD_NEW} przepisał system cząsteczek w Arenie. Cel zespołu: „nie pogorszyć FPS o więcej niż ${fmtPct(FPS_DROP)}”. Pierwszy raport: ${nn(NAIVE)} sesji, czas klatki ${D_N} ms, test różnicy p = ${P_N} — „brak istotnej różnicy, build bezpieczny”. Czy to dowód, że nie pogorszyliśmy? Jak to wykazać naprawdę i ile danych to wymaga?`,
  params: [scenarioParam],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};
export default lesson;

/** Do testu: liczby kroków z jednego miejsca. */
export const SHOWN = { NA, ST, SE_N, SE_S, POWER_N, seExact };

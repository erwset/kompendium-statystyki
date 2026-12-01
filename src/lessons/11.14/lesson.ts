import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtSigned } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  AFTER_W, BEFORE_W, BUILD, BUILD_DOSE, BUILD_ONLY, CHOICES_1MS, COUNTER_FIT, DEFAULT_SEED_X, DEPLOY, DOSES, DOSE_FIT, DRIVERS, FAKE, HW, HW_BIAS, HW_GAP, HW_SHIFT,
  K_DEFAULT, NAIVE, NEED_1MS, NEED_ULTRA, NO_CHANGE, P_LIMIT, SHOWN, TRAIT_MS, ULTRA_MS, WORLD0, baseOf, buildVerdict, fakeFailCount, gridRange, rnd, runChecks, worldOf, type Base, type Checks,
} from './model';
import { F_STEP, cardsFor, teczkaScene, type Panel, type SeriesRow } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; base: Base }   // faza + szeregi placebo wylosowane z ziarna
const STEP_ORDER = ['wniosek', 'falszywa-data', 'metryki', 'hol', 'okno', 'cecha', 'dawka', 'teczka'] as const;
const stepNo = (id: (typeof STEP_ORDER)[number]): number => STEP_ORDER.indexOf(id) + 1;
const f2 = (x: number): string => fmtFixed(x, 2), f3 = (x: number): string => fmtFixed(x, 3);
const { LVL, SE, TM, LO, HI, THRESH } = SHOWN;
const drivers = (env: Env): boolean => env.params.sterowniki === true;
const counter = (env: Env): boolean => env.params.kontr === true;

// ── dane kroków: szeregi placebo z ziarna, świat zwykły albo ze sterownikami ──
const CACHE = new WeakMap<Base, Checks[]>();
const cfgOf = (withDrivers: boolean) => (withDrivers ? { ...WORLD0, effect: BUILD_ONLY, drivers: true } : WORLD0);
export function checksOf(base: Base, withDrivers: boolean): Checks {
  let c = CACHE.get(base);
  if (!c) { c = []; CACHE.set(base, c); }
  const i = withDrivers ? 1 : 0;
  return (c[i] ??= runChecks(worldOf(base, NO_CHANGE, cfgOf(withDrivers)), K_DEFAULT, true));
}
/** Liczby pokazywane dla metryki placebo: skok, błąd i granica 2 × błąd z tych samych zaokrągleń. */
export function shownPlacebo(level: number, se: number, d: number): { jump: number; se: number; limit: number; pass: boolean } {
  const j = rnd(level, d), s = rnd(se, d + 1), limit = rnd(K_DEFAULT * s, d);
  return { jump: j, se: s, limit, pass: Math.abs(j) <= limit };
}
const worldRows = (ch: Checks, which: Array<'arena' | 'load' | 'sess' | 'hol'>, y: Record<string, readonly number[]>): SeriesRow[] => which.map((w) => (
  w === 'arena' ? { y: y.arena, f: ch.main, title: 'Arena [ms]', digits: 2, unit: 'ms' }
    : w === 'hol' ? { y: y.hol, f: ch.hol, title: 'Hol [ms]', digits: 2, unit: 'ms' }
      : w === 'load' ? { y: y.load, f: ch.load, title: 'ładowanie [s]', digits: 2, unit: 's' }
        : { y: y.sess, f: ch.sess, title: 'sesje dziennie', digits: 1, unit: '' }));
function seriesOf(base: Base, withDrivers: boolean): Record<string, readonly number[]> {
  return { ...worldOf(base, NO_CHANGE, cfgOf(withDrivers)) };
}

const CARD_OF: Record<number, number | null> = { 0: null, 1: null, 2: 0, 3: 1, 4: 2, 5: 3, 6: 4, 7: 5, 8: null };
const CAPTIONS: Record<number, string> = {
  0: 'Wynik z lekcji 11.7: kropki przed buildem i po nim, przerywana linia to przedłużony okres „przed”.',
  1: 'Każda karta teczki atakuje inne zagrożenie; drugi wiersz mówi które.',
  2: `Kropki: skoki przy ${FAKE.jumps.length} fałszywych datach. Pionowe kreski: prawdziwy skok i ta sama wielkość z plusem.`,
  3: 'Dwie metryki, których build nie dotyka, w tym samym modelu co Arena.',
  4: 'Arena i Hol w tym samym modelu. Hol nie ma cząsteczek.',
  5: 'Kafelek = para okien. Kolor pełniejszy: przedział bez zera; bledszy: przedział obejmuje zero.',
  6: 'Nad krzywą obciążenie przekracza próg i wniosek upada.',
  7: 'Każda kropka to tydzień wdrożenia; przerywane linie pokazują przedział nachylenia.',
  8: 'Teczka po wszystkich sprawdzianach.',
};
function view(s: State, env: Env): SceneSpec {
  const p = s.phase, drv = p === 4 && drivers(env), ch = checksOf(s.base, drv), y = seriesOf(s.base, drv);
  const panel: Panel = p === 2 ? { kind: 'fake', jumps: ch.fake.jumps, actual: ch.main.level }
    : p === 3 ? { kind: 'series', rows: worldRows(ch, ['load', 'sess'], y) }
      : p === 4 ? { kind: 'series', rows: worldRows(ch, ['arena', 'hol'], y) }
        : p === 5 ? { kind: 'grid', cells: ch.grid, naive: NAIVE }
          : p === 6 ? { kind: 'map' }
            : p === 7 ? { kind: 'dose', counter: counter(env) }
              : { kind: 'series', rows: worldRows(ch, ['arena'], y) };
  const done = p === 0 ? -1 : p === 1 ? 0 : p === 8 ? 6 : p - 1;
  return teczkaScene(F_STEP, panel, cardsFor(ch, done), CARD_OF[p], p === 4 && drv ? `Świat ze sterownikami: wszystkie strefy przyspieszyły w dniu ${DEPLOY}.` : CAPTIONS[p]);
}
const setup = (env: Env): State => ({ phase: 0, base: baseOf(env.seed) });

// ── predykcje ──
export const PREDICT_BUILD = '11.14-p-build', PREDICT_TRAIT = '11.14-p-cecha';
const predictBuild: PredictTask = {
  kind: 'predykcja', id: PREDICT_BUILD, title: 'Ile zrobił sam build',
  prompt: `Wyobraź sobie świat, w którym nowe sterowniki skróciły klatkę we wszystkich strefach o ${fmtNum(-DRIVERS)} ms, a Arena nadal pokazuje skok ${f2(LVL)} ms. **Ile zrobił sam build?** Wpisz liczbę od −2 do 0.`,
  input: { type: 'number', min: -2, max: 0, step: 0.05, unit: 'ms', format: (v) => `${fmtNum(v, 2)} ms` },
  hints: [
    `Skok Areny to suma dwóch rzeczy, które zaszły w dniu ${DEPLOY}.`,
    'Sterowniki dały Arenie tyle samo co każdej innej strefie. Reszta skoku należy do buildu.',
    `build = skok Areny − skok od sterowników = ${f2(LVL)} − (${fmtNum(DRIVERS)}) = ${f2(BUILD_ONLY)} ms`,
  ],
  explanation: 'Strefa, której build nie dotyczy, pokazuje, ile zrobiłyby same sterowniki. Odejmujemy to od skoku Areny.',
  reveal: (answer) => {
    const g = Number(answer), verdict = buildVerdict(g);
    return {
      truthText: `${f2(BUILD_ONLY)} ms`, verdict,
      comment: verdict === 'trafione' ? 'Od skoku Areny odjęte to, co zrobiłyby same sterowniki. Tak pracuje strefa, której build nie dotyczy.'
        : Math.abs(g - LVL) < Math.abs(g - BUILD_ONLY) ? `Arena łączy build i sterowniki: ${f2(LVL)} ms to suma obu. Sama Arena nie odróżni jednego od drugiego.`
          : `Blisko. Rachunek: ${f2(LVL)} − (${fmtNum(DRIVERS)}) = ${f2(BUILD_ONLY)} ms.`,
    };
  },
  samples: { correct: BUILD_ONLY, wrong: LVL },
};
const predictTrait: PredictTask = {
  kind: 'predykcja', id: PREDICT_TRAIT, title: 'Jak silna musiałaby być cecha',
  prompt: `Cecha, której nie zapisujemy, dokłada ${fmtNum(TRAIT_MS)} ms do czasu klatki. Wniosek przestaje się trzymać, gdy cecha przesunie wynik o więcej niż ${f2(THRESH)} ms. **O ile punktów procentowych musiałby zmienić się jej udział?**`,
  input: { type: 'choice', options: CHOICES_1MS.map((v) => ({ id: String(v), text: `o ${fmtInt(v)} punktów` })) },
  hints: [
    'Przesunięcie wyniku = siła cechy × zmiana jej udziału.',
    `Siła to ${fmtNum(TRAIT_MS)} ms, więc zmiana udziału musi dać ${f2(THRESH)} ms przesunięcia.`,
    `udział = ${f2(THRESH)} / ${fmtNum(TRAIT_MS)} = ${f2(THRESH / TRAIT_MS)}, czyli ${fmtInt(NEED_1MS)} punktów procentowych`,
  ],
  explanation: `Słaba cecha musi być bardzo nierówno rozłożona, żeby wywrócić wniosek: ${fmtInt(NEED_1MS)} punktów to więcej niż połowa wszystkich sesji.`,
  reveal: (answer) => {
    const ok = String(answer) === String(NEED_1MS);
    return {
      truthText: `${fmtInt(NEED_1MS)} punktów`, verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? `${f2(THRESH)} / ${fmtNum(TRAIT_MS)} = ${f2(THRESH / TRAIT_MS)}. Cecha o sile 1 ms musiałaby zmienić udział o ponad połowę sesji. To mało wiarygodne.`
        : String(answer) === String(NEED_ULTRA) ? `${fmtInt(NEED_ULTRA)} punktów wystarczy cesze ${fmtNum(ULTRA_MS)} ms (ultra). Cecha ${fmtNum(TRAIT_MS)} ms jest ${fmtNum(ULTRA_MS)} razy słabsza, więc potrzebuje ${fmtNum(ULTRA_MS)} razy większej nierówności.`
          : `Przy ${fmtInt(CHOICES_1MS[0])} punktach przesunięcie to ${fmtNum(TRAIT_MS)} × ${fmtNum(CHOICES_1MS[0] / 100, 2)} = ${fmtNum((TRAIT_MS * CHOICES_1MS[0]) / 100, 2)} ms, za mało, żeby przekroczyć ${f2(THRESH)} ms.`,
    };
  },
  samples: { correct: String(NEED_1MS), wrong: String(CHOICES_1MS[0]) },
};

// ── wzory ──
const term = (label: string, value: number, text: string, tag?: string) => (tag ? { label, value, text, tag } : { label, value, text });
function fakeFormula(ch: Checks): LiveFormula {
  return { result: term('wartość p fałszywej daty', ch.fake.p, f3(ch.fake.p)),
    expr: ['(', '1', '+', term(`fałszywe daty z |skokiem| ≥ ${f2(Math.abs(LVL))} ms`, ch.fake.count, fmtInt(ch.fake.count)), ')', '/', '(', '1', '+', term('liczba fałszywych dat', ch.fake.jumps.length, fmtInt(ch.fake.jumps.length)), ')'],
    note: `Karta przechodzi, gdy p ≤ ${fmtNum(P_LIMIT, 2)}.` };
}
function limitFormula(name: string, se: number, d: number, unit: string): LiveFormula {
  const s = rnd(se, d + 1), lim = rnd(K_DEFAULT * s, d);
  return { result: term(`granica dla metryki ${name}`, lim, `${fmtFixed(lim, d)}${unit}`), expr: [fmtInt(K_DEFAULT), '×', term(`błąd skoku metryki ${name}`, s, fmtFixed(s, d + 1))] };
}
function holFormula(ch: Checks): LiveFormula {
  const a = rnd(ch.main.level, 2), h = rnd(ch.hol.level, 2);
  return { result: term('efekt buildu po grupie placebo', rnd(a - h, 2), `${f2(rnd(a - h, 2))} ms`),
    expr: [term('skok Areny', a, f2(a)), '−', '(', term('skok Holu', h, f2(h)), ')'], note: 'Liczby z tego losowania szeregu Holu.' };
}
function thresholdFormula(): LiveFormula {
  return { result: term('próg wywrócenia', THRESH, `${f2(THRESH)} ms`),
    expr: [term('|skok|', Math.abs(LVL), f2(Math.abs(LVL))), '−', term('mnożnik', TM, f2(TM)), '×', term('błąd z poprawką', SE, f2(SE))] };
}

function spreadFormula(ch: Checks): LiveFormula {
  const [hi, lo] = gridRange(ch.grid).map((v) => rnd(v, 2));
  return { result: term('rozrzut skoków między oknami', rnd(hi - lo, 2), `${f2(rnd(hi - lo, 2))} ms`),
    expr: [term('skok najbliżej zera', hi, f2(hi)), '−', '(', term('skok najdalej od zera', lo, f2(lo)), ')'], note: `Dla porównania: połowa przedziału głównego wyniku to ${f2(rnd((HI - LO) / 2, 2))} ms.` };
}
function doseFormula(isCounter: boolean): LiveFormula {
  const fit = isCounter ? COUNTER_FIT : DOSE_FIT, a = rnd(fit.intercept, 2), b = rnd(fit.slope, 2);
  return { result: term('prosta przy 100% wdrożenia', rnd(a + b, 2), `${f2(rnd(a + b, 2))} ms`),
    expr: [term('prosta przy 0%', a, f2(a)), '+', '(', term('nachylenie na 100%', b, f2(b)), ')'],
    note: isCounter ? 'Prawie cała zmiana jest już przy zerowej dawce: build jej nie tłumaczy.' : 'Przy zerowej dawce prosta jest prawie w zerze: zmiana rośnie razem z odsetkiem sesji z buildem.' };
}

// ── teksty zależne od losowania ──
const verbPass = (ok: boolean): string => (ok ? 'przechodzi' : 'zawodzi');
function metricsText(ch: Checks): string {
  const l = shownPlacebo(ch.load.level, ch.load.seAdj, 2), s = shownPlacebo(ch.sess.level, ch.sess.seAdj, 1);
  const both = l.pass && s.pass, none = !l.pass && !s.pass;
  return `W tym losowaniu: ładowanie ${fmtSigned(l.jump, 2)} s przy granicy ${fmtFixed(l.limit, 2)} s, sesje ${fmtSigned(s.jump, 1)} sesji dziennie przy granicy ${fmtFixed(s.limit, 1)}. `
    + (both ? 'Obie metryki mieszczą się w granicy, karta przechodzi.'
      : `${none ? 'Obie metryki przekraczają' : 'Jedna metryka przekracza'} granicę, karta zawodzi. Przy dwóch metrykach i progu ${fmtInt(K_DEFAULT)} błędów zdarza się to czasem z samego szumu (pułapka 2).`);
}
function holText(ch: Checks, drv: boolean): string {
  const h = shownPlacebo(ch.hol.level, ch.hol.seAdj, 2), a = rnd(ch.main.level, 2), diff = rnd(a - h.jump, 2);
  if (!drv) return `W tym losowaniu Hol: skok ${fmtSigned(h.jump, 2)} ms przy granicy ${fmtFixed(h.limit, 2)} ms, karta ${verbPass(h.pass)}. `
    + `Włącz przełącznik „sterowniki w dniu ${DEPLOY}”: zobaczysz świat, w którym wszystkie strefy przyspieszyły o ${fmtNum(-DRIVERS)} ms, a build dał tylko ${f2(BUILD_ONLY)} ms.`;
  return `Świat ze sterownikami: od dnia ${DEPLOY} wszystkie strefy ${fmtSigned(DRIVERS, 1)} ms, build tylko ${f2(BUILD_ONLY)} ms. Arena pokazuje ten sam skok ${f2(a)} ms. `
    + `Hol: ${fmtSigned(h.jump, 2)} ms przy granicy ${fmtFixed(h.limit, 2)} ms, karta ${verbPass(h.pass)}. `
    + `Efekt buildu po odjęciu Holu: ${f2(a)} − (${f2(h.jump)}) = ${f2(diff)} ms w tym losowaniu (prawda: ${f2(BUILD_ONLY)} ms).`;
}
function windowText(ch: Checks): string {
  const [hi, lo] = gridRange(ch.grid), zero = ch.grid.filter((c) => c.zero), n = ch.grid.length;
  const zeroText = zero.length === 0 ? 'Żaden przedział nie obejmuje zera.'
    : `${zero.length === 1 ? 'Tylko jeden przedział obejmuje' : `${fmtCount(zero.length, 'przedział obejmuje', 'przedziały obejmują', 'przedziałów obejmuje')}`} zero (${fmtList(zero.map((c) => `${c.before} / ${c.after} dni`))}): krótkie okna dają szeroki przedział.`;
  return `Powtarzamy analizę przy ${fmtCount(n, 'parze', 'parach', 'parach')} okien: ${BEFORE_W.length} długości okresu „przed” (${BEFORE_W[0]}–${BEFORE_W[BEFORE_W.length - 1]} dni) × ${AFTER_W.length} długości „po” (${AFTER_W[0]}–${AFTER_W[AFTER_W.length - 1]} dni). `
    + `Model z rytmem, sam skok, poprawka z r. To [[analiza wrażliwości]] (sensitivity analysis): to samo pytanie przy innych rozsądnych wyborach analityka. `
    + `Zły wynik zapisany z góry: skok przy którejś parze poza przedziałem głównego wyniku (od ${f2(LO)} do ${f2(HI)}). Skoki leżą od ${f2(hi)} do ${f2(lo)} ms, karta ${verbPass(ch.pass.okno)}. ${zeroText} `
    + `Naiwne „średnia po − średnia przed” dla okien ±${AFTER_W.join(' / ±')} dni: ${NAIVE.map((v) => f2(v)).join(' / ')} ms.`;
}
function summaryText(ch: Checks): string {
  const [hi, lo] = gridRange(ch.grid);
  const metrics = ch.pass.ladowanie && ch.pass.sesje;
  const failed = [!ch.pass.data && 'fałszywa data', !metrics && 'metryki placebo', !ch.pass.hol && 'Hol', !ch.pass.okno && 'okno'].filter((x): x is string => Boolean(x));
  const head = `Fałszywa data: ${ch.pass.data ? 'przeszła' : 'zawiodła'}. Metryki placebo: ${metrics ? 'przeszły' : 'zawiodły'}. Hol: ${ch.pass.hol ? 'przeszedł' : 'zawiódł'}. `
    + `Okno: od ${f2(hi)} do ${f2(lo)} ms${ch.pass.okno ? ', stabilnie' : ''}. Ukryta cecha: musiałaby być silna (ultra: ${fmtInt(NEED_ULTRA)} punktów). Dawka–efekt: niedostępna. `;
  return head + (failed.length === 0
    ? `Wniosek „build ${BUILD} skrócił klatkę o ok. ${fmtNum(Math.abs(LVL), 1)} ms” przetrwał próby obalenia na pięciu frontach. To nie dowód, ale alternatywy z lekcji 11.4 stają się mało prawdopodobne. Jak to zapisać w raporcie, pokazuje lekcja 11.17.`
    : `W tym losowaniu zawiodło: ${fmtList(failed)}. Zawiedziony sprawdzian mówi, co zbadać: najpierw szukamy przyczyny (pułapka 2), dopiero potem ważymy wniosek.`);
}

const steps: Array<Step<State>> = [
  {
    id: 'wniosek', title: 'Wniosek i jego wrogowie',
    what: `[[przerwany szereg czasowy|Przerwany szereg]] z lekcji 11.7 dał skok ${f2(LVL)} ms w dniu ${DEPLOY} (95%: od ${f2(LO)} do ${f2(HI)}, błąd z poprawką ${f2(SE)} ms). Po prawej teczka: sześć kart, każda atakuje inne [[zagrożenie porównania przed/po|zagrożenie]] z lekcji 11.4, wpisane w drugi wiersz karty. Karta to [[sprawdzian wiarygodności]] (validity check): analiza, której wynik, ustalony z góry, obaliłby wniosek, gdyby był fałszywy.`,
    why: `Sprawdzian ma sens tylko wtedy, gdy mógł wyjść źle. Dlatego przy każdej karcie zapisujemy przed liczeniem, jaki wynik byłby „zły”. W kroku ${stepNo('falszywa-data')} zaczynamy od karty, która sprawdza samą metodę.`,
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'falszywa-data', title: 'Fałszywa data',
    what: (s, _env) => {
      const ch = checksOf(s.base, false), mx = Math.max(...ch.fake.jumps.map(Math.abs)), n = ch.fake.jumps.length;
      const bad = fakeFailCount(n), pBad = (1 + bad) / (1 + n);
      const badText = bad === 1 ? 'choć jedna fałszywa data' : `co najmniej ${fmtCount(bad, 'fałszywa data', 'fałszywe daty', 'fałszywych dat')}`;
      return `Ten sam model liczymy na samym okresie „przed” (dni 0–${DEPLOY - 1}) i udajemy wdrożenie w każdym z ${n} dni od ${ch.fake.dates[0]} do ${ch.fake.dates[ch.fake.dates.length - 1]}: to [[test fałszywej daty]] z lekcji 11.7. Zły wynik zapisany z góry: ${badText} ze skokiem co najmniej ${f2(Math.abs(LVL))} ms, bo wtedy p = (1 + ${fmtInt(bad)}) / (1 + ${n}) = ${f3(pBad)}, więcej niż ${fmtNum(P_LIMIT, 2)}. Największy fałszywy skok ma ${f2(mx)} ms, więc takich dat jest ${fmtInt(ch.fake.count)}. Wartość p wynosi ${f3(ch.fake.p)}, karta ${verbPass(ch.pass.data)}.`;
    },
    why: `Ten sprawdzian bada metodę: czy model znajduje skoki tam, gdzie ich nie było. Nie mówi nic o tym, co jeszcze wydarzyło się w dniu ${DEPLOY}. Na to są następne karty.`,
    formulas: (s, _env) => [fakeFormula(checksOf(s.base, false))],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'metryki', title: 'Metryka, która nie powinna drgnąć',
    what: (s, _env) => `Build ${BUILD} zmienia wyłącznie renderer cząsteczek. Ten sam model liczymy więc na czasie ładowania Areny i na liczbie sesji dziennie w Arenie. Każda z nich to [[metryka placebo]] (placebo metric). Zły wynik zapisany z góry: skok większy niż ${fmtInt(K_DEFAULT)} błędy w którąkolwiek stronę. ${metricsText(checksOf(s.base, false))}`,
    why: `Jeśli w dniu ${DEPLOY} zmieniło się coś innego (pomiar, ruch, serwer), zwykle rusza też metryki, których build nie dotyka. Liczba sesji sprawdza przy okazji zmianę składu z lekcji 11.4: gdyby przyszło dużo nowych graczy, sesji byłoby wyraźnie więcej.`,
    formulas: (s, _env) => { const ch = checksOf(s.base, false); return [limitFormula('ładowanie', ch.load.seAdj, 2, ' s'), limitFormula('sesje', ch.sess.seAdj, 1, '')]; },
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'hol', title: 'Grupa, której zmiana nie dotyczy', predict: predictBuild, controls: ['sterowniki'],
    what: (s, env) => `Hol nie ma cząsteczek, więc build go nie dotyczy, ale dotyczą go te same zdarzenia w całej Stacji: sterowniki, porządki zasobów. To [[grupa placebo]] (placebo group). Zły wynik zapisany z góry: skok w Holu większy niż ${fmtInt(K_DEFAULT)} błędy. ${holText(checksOf(s.base, drivers(env)), drivers(env))}`,
    why: `Przerwany szereg nie widzi [[zdarzenie współbieżne|zdarzenia współbieżnego]]: przedłużona linia Areny nie wie o sterownikach. Grupa placebo je widzi. To ta sama myśl co [[różnica w różnicach]] z lekcji 11.8, tylko użyta jako sprawdzian.`,
    formulas: (s, env) => [holFormula(checksOf(s.base, drivers(env)))],
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'okno', title: 'Wrażliwość na długość okna',
    what: (s, _env) => windowText(checksOf(s.base, false)),
    formulas: (s) => [spreadFormula(checksOf(s.base, false))],
    why: `Wynik, który zależy od wyboru okna, jest wynikiem wyboru: to [[ogród rozwidlających się ścieżek|ogród ścieżek]] z lekcji 7.9. Stabilny wynik niczego nie dowodzi, ale nie da się go „wyklikać”. Naiwna różnica rośnie z oknem, bo w szeregu jest trend, którego ona nie odejmuje.`,
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'cecha', title: 'Ukryta cecha', predict: predictTrait,
    what: `Cechy, której nie zapisujemy, nie zmierzymy, ale możemy policzyć, jak silna musiałaby być. Rachunek: obciążenie = siła cechy × zmiana jej udziału między okresami. Wniosek „build skrócił klatkę” upada, gdy obciążenie przekroczy próg: |skok| − mnożnik × błąd = ${f2(Math.abs(LVL))} − ${f2(TM)} × ${f2(SE)} = ${f2(THRESH)} ms. `
      + `Ultra (+${fmtNum(ULTRA_MS)} ms, lekcja 11.3) musiałoby zmienić udział o ${f2(THRESH)} / ${fmtNum(ULTRA_MS)} = ${f2(THRESH / ULTRA_MS)}, czyli ${fmtInt(NEED_ULTRA)} punktów procentowych (udział ultra musiałby spaść). Cecha +${fmtNum(TRAIT_MS)} ms potrzebowałaby ${fmtInt(NEED_1MS)} punktów. `
      + `Udział słabego sprzętu znamy: ${HW.before}% przed, ${HW.after}% po. Słaby sprzęt ma klatkę dłuższą o ${fmtNum(HW.weakMs)} − ${fmtNum(HW.otherMs, 1)} = ${fmtNum(HW_GAP, 1)} ms, więc przesuwa wynik o ${fmtNum(HW_GAP, 1)} × ${fmtNum(HW_SHIFT / 100, 2)} = ${f2(HW_BIAS)} ms, i to w stronę zera.`,
    why: 'Ukrytej cechy nie zmierzymy, ale możemy powiedzieć, jak silna musiałaby być, i ocenić, czy to wiarygodne. Spadek udziału ultra o tyle punktów z dnia na dzień trudno byłoby przeoczyć w innych danych.',
    formulas: () => [thresholdFormula()],
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'dawka', title: `Dawka–efekt: build ${BUILD_DOSE} w Tarasie`, controls: ['kontr'],
    what: (_s, env) => `Dla buildu ${BUILD} tego sprawdzianu nie da się zrobić: aktualizacja była wymuszona, odsetek sesji z buildem skoczył z 0 do 100% jednego dnia (karta „nie da się”). Bierzemy osobny przypadek: build ${BUILD_DOSE} w Tarasie wdrażano stopniowo, ${DOSES.join(' / ')}% sesji w tygodniach 1–${DOSES.length}. `
      + `Prosta przez punkty: nachylenie ${f2(DOSE_FIT.slope)} ms na 100% wdrożenia (przedział od ${f2(DOSE_FIT.lower)} do ${f2(DOSE_FIT.upper)}), a przy 0% wdrożenia ${f2(DOSE_FIT.intercept)} ms, czyli prawie zero. To [[zależność dawka–efekt]] (dose–response relationship).`
      + (counter(env) ? ` Kontrprzykład: zmiana prawie taka sama przy każdej dawce. Nachylenie ${f2(COUNTER_FIT.slope)} (przedział od ${f2(COUNTER_FIT.lower)} do ${fmtSigned(COUNTER_FIT.upper, 2)}), a przy 0% aż ${f2(COUNTER_FIT.intercept)} ms: efekt nie zależy od tego, ile sesji ma build, więc przyczyna leży gdzie indziej.`
        : ' Włącz „kontrprzykład”, żeby zobaczyć, jak wygląda efekt z innego źródła.'),
    formulas: (_s, env) => [doseFormula(counter(env))],
    why: 'Gdy przyczyna działa, więcej przyczyny daje więcej skutku. Ten sprawdzian daje tylko wdrożenie stopniowe, dlatego lekcja 11.15 projektuje wdrożenia tak, żeby był możliwy.',
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'teczka', title: 'Odpowiedź: teczka',
    what: (s, _env) => summaryText(checksOf(s.base, false)),
    why: 'Teczka zawęża listę wyjaśnień, nie zamyka jej. Każdy sprawdzian łapie tylko swoje zagrożenia; to, czego nie dotknęła żadna karta, wciąż jest możliwe.',
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '11.14', title: `Build ${BUILD} dał ${fmtFixed(LVL, 1)} ms. Jak spróbować to obalić, zanim zrobi to ktoś inny?`, part: 11, level: 'rdzeń', requires: ['11.4'], defaultSeed: DEFAULT_SEED_X,
  question: `Przerwany szereg z lekcji 11.7 dał: build ${BUILD} skrócił czas klatki w Arenie o ${f2(Math.abs(LVL))} ms (95%: od ${f2(LO)} do ${f2(HI)}). Zanim raport pójdzie do zespołu, analityk chce sprawdzić, czy wynik nie jest dziełem czegoś innego: sterowników, trendu, wyboru okna, cechy graczy, której nie zapisujemy. Jakie sprawdziany zrobić, co każdy z nich może obalić i co robić z wynikiem, gdy któryś zawiedzie?`,
  params: [
    { id: 'sterowniki', label: `Sterowniki w dniu ${DEPLOY}`, help: `Świat, w którym wszystkie strefy przyspieszyły o ${fmtNum(-DRIVERS)} ms, a build dał tylko ${f2(BUILD_ONLY)} ms.`, kind: 'toggle', default: false },
    { id: 'kontr', label: 'Kontrprzykład', help: 'Zmiana prawie taka sama przy każdej dawce: efekt z innego źródła.', kind: 'toggle', default: false },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

/**
 * Lekcja 13.S1 — studium: „Build 1.5 poprawił wydajność w Arenie?”. Siedem etapów śledztwa:
 * naiwnie → zagrożenia → skład → przerwany szereg → Hol (różnica w różnicach) → sprawdziany → wniosek.
 */
import { ease } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned, krotnie } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BASE_CONFIG, COVER_WORLDS, DEFAULT_SEED_S1, PILOT, SESSIONS_ARENA, SESSIONS_HOL, SHARES_BEFORE, STRONG_AFTER, WEEKS,
  analyze, covers, drawWorld, itsJudge, methodsAgree, r2, r3, stepNo, truthOf, type Analysis, type Interval, type World,
} from './model';
import { lookOf, mainScene, mixLook } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; world: World }
const TRUTH = truthOf(BASE_CONFIG);
const raw = (env: Env): boolean => env.params.surowo === true;
const f1 = (x: number): string => fmtFixed(x, 1), f2 = (x: number): string => fmtFixed(x, 2), f3 = (x: number): string => fmtFixed(x, 3);
const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
/** Granica, która po zaokrągleniu do 0,01 dałaby „0,00”, dostaje trzy miejsca — żeby przedział sięgający zera tak wyglądał. */
const edge = (x: number): string => (Math.abs(x) < 0.005 ? f3(x) : f2(x));
const range2 = (i: { lower: number; upper: number }): string => `od ${edge(i.lower)} do ${edge(i.upper)}`;

/** Przedział z pokazanych liczb: oszacowanie ± mnożnik × błąd (ten sam zapis w tekście i we wzorze). */
export function shownCI(i: Interval): { est: number; crit: number; se: number; lo: number; hi: number } {
  const est = r2(i.est), crit = r2((i.upper - i.est) / i.se), se = r3(i.se);
  return { est, crit, se, lo: r2(est - crit * se), hi: r2(est + crit * se) };
}

const CAPTIONS = [
  'Na górze szereg dzienny (Arena i Hol), na dole skład sprzętu i wodospad zmiany.',
  'Kropka = średni czas klatki jednego dnia. Poziome kreski: średnia przed i po.',
  'Szare pasy to weekendy. Tablica na dole: udział mocnego sprzętu po wdrożeniu rośnie.',
  'Przełącznik „surowe średnie” cofa wyrównanie składu.',
  'Linia w kolorze akcentu: prosta z rytmem tygodnia z okresu przed, przedłużona na okres po.',
  'Przerywana w kolorze akcentu: Hol przeniesiony na poziom Areny; przerywana szara: prawda bez buildu (tylko w symulacji).',
  'Przerywana kreska w okresie przed: fałszywa data.',
  `Wodospad (wartości oczekiwane): naiwne ${f2(TRUTH.naiveA)} ms = build ${f2(TRUTH.build)} + skład ${f2(TRUTH.compA)} + trend ${f2(TRUTH.trendA)}.`,
];
const setup = (env: Env): State => ({ phase: 0, world: drawWorld(env) });
const view = (s: State, env: Env): SceneSpec => mainScene(s.world, lookOf(s.phase, raw(env)), TRUTH, CAPTIONS[s.phase]);
const animated = (lead: string, duration = 1.6): Step<State>['animate'] => ({
  duration, lead,
  frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env)
    : mainScene(next.world, mixLook(lookOf(prev.phase, raw(env)), lookOf(next.phase, raw(env)), ease(t)), TRUTH, CAPTIONS[next.phase])),
});
const go = (phase: number) => (s: State): State => ({ ...s, phase });
const A = (s: State): Analysis => analyze(s.world);

// ───────────── predykcje ─────────────
export const PREDICT_SPURIOUS = '13s1-p-pozorny', PREDICT_ITS = '13s1-p-szereg';
const DEFAULT_A = analyze(drawWorld(makeEnv(DEFAULT_SEED_S1, {})));
const TOTAL = SESSIONS_ARENA * WEEKS * 7 * 2;
const predictSpurious: PredictTask = {
  kind: 'predykcja', id: PREDICT_SPURIOUS, title: 'czy wynik może być pozorny',
  prompt: `Za chwilę porównamy ${fmtInt(TOTAL)} sesji Areny i dostaniemy wartość p astronomicznie małą. **Czy mimo to wynik może być w większości pozorny, czyli nie od buildu?**`,
  input: { type: 'choice', options: [{ id: 'tak', text: 'tak, może' }, { id: 'nie', text: 'nie, przy takiej próbie jest pewny' }] },
  hints: ['Pomyśl, co jeszcze zmieniło się w tych samych tygodniach.', 'Duża próba zmniejsza błąd losowy. Czy zmniejsza też skutek promocji kart?', `Tak: wartość p mówi tylko o przypadku. Trend i skład przesuwają średnią tak samo przy ${fmtInt(2 * PILOT.perGroup)} i przy ${fmtInt(TOTAL)} sesjach.`],
  explanation: 'Wartość p odpowiada na pytanie „czy to przypadek”, a nie „czy to build”. Trend i zmiana składu nie maleją z liczbą sesji.',
  revealAt: 'hol',
  reveal: (answer, state) => {
    const a = A(state as State), ok = answer === 'tak';
    return {
      truthText: `tak: z ${f2(a.naive)} ms build to ok. ${f2(a.did)} ms (wynik etapu ${stepNo('hol')}, w tym losowaniu)`,
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? 'Dobrze. Wielka próba usunęła przypadek, ale trend i promocja kart zostały w różnicy.' : 'Wielka próba usuwa przypadek, nie obciążenie: większość spadku zrobiły trend i promocja kart, a p było równie małe.',
    };
  },
  samples: { correct: 'tak', wrong: 'nie' },
};
const predictIts: PredictTask = {
  kind: 'predykcja', id: PREDICT_ITS, title: 'ile zostanie po odjęciu trendu',
  prompt: `Po wyrównaniu składu (etap ${stepNo('sklad')}) w zmianie siedzą jeszcze build i trend. **Ile zostanie po odjęciu trendu?** Wpisz skok w dniu wdrożenia (od −2 do 0 ms).`,
  input: { type: 'number', min: -2, max: 0, step: 0.05, unit: 'ms', format: (v) => `${fmtNum(v, 2)} ms` },
  hints: [
    'Trend działał już przed wdrożeniem. Ile dni dzieli środki okien przed i po?',
    `Trend ${fmtNum(BASE_CONFIG.trend, 2)} ms na dzień przez ${fmtCount(WEEKS * 7, 'dzień', 'dni', 'dni')} to ${fmtNum(TRUTH.trendA, 2)} ms.`,
    `Bez szumu: zmiana w składzie sprzed ${fmtNum(TRUTH.adjA, 2)} ms minus trend (${fmtNum(TRUTH.trendA, 2)} ms) daje ${fmtNum(TRUTH.build, 2)} ms. Dane dają liczbę bliską.`,
  ],
  explanation: 'Przedłużona linia z okresu przed zabiera trend; zostaje skok w dniu wdrożenia, czyli build (plus szum).',
  reveal: (answer, state) => {
    const a = A(state as State), g = Number(answer), j = itsJudge(g, a);
    const trend = `trend przez ${fmtCount(a.t0, 'dzień', 'dni', 'dni')} zabiera ok. ${fmtNum(Math.abs(TRUTH.trendA), 2)} ms`;
    const hit = j.anchor === 'dane' ? 'Dobrze: po składzie i trendzie zostaje sam build i szum.'
      : j.anchor === 'kotwica' ? `Dobrze: tyle daje rachunek bez szumu. W tym losowaniu szum przesunął skok do ${f2(a.its.est)} ms.`
        : `Dobrze: zmiana z etapu ${stepNo('sklad')} minus trend bez szumu. W tym losowaniu szum przesunął skok z danych do ${f2(a.its.est)} ms.`;
    return {
      truthText: `${f2(a.its.est)} ms (w tym losowaniu; bez szumu ${f2(TRUTH.build)} ms)`, verdict: j.verdict,
      comment: j.named ? `To zmiana z etapu ${stepNo('sklad')}, tak jakby skład był jedynym problemem. Trend zostawał w środku.`
        : j.verdict === 'trafione' ? hit
          : g < j.target ? `Kierunek dobry, ale odjęte za mało: ${trend}.` : `Kierunek dobry, ale odjęte za dużo: ${trend}, nie więcej.`,
    };
  },
  samples: { correct: Math.round(DEFAULT_A.its.est * 20) / 20, wrong: DEFAULT_A.adjChange },
};

// ───────────── wzory ─────────────
function naiveFormulas(a: Analysis): LiveFormula[] {
  return [
    { result: term('zmiana naiwna', a.naive, f2(a.naive), 'po'), expr: [term('średnia po', a.after, f2(a.after), 'po'), '−', term('średnia przed', a.before, f2(a.before), 'przed')] },
    { result: term('błąd różnicy', a.se, f3(a.se)), expr: ['√(', term('rozrzut sesji przed', a.sdBefore, f1(a.sdBefore)), '² /', term('sesje przed', a.nBefore, fmtInt(a.nBefore)), '+', term('rozrzut sesji po', a.sdAfter, f1(a.sdAfter)), '² /', term('sesje po', a.nAfter, fmtInt(a.nAfter)), ')'] },
    { result: term('odległość od zera w błędach', a.z, fmtInt(a.z)), expr: [term('zmiana naiwna bez znaku', Math.abs(a.naive), f2(Math.abs(a.naive))), '/', term('błąd różnicy', a.se, f3(a.se))] },
    { result: term('uczciwy błąd różnicy', a.honestSe, f3(a.honestSe)), expr: ['√(', term('błąd różnicy', a.se, f3(a.se)), '² +', term('błąd z szumu dni', a.daySe, f3(a.daySe)), '²)'],
      note: 'Błąd z szumu dni liczony z modelu, bez losowania: zależy od liczby dni, nie sesji.' },
    { result: term('uczciwa odległość od zera w błędach', a.honestZ, fmtInt(a.honestZ)), expr: [term('zmiana naiwna bez znaku', Math.abs(a.naive), f2(Math.abs(a.naive))), '/', term('uczciwy błąd różnicy', a.honestSe, f3(a.honestSe))] },
  ];
}
function stdFormulas(a: Analysis): LiveFormula[] {
  const ex: (string | FormulaTerm)[] = [];
  SHARES_BEFORE.forEach((w, k) => { const c = ['słabego', 'średniego', 'mocnego'][k]; if (k) ex.push('+'); ex.push(term(`udział ${c} sprzętu przed`, w, f2(w)), '×', term(`średnia ${c} sprzętu po`, a.classAfter[k], f2(a.classAfter[k]), 'po')); });
  return [
    { result: term('średnia po w składzie sprzed', a.std, f2(a.std), 'po'), expr: ex },
    { result: term('zmiana w składzie sprzed', a.adjChange, f2(a.adjChange)), expr: [term('średnia po w składzie sprzed', a.std, f2(a.std), 'po'), '−', term('średnia przed', a.before, f2(a.before), 'przed')] },
  ];
}
function ciFormulas(name: string, i: Interval): LiveFormula[] {
  const c = shownCI(i);
  const parts = (op: string): (string | FormulaTerm)[] => [term(name, c.est, f2(c.est)), op, term('mnożnik 95%', c.crit, f2(c.crit)), '×', term('błąd (Newey–West)', c.se, f3(c.se))];
  return [{ result: term('dolna granica', c.lo, f2(c.lo)), expr: parts('−') }, { result: term('górna granica', c.hi, f2(c.hi)), expr: parts('+') }];
}
function didFormulas(a: Analysis): LiveFormula[] {
  return [
    { result: term('różnica w różnicach', a.did, f2(a.did), 'wynik'), expr: [term('zmiana Areny w składzie sprzed', a.adjChange, f2(a.adjChange)), '−', term('zmiana Holu w składzie sprzed', a.holAdj, `(${f2(a.holAdj)})`, 'hol')] },
    { result: term('na surowych średnich (błędnie)', a.didRaw, f2(a.didRaw)), expr: [term('zmiana Areny surowo', a.naive, f2(a.naive)), '−', term('zmiana Holu surowo', a.holNaive, `(${f2(a.holNaive)})`, 'hol')],
      note: 'Skład działa w strefach różnie, więc surowe średnie nie dają różnicy w różnicach.' },
  ];
}

// ───────────── teksty ─────────────
const pPhrase = (p: number): string => (p < 1e-6 ? 'jest mniejsza niż 0,000001' : `wynosi ${fmtP(p)}`);
const checkWord = (i: { lower: number; upper: number }): string => (covers(i, 0) ? 'bez efektu' : 'przedział nie obejmuje zera, czyli sygnał ostrzegawczy (przy braku efektu zdarza się to mniej więcej raz na 20 prób)');
function widthPhrase(a: Analysis): string {
  const r = (a.its.upper - a.its.lower) / (a.didCI.upper - a.didCI.lower);
  if (r >= 1.15) return `${krotnie(r)} węższy`;
  return r > 0.87 ? 'mniej więcej tak samo szeroki' : 'szerszy';
}
function conclusion(a: Analysis): string {
  const c = a.didCI, d = a.did;
  const ci = d < 0 && c.upper < 0 ? `${f1(-c.upper)}–${f1(-c.lower)} ms` : `od ${fmtSigned(c.lower, 1)} do ${fmtSigned(c.upper, 1)} ms`;
  const fails = [!covers(a.fake, 0) ? 'fałszywa data' : '', !covers(a.load, 0) ? 'metryka placebo' : ''].filter(Boolean);
  const agree = methodsAgree(a);
  const parts = [fails.length ? `${fails.join(' i ')} ${fails.length > 1 ? 'pokazują' : 'pokazuje'} efekt tam, gdzie nie powinno go być` : '', agree ? '' : 'przerwany szereg i różnica w różnicach się rozjeżdżają'].filter(Boolean);
  const checks = parts.length === 0 ? 'fałszywa data i metryka placebo bez efektu, obie metody zgodne' : `uwaga: ${parts.join('; ')}`;
  const par = covers(a.parallel, 0);
  const level = parts.length === 0 && par ? 'sugeruje' : 'zgodne z';
  return `„Build 1.5 ${d < 0 ? 'skrócił' : 'wydłużył'} czas klatki w Arenie o ok. ${f1(Math.abs(d))} ms (przedział z błędami Neweya–Westa: ${ci}; w symulacji obejmuje prawdę rzadziej niż 95 razy na 100) — różnica w różnicach z Holem na składzie sprzętu sprzed wdrożenia; zakładamy, że bez buildu Arena i Hol zmieniałyby się równolegle (w okresie przed — ${par ? 'tak' : 'nie, i to osłabia wniosek'}); ${checks}; wynik dotyczy Areny i tych ${fmtCountCase(WEEKS * 2, 'tygodnia', 'tygodni')}.” Szczebel skali pewności: **„${level}”** — ${level === 'sugeruje' ? 'metoda zastępuje świat bez zmiany, a sprawdziany przeszły, ale nie było losowego przydziału, więc nie „wykazano”' : 'sprawdziany nie przeszły w całości, więc wynik tylko nie przeczy hipotezie'}.`;
}

const steps: Array<Step<State>> = [
  { id: 'naiwnie', title: 'Naiwnie: po minus przed', predict: predictSpurious,
    what: (s) => { const a = A(s); return `Bierzemy wszystkie sesje Areny: ${fmtInt(a.nBefore)} z ${fmtCountCase(WEEKS, 'pełnego tygodnia', 'pełnych tygodni')} przed buildem 1.5 i ${fmtInt(a.nAfter)} z ${fmtCountCase(WEEKS, 'tygodnia', 'tygodni')} po. Średni czas klatki: ${f2(a.after)} − ${f2(a.before)} = ${f2(a.naive)} ms. Test Welcha: ta różnica leży ${fmtCount(a.z, 'błąd standardowy', 'błędy standardowe', 'błędów standardowych')} od zera, więc [[wartość p]] ${pPhrase(a.p)}. Ten test traktuje wszystkie sesje jak niezależne, a sesje jednego dnia dzielą wspólny szum dnia (Stacji i strefy). Uczciwy błąd różnicy, z szumem dni, wynosi ${f3(a.honestSe)} ms, czyli ${krotnie(a.honestSe / a.se)} więcej; różnica leży ${fmtCount(a.honestZ, 'błąd', 'błędy', 'błędów')} od zera, więc wniosek „to nie przypadek” zostaje. Pierwszy klocek wodospadu to ta sama zmiana bez szumu: ${f2(TRUTH.naiveA)} ms.`; },
    why: 'Przy tak wielkiej próbie przypadek nie zrobiłby takiej różnicy: [[błąd losowy]] jest wykluczony, także po uczciwym policzeniu błędu. Liczba sesji zmniejsza tylko szum pojedynczych sesji; szum dnia zmniejsza dopiero liczba dni — dlatego przedziały w dalszych krokach liczymy z szeregu dziennego. Ale duża próba nie usuwa [[obciążenie|obciążenia]]. Jeśli w tych samych tygodniach zmieniło się coś jeszcze, test zmierzy to razem z buildem i będzie równie pewny. Od tego miejsca pytanie brzmi: co jeszcze się zmieniło?',
    formulas: (s) => naiveFormulas(A(s)), apply: go(1), animate: animated('Na wykres wchodzą dzienne średnie Areny.') },
  { id: 'zagrozenia', title: 'Lista zagrożeń',
    what: (s) => { const a = A(s); return `Przechodzimy listę [[zagrożenie porównania przed/po|zagrożeń porównania przed/po]]. **Trend:** w okresie przed czas klatki zmieniał się o ${f3(a.preSlope)} ms na dzień (prosta z poprawką na dzień tygodnia); środki okien dzieli ${fmtCount(a.t0, 'dzień', 'dni', 'dni')}, więc ${f3(a.preSlope)} × ${fmtInt(a.t0)} = ${f2(a.trendWindow)} ms. **Skład:** udział mocnego sprzętu wzrósł z ${fmtPct(SHARES_BEFORE[2])} do ${fmtPct(STRONG_AFTER)} (promocja kart, tablica na dole). **Rytm tygodnia:** okna to [[pełny tydzień|pełne tygodnie]], więc każdy dzień tygodnia wchodzi tyle samo razy. **[[zdarzenie współbieżne|Zdarzenie współbieżne]]:** dziennik zmian nie ma w tych tygodniach innych zmian w Arenie. **Pomiar:** sposób liczenia czasu klatki się nie zmienił.`; },
    why: `Metodę dobieramy do zagrożeń, a nie odwrotnie. Rytm usuwają pełne tygodnie, zdarzenia i zmiany pomiaru nie było. Zostają dwa zagrożenia: skład (etap ${stepNo('sklad')}) i trend (etapy ${stepNo('szereg')}–${stepNo('hol')}). Nachylenie z samego okresu przed jest niepewne, bo dzień różni się od dnia o więcej niż trend; wiemy jednak, że zasoby Stacji są stopniowo odchudzane, więc trend trzeba usunąć metodą, która go zmierzy.`,
    formulas: (s) => { const a = A(s); return [{ result: term('trend między oknami', a.trendWindow, f2(a.trendWindow)), expr: [term('nachylenie przed [ms na dzień]', a.preSlope, f3(a.preSlope)), '×', term('dni między środkami okien', a.t0, fmtInt(a.t0))] }]; },
    apply: go(2) },
  { id: 'sklad', title: 'Wyrównanie składu', controls: ['surowo'],
    what: (s) => { const a = A(s); return `Liczymy średnią „po” tak, jakby po wdrożeniu grali ci sami gracze co przed: średnią każdej klasy sprzętu z okresu po ważymy udziałem tej klasy sprzed (${SHARES_BEFORE.map((w) => fmtPct(w)).join(' / ')}). To przeliczenie na wspólny skład (direct standardization). Wychodzi ${f2(a.std)} ms zamiast surowych ${f2(a.after)} ms, więc zmiana w składzie sprzed: ${f2(a.std)} − ${f2(a.before)} = ${f2(a.adjChange)} ms. Usunięta część to [[efekt składu]]: szybszy sprzęt, a nie szybsza gra. Klocek „skład” w wodospadzie oddaje ${f2(Math.abs(TRUTH.compA))} ms, o które bez szumu skróciłaby czas sama promocja.`; },
    why: (s) => `Teraz porównujemy tych samych „typowych graczy” przed i po. Ale ${f2(A(s).adjChange)} ms to jeszcze nie build: trend z etapu ${stepNo('zagrozenia')} dalej siedzi w środku.`,
    formulas: (s) => stdFormulas(A(s)), apply: go(3), animate: animated('Pomarańczowe kropki Areny przesuwają się tam, gdzie byłyby przy składzie sprzed promocji.') },
  { id: 'szereg', title: 'Przerwany szereg: trend', predict: predictIts,
    what: (s) => { const a = A(s), c = shownCI(a.its); return `Bierzemy szereg dzienny Areny w składzie sprzed. Do ${fmtCountCase(a.t0, 'dnia', 'dni')} przed dopasowujemy prostą z rytmem tygodnia i przedłużamy ją na okres po (linia w kolorze akcentu): to świat bez buildu. [[przerwany szereg czasowy|Przerwany szereg czasowy]] mierzy skok w dniu 0: ${f2(c.est)} ms, przedział z [[błędy neweya–westa|błędami Neweya–Westa]] od ${f2(c.lo)} do ${f2(c.hi)} ms. W wodospadzie dochodzi klocek „trend”: ${fmtSigned(-TRUTH.trendA, 2)} ms.`; },
    why: (s) => { const a = A(s), c = shownCI(a.its); return `Przedłużona linia zastępuje świat bez zmiany i zabiera trend: z ${f2(a.adjChange)} ms zostaje ${f2(c.est)} ms. Ale przedział jest szeroki (±${f2(c.hi - c.est)} ms), a do tego bywa za wąski: sąsiednie dni są do siebie podobne, a punktów przed jest tylko ${fmtInt(a.t0)}. W wielu światach obejmuje prawdę rzadziej niż w 95% (sprawdź akcją „${COVER_WORLDS} światów” w piaskownicy). Potrzebny drugi sposób, z innym zastępstwem świata bez zmiany.`; },
    formulas: (s) => ciFormulas('skok w dniu 0', A(s).its), apply: go(4), animate: animated('Do okresu przed dopasowujemy prostą z rytmem tygodnia i przedłużamy ją za dzień wdrożenia.') },
  { id: 'hol', title: 'Hol jako grupa porównawcza', controls: ['surowo'],
    what: (s) => { const a = A(s), c = a.didCI, p = a.parallel; return `Hol nie dostał nowego renderera, ale miał ten sam trend i tę samą promocję kart. Hol surowo: ${f2(a.holAfter)} − ${f2(a.holBefore)} = ${f2(a.holNaive)} ms; w składzie sprzed: ${f2(a.holStd)} − ${f2(a.holBefore)} = ${f2(a.holAdj)} ms, czyli sam trend z szumem. [[różnica w różnicach|Różnica w różnicach]]: ${f2(a.adjChange)} − (${f2(a.holAdj)}) = ${f2(a.did)} ms, przedział ${range2(c)} ms (z szeregu różnic dziennych Arena − Hol, Newey–West). Przed wdrożeniem luka Arena − Hol zmieniała się o ${f3(p.est)} ms na dzień (przedział od ${f3(p.lower)} do ${f3(p.upper)}): ${covers(p, 0) ? 'w okresie przed nic nie przeczy [[założenie równoległych trendów|założeniu równoległych trendów]]' : 'luka się przesuwała, więc [[założenie równoległych trendów]] jest wątpliwe'}.`; },
    why: (s) => { const a = A(s); return `Wspólny trend i wspólny szum dnia (wahania całej Stacji) znikają w różnicy Arena − Hol, dlatego przedział jest ${widthPhrase(a)} niż w etapie ${stepNo('szereg')}. Wyrównanie składu jest potrzebne i tutaj: ta sama promocja przesuwa Arenę i Hol o różne kwoty (bez szumu ${f2(TRUTH.compA)} i ${f2(TRUTH.compH)} ms), więc na surowych średnich różnica w różnicach dałaby ${f2(a.didRaw)} ms.

Ten przedział też bywa za wąski (błąd Neweya–Westa z ${fmtInt(a.t0)} + ${fmtInt(a.t0)} dni), więc w „${COVER_WORLDS} światach” obejmuje prawdę rzadziej niż w 95%. Przewaga różnicy w różnicach to węższy przedział i usunięty wspólny szum, a nie pełne pokrycie.`; },
    formulas: (s) => didFormulas(A(s)), apply: go(5), animate: animated('Pojawia się Hol, a jego szereg przenosimy na poziom Areny.') },
  { id: 'sprawdziany', title: 'Sprawdziany',
    what: (s) => { const a = A(s); return `Trzy próby obalenia wyniku ([[sprawdzian wiarygodności|sprawdziany wiarygodności]]). **Fałszywa data** ([[test fałszywej daty]]): udajemy wdrożenie w dniu ${fmtInt(a.fakeDay)} na samym okresie przed; różnica w różnicach ${f2(a.fake.est)} ms, przedział ${range2(a.fake)} ms: ${checkWord(a.fake)}. **[[metryka placebo|Metryka placebo]]:** czas ładowania Areny, którego renderer nie dotyczy; skok ${f2(a.load.est)} s, przedział ${range2(a.load)} s: ${checkWord(a.load)}. **Dwie metody:** przerwany szereg ${f2(a.its.est)} ms, różnica w różnicach ${f2(a.did)} ms; ${methodsAgree(a) ? 'wynik każdej metody leży w przedziale drugiej, więc metody są zgodne' : 'wynik jednej metody leży poza przedziałem drugiej: metody się rozjeżdżają i trzeba to wyjaśnić przed wnioskiem'}.`; },
    why: 'Lepiej, żeby wynik próbował obalić autor, zanim zrobi to ktoś inny. Sprawdzian, który przeszedł, nie dowodzi efektu. Sprawdzian, który oblał, pokazuje, gdzie analiza przecieka.',
    formulas: (s) => { const a = A(s), h = a.t0 / 2; return [{ result: term('fałszywa data', a.fake.est, f2(a.fake.est)), expr: [term(`(luka Arena − Hol, dni ${fmtInt(-h)}…−1)`, a.fake.gapAfter, f2(a.fake.gapAfter)), '−', term(`(luka Arena − Hol, dni ${fmtInt(-a.t0)}…${fmtInt(-h - 1)})`, a.fake.gapBefore, f2(a.fake.gapBefore))] }]; },
    apply: go(6) },
  { id: 'wniosek', title: 'Wniosek',
    what: (s) => { const a = A(s), n = Math.abs(a.naive), d = Math.abs(a.did); return `Pełny wniosek ma pięć części: efekt, przedział, metodę, założenie i ograniczenia. ${conclusion(a)} Z naiwnych ${f2(n)} ms build to ${f2(d)} ms; reszta, ${f2(n)} − ${f2(d)} = ${f2(r2(n - d))} ms, to trend i promocja kart.`; },
    why: (s) => `To odpowiedź na pytanie studium. Pilot (${fmtNum(PILOT.effect, 1)} ms) i naiwne porównanie (${f2(A(s).naive)} ms) dały prawdziwe różnice, ale nie efekt buildu: mierzyły build razem z trendem i promocją. Słowo ze skali pewności mówi czytelnikowi, ile ta analiza jest warta.`,
    formulas: (s) => { const a = A(s), n = Math.abs(a.naive), d = Math.abs(a.did); return [{ result: term('trend i promocja kart', r2(n - d), f2(r2(n - d))), expr: [term('spadek naiwny', n, f2(n)), '−', term('spadek od buildu (różnica w różnicach)', d, f2(d), 'wynik')] }]; },
    apply: go(7) },
];

const lesson: Lesson<State> = {
  id: '13.S1', title: 'Build 1.5 poprawił wydajność w Arenie?', part: 13, level: 'rdzeń', requires: ['7.1', '11.4'], defaultSeed: DEFAULT_SEED_S1,
  question: `**Pilot mówił ${fmtNum(PILOT.effect, 1)} ms. Ile z tego naprawdę zrobił build 1.5?**\n\nW pilocie (lekcja 7.1) ${PILOT.perGroup} sesji przed i ${PILOT.perGroup} po wdrożeniu buildu 1.5 dało spadek średniego czasu klatki w Arenie o ${fmtNum(-PILOT.effect, 1)} ms przy p ok. ${fmtNum(PILOT.p, 2)}. Teraz mamy pełne dane: po ${fmtCount(WEEKS, 'pełny tydzień', 'pełne tygodnie', 'pełnych tygodni')} przed i po, ${fmtInt(SESSIONS_ARENA)} sesji dziennie w Arenie i ${fmtInt(SESSIONS_HOL)} w Holu (nowy renderer dotyczy tylko Areny). W tym samym czasie trwała promocja kart graficznych (więcej mocnego sprzętu), a zasoby Stacji są od tygodni stopniowo odchudzane. Ile poprawy zrobił sam build?`,
  params: [{ id: 'surowo', label: 'Surowe średnie (bez wyrównania składu)', kind: 'toggle', default: false }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

/**
 * Lekcja 13.S4 — studium: „Nowy samouczek zwiększył powroty?”. Etapy: panel „wrócił do dziś” (cenzurowanie) → retencja D7
 * na dojrzałych kohortach → co jeszcze się zmieniło (VR, ferie) → różnica w różnicach → równoległość i sprawdziany → odpowiedź.
 * Stan to tylko etap; dane (24 000 nowych graczy) i fakty bierzemy z pamięci podręcznej modelu (lessonFacts).
 */
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, plural } from '../../engine/format';
import type { ActorSpec, Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { D7_BASE, DEFAULT_SEED_S4, EXPORT_DAY, FAKE_WEEK, LAST_DAY, TUTORIAL, Z95, containsZero, lessonFacts, stepNo, type DiD, type Facts } from './model';
import { checksActors, curveActors, pct1, scene, sgn1, stageBar, threatActors, tileActors, weeklyActors } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; seed: number }
const setup = (env: Env): State => ({ phase: 0, seed: env.seed });
export const PP = 'punktu procentowego';
const f1 = (v: number): string => fmtFixed(v, 1);
/** Liczba w działaniu: ujemna w nawiasie. */
const op = (v: number): string => (v < 0 ? `(${f1(v)})` : f1(v));
const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
const pt = (label: string, v: number, tag?: string): FormulaTerm => term(label, v, f1(v), tag);
const span = (ws: number[]): string => (ws.length === 1 ? fmtInt(ws[0]) : `${fmtInt(ws[0])}–${fmtInt(ws[ws.length - 1])}`);
const F = (env: Env): Facts => lessonFacts(env);
const D = (f: Facts): DiD => f.did as DiD;

// ───────────── obraz etapu ─────────────
const CAPTIONS = [
  'Nowi gracze PC i VR z ośmiu tygodni pierwszych sesji; samouczek wszedł w dniu 0 tylko na PC.',
  'U góry: „wrócili do dziś” w każdej tygodniowej kohorcie PC. Na dole: krzywe powrotów i wiek kohort w dniu eksportu.',
  'D7 tylko dla kohort z pełnym tygodniem obserwacji; puste kółko: kohorta za młoda. Kreska w kolorze akcentu: dzień 7.',
  'Linia i klocki VR: platforma, która samouczka nie dostała. Kolumna „zmiana”: punkty procentowe.',
  'Przerywana linia: VR przesunięty o różnicę sprzed wdrożenia, czyli PC bez samouczka.',
  'U góry odcinki w kolorze akcentu: różnica PC − VR w tygodniach przed. Na dole: wynik i sprawdziany z przedziałami 95%.',
  'Odpowiedź: różnica w różnicach z przedziałem 95%, obok sprawdziany.',
];
export function stageView(f: Facts, phase: number, cf: number | null = phase >= 4 ? 1 : null): SceneSpec {
  const cells = f.cells!;
  const rows = phase === 1 ? [{ name: 'PC' as const, b: f.today.pc.b.pct, a: f.today.pc.a.pct }]
    : phase >= 2 ? [{ name: 'PC' as const, b: cells.pc.b.pct, a: cells.pc.a.pct }, ...(phase >= 3 ? [{ name: 'VR' as const, b: cells.vr.b.pct, a: cells.vr.a.pct }] : [])] : [];
  const lower: ActorSpec[] = phase === 1 || phase === 2 ? curveActors(f, phase === 2 ? 7 : null) : phase === 3 || phase === 4 ? threatActors() : phase >= 5 ? checksActors(f) : [];
  return scene([
    ...stageBar(phase),
    ...weeklyActors(f, { metric: phase === 0 ? 'none' : phase === 1 ? 'today' : 'd7', vr: phase >= 3, cf, gaps: phase >= 5 }),
    ...lower,
    ...(rows.length ? tileActors({ rows, did: phase >= 4 ? f.did : null }) : []),
  ], CAPTIONS[phase]);
}
const view = (s: State, env: Env): SceneSpec => stageView(F(env), s.phase);

// ───────────── predykcje ─────────────
export const PREDICT_CENSOR = '13s4-p-cenzura', PREDICT_DID = '13s4-p-efekt';
const week = (f: Facts, w: number): number => f.weeks.pc[w + 4].today as number;
const predictCensor: PredictTask = {
  kind: 'predykcja', id: PREDICT_CENSOR, title: 'co robi krótsza obserwacja',
  prompt: `Gracze, którzy zaczęli po wdrożeniu, mają w dniu eksportu od 1 do ${fmtInt(EXPORT_DAY)} dni obserwacji, gracze sprzed wdrożenia — ponad ${fmtInt(EXPORT_DAY)}. **Co to robi z porównaniem „wrócił do dziś”?**`,
  input: { type: 'choice', options: [{ id: 'zaniza', text: 'zaniża wynik „po”' }, { id: 'zawyza', text: 'zawyża wynik „po”' }, { id: 'nic', text: 'nic — to ten sam wskaźnik' }] },
  hints: ['Pomyśl o graczu, który zaczął wczoraj.', 'Gracz, który wróci za tydzień, dziś liczy się jako „nie wrócił”.', 'Krótsza obserwacja może tylko odjąć powroty, nigdy ich dodać, więc gracze, którzy zaczęli niedawno, wypadają gorzej.'],
  explanation: 'Zaniża „po”: gracz z kohorty sprzed miesiąca miał miesiąc na powrót, gracz z wczoraj — jeden dzień. Ci, którzy wrócą jutro, dziś liczą się jako niewracający.',
  reveal: (answer, _state, env) => {
    const f = F(env), young = `Gracze z tygodnia 3 mają ${pct1(week(f, 3))} „do dziś”, gracze z tygodnia −4 — ${pct1(week(f, -4))}.`;
    if (answer === 'zaniza') return { truthText: 'zaniża wynik „po”', verdict: 'trafione', comment: `Dobrze. ${young} Gracze z tygodnia 3 mieli od 1 do 7 dni; ci, którzy wrócą jutro, dziś liczą się jako niewracający.` };
    if (answer === 'nic') return { truthText: 'zaniża wynik „po”', verdict: 'daleko', comment: `Kusi, bo to jedna kolumna w panelu. Ale ${young[0].toLowerCase()}${young.slice(1)} Różni ich to, ile dni minęło od pierwszej sesji, a nie samouczek.` };
    return { truthText: 'zaniża wynik „po”', verdict: 'daleko', comment: `Odwrotnie: krótsza obserwacja może tylko odjąć powroty, nigdy ich dodać. ${young}` };
  },
  samples: { correct: 'zaniza', wrong: 'nic' },
};
/** Ocena przewidywanego efektu: nazwana pomyłka (cała zmiana PC) zawsze „daleko”. */
export function didVerdict(g: number, did: number, naive: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - did);
  if (Math.abs(g - naive) < d) return 'daleko';
  if (d <= 0.75) return 'trafione';
  return d <= 2 ? 'blisko' : 'daleko';
}
const DEF = lessonFacts(makeEnv(DEFAULT_SEED_S4, {}));
const predictDid: PredictTask = {
  kind: 'predykcja', id: PREDICT_DID, title: 'ile zostanie samouczkowi',
  prompt: 'PC zyskał w D7 tyle, ile w kolumnie „zmiana”, a VR — bez samouczka — też się zmienił. **Ile punktów procentowych zostanie samouczkowi?**',
  input: { type: 'number', min: 0, max: 8, step: 0.5, unit: 'punktu procentowego', format: (v) => `${fmtNum(v, 1)} ${plural(v, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych', 'punktu procentowego')}` },
  hints: ['VR pokazuje, co działo się z graczami w tym czasie bez samouczka.', 'Od zmiany na PC trzeba odjąć to, co i tak by się stało.', 'efekt = (zmiana D7 na PC) − (zmiana D7 na VR)'],
  explanation: 'Samouczkowi zostaje zmiana na PC minus zmiana na VR: VR pokazuje, ile PC zyskałby „i tak” dzięki feriom.',
  reveal: (answer, _state, env) => {
    const f = F(env), d = D(f), g = Number(answer), verdict = didVerdict(g, d.did, d.chT);
    const truthText = `${f1(d.did)} ${PP} (w tym losowaniu; w modelu ${fmtInt(TUTORIAL)})`;
    if (verdict === 'trafione') return { truthText, verdict, comment: `Dobrze. Z ${sgn1(d.chT)} na PC zostaje ${f1(d.did)} po odjęciu zmiany VR (${sgn1(d.chC)}).` };
    if (Math.abs(g - d.chT) < Math.abs(g - d.did)) return { truthText, verdict, comment: `To blisko całej zmiany na PC (${sgn1(d.chT)}). Ona zawiera ferie: VR bez samouczka zmienił się o ${sgn1(d.chC)}.` };
    return { truthText, verdict, comment: `Policz: ${sgn1(d.chT)} na PC minus ${sgn1(d.chC)} na VR.` };
  },
  samples: { correct: Math.round(2 * D(DEF).did) / 2, wrong: Math.round(2 * D(DEF).chT) / 2 },
};

// ───────────── teksty pomocnicze ─────────────
const moved = (a: number, b: number): string => (b < a ? `spadło z ${pct1(a)} do ${pct1(b)}` : b > a ? `wzrosło z ${pct1(a)} do ${pct1(b)}` : `zostało na ${pct1(a)}`);
interface Check { name: string; ok: boolean }
function checksOf(f: Facts): Check[] {
  const out: Check[] = [];
  if (f.trends) out.push({ name: 'nachylenie różnicy przed', ok: f.trends.lo <= 0 && f.trends.hi >= 0 });
  if (f.fake) out.push({ name: 'fałszywa data', ok: containsZero(f.fake) });
  if (f.vet) out.push({ name: 'weterani', ok: containsZero(f.vet) });
  return out;
}
const failed = (f: Facts): string[] => checksOf(f).filter((c) => !c.ok).map((c) => c.name);
const pm = (d: DiD): string => `${sgn1(d.did)} ± ${f1(d.half)}`;
const COMPOSITION_TOL = 2;

// ───────────── kroki ─────────────
const go = (phase: number) => (s: State): State => ({ ...s, phase });
const steps: Array<Step<State>> = [
  { id: 'panel', title: 'Panel: „wrócił do dziś”', predict: predictCensor,
    what: (_s, env) => {
      const f = F(env), t = f.today.pc, a = f.ages.after!;
      return `Panel liczy odsetek nowych graczy, którzy „wrócili do dziś”, czyli do dnia eksportu (${fmtInt(f.c.exportDay)}). PC: ${pct1(t.b.pct)} przed wdrożeniem i ${pct1(t.a.pct)} po, zmiana ${sgn1(t.a.pct - t.b.pct)} ${PP}. [[kohorta|Kohorty]] (cohorts) „przed” miały od ${fmtInt(f.ages.before[0])} do ${fmtInt(f.ages.before[1])} dni na powrót, kohorty „po” — od ${fmtInt(a[0])} do ${fmtInt(a[1])}. Najmłodsza kohorta (tydzień 3) ma tylko ${pct1(week(f, 3))}: jej gracze mieli od ${fmtInt(f.c.exportDay - LAST_DAY)} do ${fmtInt(f.c.exportDay - LAST_DAY + 6)} dni. [[czas do powrotu|Czasu do powrotu]] (time to return) gracza, który jeszcze nie wrócił, nie znamy — wiemy tylko, że jest dłuższy niż wiek jego kohorty.`;
    },
    why: 'Gracz z kohorty sprzed miesiąca miał miesiąc na powrót, gracz z wczoraj — jeden dzień. To [[cenzurowanie]] (censoring): o graczu, który nie wrócił „do dziś”, wiemy tylko „jeszcze nie”. Odsetek „wrócił do dziś” zaniża młode kohorty, więc „przed” i „po” mierzą różne rzeczy.',
    formulas: (_s, env) => {
      const a = F(env).today.pc.a;
      return [{ result: term('wrócili do dziś, PC po', a.q, pct1(a.pct), 'po'), expr: [term('gracze, którzy wrócili do dnia eksportu', a.x, fmtInt(a.x), 'po'), '/', term('wszyscy nowi gracze PC po', a.n, fmtInt(a.n))] }];
    },
    apply: go(1) },
  { id: 'horyzont', title: 'Retencja D7 na dojrzałych kohortach',
    what: (_s, env) => {
      const f = F(env), c = f.cells!.pc, mw = f.matureWeeks, km = f.km.pc;
      return `Liczymy [[retencja|retencję]] (retention) D7: odsetek graczy, którzy wrócili w ciągu 7 dni od pierwszej sesji. Bierzemy tylko kohorty z co najmniej 7 dniami obserwacji — [[dojrzałość kohorty]] (cohort maturity): z okresu „po” pełne tygodnie ${span(mw.after)} (${fmtInt(c.a.n)} graczy PC), z okresu „przed” ${fmtCount(mw.before.length, 'tydzień', 'tygodnie', 'tygodni')} (${fmtInt(c.b.n)} graczy). PC: ${pct1(c.b.pct)} → ${pct1(c.a.pct)}, zmiana ${sgn1(f.naive!.ch)} ${PP}. Druga droga, bez wyrzucania młodych kohort: [[krzywa Kaplana–Meiera]] na wszystkich graczach, odczyt w dniu 7: ${pct1(km.b!)} → ${pct1(km.a!)}.`;
    },
    why: 'Teraz każdy gracz miał tyle samo czasu na powrót, więc „przed” i „po” mierzą to samo. Krzywa Kaplana–Meiera daje bliski wynik, bo graczy, którzy jeszcze nie wrócili, traktuje jak urwanych, a nie jak niewracających.',
    formulas: (_s, env) => {
      const c = F(env).cells!.pc;
      return ([['po', c.a], ['przed', c.b]] as const).map(([w, x]) => ({ result: term(`D7 PC ${w}`, x.q, pct1(x.pct), w), expr: [term(`wrócili w ciągu 7 dni, PC ${w}`, x.x, fmtInt(x.x), w), '/', term(`gracze dojrzałych kohort PC ${w}`, x.n, fmtInt(x.n))] }));
    },
    apply: go(2) },
  { id: 'vr', title: 'Ale czy to samouczek?',
    what: (_s, env) => {
      const f = F(env), d = D(f);
      return `VR nie dostał samouczka (osobny klient). Jego D7 na tych samych dojrzałych kohortach: ${pct1(d.cb.pct)} → ${pct1(d.ca.pct)}, zmiana ${sgn1(d.chC)} ${PP}. W tych samych dniach zaczęły się ferie: gracze mieli więcej czasu na granie. To [[zdarzenie współbieżne]] (concurrent event) i dotyka obu platform. Drugie zagrożenie z listy: zmiana składu graczy, na przykład kampania reklamowa — sprawdzimy ją w kroku ${stepNo('sprawdziany')}.`;
    },
    why: (_s, env) => `Zmiana w okresie „po” zawiera wszystko, co działo się w tym czasie: samouczek, ferie i każdą inną zmianę. Samo „przed/po” na PC (${sgn1(D(F(env)).chT)} ${PP}) nie oddzieli samouczka od ferii.`,
    formulas: (_s, env) => {
      const d = D(F(env));
      return [{ result: pt('zmiana D7 na VR (punkty procentowe)', d.chC, 'vr'), expr: [pt('D7 VR po (%)', d.ca.pct, 'vr'), '−', pt('D7 VR przed (%)', d.cb.pct, 'vr')] }];
    },
    apply: go(3) },
  { id: 'roznica', title: 'Różnica w różnicach', predict: predictDid,
    what: (_s, env) => {
      const f = F(env), d = D(f), q = (x: number): string => fmtFixed(x, 3);
      const sq = [d.tb, d.ta, d.cb, d.ca].map((c) => `${q(c.q)} × ${q(1 - c.q)} / ${fmtInt(c.n)}`).join(' + ');
      return `Przesuwamy linię VR w górę o różnicę sprzed wdrożenia (PC − VR: ${f1(f.gap!)} ${PP}). Wychodzi „PC bez samouczka”: ${pct1(f.counterfactual!)} po wdrożeniu. Tak liczy [[różnica w różnicach]] (difference-in-differences): efekt = (${f1(d.ta.pct)} − ${f1(d.tb.pct)}) − (${f1(d.ca.pct)} − ${f1(d.cb.pct)}) = ${f1(d.chT)} − ${op(d.chC)} = ${f1(d.did)} ${PP}.\n\nBłąd = √(suma po czterech komórkach: odsetek × (1 − odsetek) / liczba graczy) = √(${sq}) = ${fmtFixed(d.se, 4)}, czyli ${fmtFixed(d.sePts, 2)} ${PP}. Połowa przedziału 95%: ${fmtNum(Z95)} × ${fmtFixed(d.sePts, 2)} = ${f1(d.half)}. Przedział: od ${f1(d.did)} − ${f1(d.half)} = ${f1(d.lo)} do ${f1(d.did)} + ${f1(d.half)} = ${f1(d.hi)}.`;
    },
    why: (_s, env) => `VR pokazuje, co działo się z PC „i tak”. Odejmując zmianę VR, usuwamy ferie — pod warunkiem, że bez samouczka obie platformy zmieniłyby się o tyle samo. Ten warunek sprawdzimy w kroku ${stepNo('sprawdziany')}. Przedział jest szerszy niż przy samym PC (± ${f1(F(env).naive!.half)}), bo dochodzi niepewność dwóch komórek VR.`,
    formulas: (_s, env) => {
      const d = D(F(env));
      const did: LiveFormula = { result: pt('różnica w różnicach (punkty procentowe)', d.did, 'wynik'),
        expr: ['(', pt('D7 PC po', d.ta.pct, 'po'), '−', pt('D7 PC przed', d.tb.pct, 'przed'), ')', '−', '(', pt('D7 VR po', d.ca.pct, 'vr'), '−', pt('D7 VR przed', d.cb.pct, 'vr'), ')'] };
      const half: LiveFormula = { result: pt('połowa przedziału 95%', d.half, 'wynik'), expr: [term('mnożnik 95%', Z95, fmtNum(Z95)), '×', term('błąd (punkty procentowe)', d.sePts, fmtFixed(d.sePts, 2))] };
      return [did, half];
    },
    apply: go(4),
    animate: { duration: 2, lead: 'Przesuwamy linię VR w górę o różnicę, jaka dzieliła PC i VR przed wdrożeniem.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : stageView(F(env), next.phase, t)) } },
  { id: 'sprawdziany', title: 'Równoległe trendy i sprawdziany',
    what: (_s, env) => {
      const f = F(env), tr = f.trends!, fail = failed(f), shareMoved = Math.abs(f.adShare.ch) > COMPOSITION_TOL;
      const verdict = fail.length === 0 ? 'wszystkie trzy przedziały zawierają zero' : `${fmtList(fail)} — przedział nie zawiera zera`;
      return `[[założenie równoległych trendów|Równoległe trendy]] (parallel trends): w ${fmtCountCase(tr.gaps.length, 'tygodniu', 'tygodniach')} przed różnica PC − VR wynosiła kolejno ${tr.gaps.map(f1).join('; ')} ${PP}; nachylenie ${sgn1(tr.slope)} ${PP} na tydzień (95%: od ${f1(tr.lo)} do ${f1(tr.hi)}). [[test fałszywej daty|Test fałszywej daty]] (placebo-in-time test): udajemy, że zmiana weszła w tygodniu ${fmtInt(FAKE_WEEK)}, i liczymy różnicę w różnicach tylko na danych sprzed: ${pm(f.fake!)}. [[grupa placebo|Grupa placebo]] (placebo group): powracający weterani nie widzą samouczka, więc ich różnica w różnicach PC kontra VR powinna być bliska zera: ${pm(f.vet!)}. Skład: udział graczy z reklam na PC ${pct1(f.adShare.b)} → ${pct1(f.adShare.a)} (${shareMoved ? 'wyraźna zmiana' : 'prawie bez zmian'}). To [[sprawdzian wiarygodności|sprawdziany wiarygodności]] (validity checks); w tym losowaniu: ${verdict}.`;
    },
    why: (_s, env) => {
      const fail = failed(F(env));
      const head = fail.length === 0 ? 'Wynik przetrwał próby obalenia.' : `Sprawdzian „${fail[0]}” nie przeszedł: zanim podamy wynik, trzeba wyjaśnić dlaczego.`;
      return `${head} Jednego założenia nie da się sprawdzić danymi: że ferie podniosły retencję obu platform tak samo. Ono zostaje w raporcie jako założenie.`;
    },
    formulas: (_s, env) => {
      const k = F(env).fake!;
      return [{ result: pt('fałszywa data: różnica w różnicach', k.did, 'sprawdzian'),
        expr: ['(', pt('D7 PC, tygodnie −2 i −1', k.ta.pct), '−', pt('D7 PC, tygodnie −4 i −3', k.tb.pct), ')', '−', '(', pt('D7 VR, tygodnie −2 i −1', k.ca.pct, 'vr'), '−', pt('D7 VR, tygodnie −4 i −3', k.cb.pct, 'vr'), ')'] }];
    },
    apply: go(5) },
  { id: 'odpowiedz', title: 'Odpowiedź',
    what: (_s, env) => {
      const f = F(env), d = D(f), base = d.tb.pct, noHoliday = Math.round(10 * (base + d.did)) / 10, fail = failed(f), t = f.today.pc;
      const head = d.lo > 0 ? `Nowy samouczek zwiększył odsetek nowych graczy PC, którzy wracają w ciągu 7 dni, o ok. ${f1(d.did)} ${PP}` : `Nowy samouczek mógł zmienić odsetek nowych graczy PC, którzy wracają w ciągu 7 dni; oszacowanie ${sgn1(d.did)} ${PP}`;
      const checks = fail.length === 0 ? 'Fałszywa data i weterani bez efektu.' : `Sprawdzian „${fail[0]}” nie przeszedł — wniosek wstrzymany do wyjaśnienia.`;
      return `„${head} (95%: od ${f1(d.lo)} do ${f1(d.hi)}; z ${pct1(base)} do ok. ${pct1(noHoliday)} w świecie bez ferii). Metoda: różnica w różnicach z VR na kohortach z pełnym tygodniem obserwacji. Założenie: ferie podniosły retencję obu platform tak samo. ${checks}” Szczebel pewności: „sugeruje”, bo graczy nie przydzielono losowo. Panel „wrócił do dziś” mylił: pokazywał ${sgn1(t.a.pct - t.b.pct)} zamiast ${sgn1(d.chT)} ${PP}, bo kohorty „po” były młodsze, i nie mógł oddzielić ferii. Naprawdę (w modelu) samouczek dodaje ${fmtCount(TUTORIAL, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')}, a D7 na PC przed wynosi ${fmtInt(D7_BASE.pc)}%.`;
    },
    why: 'Decydent dostaje liczbę, przedział, metodę, założenie i wyniki sprawdzianów w jednym zdaniu (lekcja 13.3). Słowo „sugeruje”, a nie „wykazano”: platform nie przydzielono losowo, a założenia o feriach nie da się sprawdzić.',
    formulas: (_s, env) => {
      const d = D(F(env)), v = Math.round(10 * (d.tb.pct + d.did)) / 10;
      return [{ result: pt('D7 PC po w świecie bez ferii (%)', v, 'wynik'), expr: [pt('D7 PC przed (%)', d.tb.pct, 'przed'), '+', pt('różnica w różnicach', d.did, 'wynik')] }];
    },
    apply: go(6) },
];

const lesson: Lesson<State> = {
  id: '13.S4', title: 'Nowy samouczek zwiększył powroty?', part: 13, level: 'rdzeń', requires: ['12.10', '11.8'], defaultSeed: DEFAULT_SEED_S4,
  question: (_s, env) => {
    const f = F(env), t = f.today;
    return `**Panel mówi: po nowym samouczku wraca tyle samo graczy. Czy na pewno?**\n\nNowy samouczek wszedł w poniedziałek (dzień 0) na PC; wersja na gogle VR go nie dostała (osobny klient). Eksport z dnia ${fmtInt(f.c.exportDay)}: odsetek nowych graczy, którzy „wrócili do dziś”, na PC ${pct1(t.pc.b.pct)} przed wdrożeniem i ${pct1(t.pc.a.pct)} po — zespół pisze: „samouczek nic nie dał”. W tym samym czasie trwały ferie (więcej czasu na granie), a na VR „wrócił do dziś” ${moved(t.vr.b.pct, t.vr.a.pct)}. Czy samouczek zwiększył powroty, a jeśli tak — o ile?`;
  },
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

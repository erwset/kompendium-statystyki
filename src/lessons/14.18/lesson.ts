/**
 * Lekcja 14.18 „Eksperyment A/B od początku do końca": osiem decyzji testu nowego samouczka na jednej taśmie etapów.
 * Kroki 4–8 liczą na stałych ze specyfikacji (model.ts); od ziarna zależą identyfikatory graczy na siatce (przydział przez skrót).
 */
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned, plural } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ALPHA, BASE, CRASH, CRASH_CMP, CRASH_STATUS, CRASH_TOL_PP, DAILY, DECISION_PL, DEFAULT_SEED_14_18, GRID, MATURE_DAYS, MDE_PP, MDE_VALUES, PLAN0, PLAN_DEFAULT,
  PLAYERS, POWER, PRIMARY, RESULT, SALT, SALT_TEXT, SESSION_TOL_MIN, SRM_ALPHA, SRM_BAD, SRM_OK, STATUS_PL, STEP_ORDER, countB, decide, firstIdOf, nPerGroup,
  ZZ_ROUGH, Z_LEVEL5, Z_POWER5, peekingFalseAlarm, planOf, pq, srmOf, stepNo,
} from './model';
import { WORK, barsActors, calendarActors, chartActors, pText, gridActor, intervalActors, lessonScene, ppCrash, ppF, ppMain, ppN, ppS, Q5, sideLines, type IntervalRow } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { stage: number; firstId: number; mde: number; srm: boolean; day: number }

const setup = (env: Env): State => ({ stage: 0, firstId: firstIdOf(env), mde: MDE_PP, srm: false, day: 0 });
const pct1 = (x: number): string => fmtPct(x, 1);
const nB = (s: State): number => countB(s.firstId), nA = (s: State): number => PLAYERS - nB(s);
const TOTAL_DAYS = PLAN_DEFAULT.analysisDay;

// ───────────── obrazy etapów ─────────────
const primaryRow = (): IntervalRow => ({
  key: 'glowna', label: 'powrót w 7 dni', diff: PRIMARY.difference * 100, lower: PRIMARY.lower * 100, upper: PRIMARY.upper * 100,
  text: `${ppMain(PRIMARY.difference * 100)} (${fmtFixed(PRIMARY.lower * 100, 1)} do ${fmtFixed(PRIMARY.upper * 100, 1)})`, status: `${pText(PRIMARY.pValue)}`,
});
const crashRow = (): IntervalRow => ({
  key: 'awarie', label: 'gracze z awarią', diff: CRASH_CMP.difference * 100, lower: CRASH_CMP.lower * 100, upper: CRASH_CMP.upper * 100, tol: CRASH_TOL_PP,
  text: `${ppCrash(CRASH_CMP.difference * 100)} (${fmtSigned(CRASH_CMP.lower * 100, 2)} do ${fmtSigned(CRASH_CMP.upper * 100, 2)})`, status: STATUS_PL[CRASH_STATUS],
});
export const FINAL_DECISION = decide(false, [CRASH_STATUS], PRIMARY.lower, PRIMARY.upper);

function srmInfo(counts: readonly number[]): Array<{ text: string; style?: 'value' | 'title' | 'muted' }> {
  const r = srmOf(counts);
  return [
    { text: `chi² = ${fmtFixed(r.statistic, 2)}`, style: 'value' },
    { text: `${pText(r.pValue)}`, style: 'value' },
    { text: `próg alarmu: ${fmtNum(SRM_ALPHA, 3)}`, style: 'muted' },
    { text: r.mismatch ? 'ALARM: STOP' : 'w porządku: dalej', style: 'title' },
  ];
}

function work(s: State, rows = GRID, day = s.day): { actors: SceneSpec['actors']; caption: string } {
  switch (s.stage) {
    case 0: return { actors: [gridActor(s.firstId, false), sideLines([
      { text: `dziś wraca w 7 dni: ${fmtPct(BASE)}`, style: 'value' }, { text: `cel zespołu: ${ppS(MDE_PP, 0)}` },
      { text: `${fmtInt(DAILY)} nowych graczy dziennie` }, { text: 'stary samouczek: A, nowy: B', style: 'muted' }])], caption: 'Każdy klocek to jeden nowy gracz.' };
    case 1: return { actors: [gridActor(s.firstId, false), sideLines([
      { text: `${fmtInt(PLAYERS)} nowych graczy`, style: 'title' }, { text: 'jeden klocek = jeden gracz', style: 'muted' },
      { text: 'jednostka losowania: gracz', style: 'value' }, { text: 'metryka liczona na gracza', style: 'muted' }, { text: 'zmiana działa na gracza', style: 'muted' }])], caption: 'Losujemy graczy, nie sesje ani dni.' };
    case 2: return { actors: [gridActor(s.firstId, true, rows), sideLines([
      { text: `A, stary samouczek: ${fmtInt(nA(s))}`, style: 'value', color: 'blue' }, { text: `B, nowy samouczek: ${fmtInt(nB(s))}`, style: 'value', color: 'orange' },
      { text: 'koszyk = skrót(id, sól) mod 100', style: 'muted' }, { text: 'koszyk < 50 → B, reszta → A', style: 'muted' }, { text: `sól: ${SALT_TEXT}`, style: 'muted' }])],
      caption: 'Niebieski: wersja A. Pomarańczowy: wersja B.' };
    case 3: return { actors: [gridActor(s.firstId, true, GRID, 0.3), sideLines([
      { text: 'metryka główna:', style: 'title' }, { text: 'powrót w 7 dni od 1. sesji' }, { text: 'zabezpieczające:', style: 'title' },
      { text: `awarie: najwyżej ${ppS(CRASH_TOL_PP, 1)}` }, { text: `1. sesja: najwyżej −${fmtInt(SESSION_TOL_MIN)} min` }, { text: 'zapisane przed startem', style: 'muted' }])],
      caption: 'Jedna metryka decyduje, dwie pilnują szkód.' };
    case 4: {
      const p = planOf({ ...PLAN0, mde: s.mde / 100 });
      return { actors: chartActors(WORK, {
        xDomain: [1, 5], yDomain: [1000, 40000], yTitle: 'liczba graczy na grupę', f: (pp) => Math.ceil(nPerGroup(BASE, pp / 100)), marker: s.mde,
        info: [`${fmtInt(p.nA)} na grupę, razem ${fmtInt(p.total)}`, `zapisy: ${fmtCount(p.signupDays, 'dzień', 'dni', 'dni')} (${fmtCount(p.weeks, 'tydzień', 'tygodnie', 'tygodni')})`,
          `dojrzewanie: ${fmtCount(MATURE_DAYS, 'dzień', 'dni', 'dni')}`, `analiza w dniu ${fmtInt(p.analysisDay)}`],
      }), caption: 'Im mniejszy efekt chcemy wykryć, tym więcej graczy potrzeba.' };
    }
    case 5: {
      const c = s.srm ? SRM_BAD : SRM_OK;
      return { actors: barsActors(WORK, c, [0.5, 0.5], srmInfo(c)), caption: 'Przerywana kreska: liczebność z planu 50/50.' };
    }
    case 6: return { actors: calendarActors(WORK, PLAN_DEFAULT.signupDays, day, true), caption: 'Wynik liczymy raz, w dniu analizy.' };
    case 7: return { actors: intervalActors(WORK, [primaryRow()], null), caption: 'Kropka: różnica. Odcinek: przedział 95%.' };
    default: return { actors: intervalActors(WORK, [primaryRow(), crashRow()], `decyzja: ${DECISION_PL[FINAL_DECISION]}`), caption: 'Pas: szkoda w awariach, którą zespół przyjął przed testem.' };
  }
}
const view = (s: State): SceneSpec => { const w = work(s); return lessonScene(s.stage, w.actors, w.caption); };

// ───────────── wzory ─────────────
const T = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });
function planFormulas(s: State): LiveFormula[] {
  const p = planOf({ ...PLAN0, mde: s.mde / 100 }), d2 = (s.mde / 100) ** 2;
  return [
    { result: T('liczba graczy na grupę', p.nRaw, fmtInt(p.nRaw)), expr: [T(`kwadrat sumy kwantyli (${Q5})²`, p.zz, fmtFixed(p.zz, 4)), '×',
      T('(odsetek A × (1 − odsetek A) + odsetek B × (1 − odsetek B))', p.varSum, fmtNum(p.varSum, 6)), '/', T('efekt²', d2, fmtNum(d2, 8))],
      note: `W górę do pełnego gracza: ${fmtInt(p.nA)}. Z kwantyli zaokrąglonych do 1,96 i 0,84 kwadrat sumy to ${fmtNum(ZZ_ROUGH, 2)}, a wynik ok. ${fmtInt(Math.round(ZZ_ROUGH * p.varSum / d2))}.` },
    { result: T('dni napływu', p.rawDays, fmtFixed(p.rawDays, 1)), expr: [T('gracze w obu grupach', p.total, fmtInt(p.total)), '/', T('nowi gracze dziennie', DAILY, fmtInt(DAILY))],
      note: `W górę do pełnych tygodni: ${fmtCount(p.signupDays, 'dzień', 'dni', 'dni')}.` },
    { result: T('dzień analizy', p.analysisDay, fmtInt(p.analysisDay)), expr: [T('dni zapisów', p.signupDays, fmtInt(p.signupDays)), '+', T('dni dojrzewania', MATURE_DAYS, fmtInt(MATURE_DAYS))] },
  ];
}
function srmFormula(s: State): LiveFormula {
  const c = s.srm ? SRM_BAD : SRM_OK, r = srmOf(c), e = r.expected[0];
  return { result: T('chi²', r.statistic, fmtFixed(r.statistic, 2)), expr: [T('(A − oczekiwane)²', (c[0] - e) ** 2, fmtInt((c[0] - e) ** 2)), '/', T('oczekiwane', e, fmtInt(e)), '+',
    T('(B − oczekiwane)²', (c[1] - e) ** 2, fmtInt((c[1] - e) ** 2)), '/', T('oczekiwane', e, fmtInt(e))], note: `${pText(r.pValue)}, próg alarmu ${fmtNum(SRM_ALPHA, 3)}.` };
}
const pA = PRIMARY.pA * 100, pB = PRIMARY.pB * 100, se = PRIMARY.standardError * 100;
const diffShown = Number(fmtFixed(pB, 1).replace(',', '.')) - Number(fmtFixed(pA, 1).replace(',', '.'));
function analysisFormulas(): LiveFormula[] {
  const seR = Math.round(se * 100) / 100, dR = Math.round(diffShown * 10) / 10;
  return [
    { result: T('różnica [punkty procentowe]', PRIMARY.difference * 100, fmtFixed(PRIMARY.difference * 100, 1), 'glowna'), expr: [T('odsetek B [%]', pB, fmtFixed(pB, 1)), '−', T('odsetek A [%]', pA, fmtFixed(pA, 1))] },
    { result: T('dolny koniec przedziału', dR - 1.96 * seR, fmtFixed(dR - 1.96 * seR, 1)), expr: [T('różnica', dR, fmtFixed(dR, 1)), '−', T('1,96', 1.96, '1,96'), '×', T('błąd standardowy', seR, fmtFixed(seR, 2))] },
    { result: T('górny koniec przedziału', dR + 1.96 * seR, fmtFixed(dR + 1.96 * seR, 1)), expr: [T('różnica', dR, fmtFixed(dR, 1)), '+', T('1,96', 1.96, '1,96'), '×', T('błąd standardowy', seR, fmtFixed(seR, 2))] },
  ];
}
const cA = CRASH_CMP.pA * 100, cB = CRASH_CMP.pB * 100;
function decisionFormulas(): LiveFormula[] {
  return [{ result: T('różnica awarii [punkty procentowe]', CRASH_CMP.difference * 100, fmtFixed(CRASH_CMP.difference * 100, 2), 'awarie'), expr: [T('gracze z awarią B [%]', cB, fmtFixed(cB, 2)), '−', T('gracze z awarią A [%]', cA, fmtFixed(cA, 2))],
    note: `Najgorszy koniec przedziału: ${ppCrash(CRASH_CMP.upper * 100)}, tolerancja ${ppS(CRASH_TOL_PP, 1)}.` }];
}

// ───────────── predykcje ─────────────
export const PREDICT_N = '14.18-p-liczebnosc', PREDICT_DECISION = '14.18-p-decyzja';
export function nVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const n = PLAN_DEFAULT.nA;
  if (g <= 2000) return 'daleko';                       // typowa pomyłka: ok. 1 000 „bo to dużo graczy”
  if (Math.abs(g - n) <= 600) return 'trafione';
  return g >= n / 1.5 && g <= n * 1.5 ? 'blisko' : 'daleko';
}
const predictN: PredictTask = {
  kind: 'predykcja', id: PREDICT_N, title: 'ilu graczy na grupę',
  prompt: `Ilu graczy na grupę potrzeba, żeby wykryć wzrost powrotów z ${fmtPct(BASE)} do ${fmtPct(BASE + MDE_PP / 100)} z mocą ${fmtPct(POWER)} przy poziomie ${fmtPct(ALPHA)}? Ustaw suwak na oko.`,
  input: { type: 'slider', min: 1000, max: 30000, step: 100, format: (v) => `${fmtInt(v)} graczy` },
  hints: ['Efekt jest mały w porównaniu z rozrzutem metryki 0/1 u pojedynczego gracza.',
    `Przy odsetku ${fmtPct(BASE)} iloczyn odsetek × (1 − odsetek) wynosi ${fmtNum(pq(BASE), 4)}, a efekt do kwadratu ${fmtNum((MDE_PP / 100) ** 2, 6)}.`,
    `(${Q5})² × (${fmtNum(pq(BASE), 4)} + ${fmtNum(pq(BASE + MDE_PP / 100), 4)}) / ${fmtNum((MDE_PP / 100) ** 2, 6)}, czyli ${fmtFixed(PLAN_DEFAULT.zz, 4)} × ${fmtNum(PLAN_DEFAULT.varSum, 6)} / ${fmtNum((MDE_PP / 100) ** 2, 6)} = ${fmtInt(PLAN_DEFAULT.nRaw)}, w górę ${fmtInt(PLAN_DEFAULT.nA)}.`],
  explanation: 'Liczebność rośnie z kwadratem odwrotności efektu: dwa punkty procentowe przy odsetku 30% wymagają kilku tysięcy graczy w każdej grupie.',
  reveal: (answer) => {
    const v = nVerdict(Number(answer));
    return { truthText: `${fmtInt(PLAN_DEFAULT.nA)} graczy na grupę`, verdict: v,
      comment: v === 'trafione' ? 'Dobre wyczucie skali.' : Number(answer) <= 2000
        ? 'Tysiąc graczy brzmi jak dużo, ale przy takiej liczbie przypadkowy rozrzut różnicy między grupami wynosi około dwóch punktów procentowych, czyli tyle, ile szukany efekt.'
        : 'Kierunek dobry, skala nie: liczebność zależy od efektu do kwadratu, więc łatwo się pomylić o połowę.' };
  },
  samples: { correct: Math.round(PLAN_DEFAULT.nA / 100) * 100, wrong: 1000 },
};
const DECISION_OPTIONS = [
  { id: 'wdrazamy', text: 'wdrażamy — wynik jest istotny' },
  { id: 'nie', text: 'nie wdrażamy — awarie wzrosły' },
  { id: 'jeszcze-nie', text: 'jeszcze nie — sprawdzić awarie' },
];
const predictDecision: PredictTask = {
  kind: 'predykcja', id: PREDICT_DECISION, title: 'decyzja',
  prompt: `Metryka główna: ${ppMain(PRIMARY.difference * 100)} (od ${fmtFixed(PRIMARY.lower * 100, 1)} do ${fmtFixed(PRIMARY.upper * 100, 1)}), ${pText(PRIMARY.pValue)}. Awarie: ${ppCrash(CRASH_CMP.difference * 100)} (od ${fmtSigned(CRASH_CMP.lower * 100, 2)} do ${fmtSigned(CRASH_CMP.upper * 100, 2)}), tolerancja z planu ${ppS(CRASH_TOL_PP, 1)}. **Jaka decyzja?**`,
  input: { type: 'choice', options: DECISION_OPTIONS },
  hints: ['Metryka zabezpieczająca ma własną regułę, niezależną od wartości p metryki głównej.', 'Porównaj najgorszy koniec przedziału awarii z tolerancją.',
    `Najgorszy koniec ${ppS(CRASH_CMP.upper * 100, 2)} przekracza tolerancję ${ppS(CRASH_TOL_PP, 1)}, ale dolny koniec jest poniżej zera.`],
  explanation: 'Zabezpieczenie jest w porządku dopiero wtedy, gdy cały przedział mieści się w tolerancji.',
  reveal: (answer) => {
    const a = String(answer);
    const verdict = a === 'jeszcze-nie' ? 'trafione' : a === 'nie' ? 'blisko' : 'daleko';
    return { truthText: DECISION_PL[FINAL_DECISION], verdict,
      comment: a === 'jeszcze-nie' ? 'Tak: zysk jest potwierdzony, a szkoda w awariach — nie wykluczona.'
        : a === 'nie' ? 'Ostrożność słuszna, ale przedział awarii obejmuje też zero: szkoda nie jest potwierdzona. To wynik niejasny, nie zły.'
          : `Wartość ${pText(PRIMARY.pValue)} mówi tylko o metryce głównej. O awariach nie mówi nic.` };
  },
  samples: { correct: 'jeszcze-nie', wrong: 'wdrazamy' },
};

// ───────────── kroki ─────────────
const at = (stage: number) => (s: State): State => ({ ...s, stage });
const srmLine = (s: State): string => {
  const c = s.srm ? SRM_BAD : SRM_OK, r = srmOf(c), e = r.expected[0];
  return `Stan pod koniec zapisów: A ${fmtInt(c[0])}, B ${fmtInt(c[1])}, oczekiwane po ${fmtInt(e)}. chi² = suma (zaobserwowane − oczekiwane)² / oczekiwane = ${fmtInt((c[0] - e) ** 2)} / ${fmtInt(e)} + ${fmtInt((c[1] - e) ** 2)} / ${fmtInt(e)} = ${fmtFixed(r.statistic, 2)}, ${pText(r.pValue)}. `
    + (r.mismatch ? `p jest mniejsze od progu alarmu ${fmtNum(SRM_ALPHA, 3)}: **STOP**. Wersja B gubi część logów i wyniku nie wolno liczyć.`
      : `p jest dużo większe od progu alarmu ${fmtNum(SRM_ALPHA, 3)}: proporcje w porządku, test idzie dalej. Przełącznik „błąd w zbieraniu” pokazuje wersję B, która gubi część logów.`);
};
const steps: Array<Step<State>> = [
  { id: 'jednostka', title: 'Jednostka losowania: gracz',
    what: `Na scenie ${fmtInt(PLAYERS)} nowych graczy, jeden klocek to jeden gracz. Planujemy [[eksperyment A/B]] (A/B test): w tym samym czasie część graczy dostaje stary samouczek (A), a część nowy (B), a o tym, kto co dostaje, decyduje los. Najpierw ustalamy, co losujemy. Samouczek widzi gracz przy pierwszym wejściu, powrót w ciągu 7 dni liczymy na gracza, a gracze nie wpływają na siebie nawzajem. Dlatego [[jednostka losowania]] to gracz.`,
    why: `Jednostka losowania ma być tą samą jednostką, na której liczymy metrykę i na którą działa zmiana (lekcje 5.6 i 12.1). Losowanie sesji rozbiłoby jednego gracza na dwie wersje samouczka. Gdyby gracze wpływali na siebie, na przykład we wspólnych meczach, trzeba by losować całe serwery (lekcja 14.10). W kroku ${stepNo('przydzial')} przydzielimy graczy do wersji.`,
    apply: at(1) },
  { id: 'przydzial', title: 'Przydział przez skrót',
    what: (s) => `Każdy gracz dostaje koszyk: [[skrót]] z jego identyfikatora i [[sól|soli]] „${SALT_TEXT}”, modulo 100 (w danych Stacji ta sól ma postać liczby ${String(SALT)}). Koszyk poniżej 50 → wersja B, reszta → A. W tym losowaniu identyfikatory zaczynają się od ${fmtInt(s.firstId)}: w A jest ${fmtInt(nA(s))} graczy, w B ${fmtInt(nB(s))}, czyli ${fmtInt(nB(s))} / ${fmtInt(PLAYERS)} = ${pct1(nB(s) / PLAYERS)}.`,
    why: (s) => `Ten sam gracz przy każdym logowaniu trafia do tej samej wersji, bez tabeli przydziałów: wystarczy policzyć skrót jeszcze raz (lekcje 4.12 i 5.5). Własna sól testu sprawia, że ten podział nie pokrywa się z podziałem w innych testach. Grupy nie są równe co do gracza, bo skrót działa jak losowanie: tu B odbiega od połowy o ${fmtCount(Math.abs(nB(s) - PLAYERS / 2), 'gracza', 'graczy', 'graczy')}, a typowy rozrzut przy ${fmtInt(PLAYERS)} graczach to pierwiastek z (${fmtInt(PLAYERS)} × 0,25) = ${fmtInt(Math.sqrt(PLAYERS * 0.25))}.`,
    formulas: (s) => [{ result: T('udział B', nB(s) / PLAYERS, pct1(nB(s) / PLAYERS)), expr: [T('gracze w B', nB(s), fmtInt(nB(s))), '/', T('wszyscy gracze', PLAYERS, fmtInt(PLAYERS))] }],
    apply: at(2),
    animate: { duration: 2, lead: 'Liczymy skrót dla każdego gracza, wiersz po wierszu.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : lessonScene(2, work(next, Math.floor(ease(t) * GRID)).actors, work(next).caption)) } },
  { id: 'metryki', title: 'Metryki ustalone przed startem',
    what: `Zanim test ruszy, zapisujemy w planie [[metryka główna|metrykę główną]]: odsetek graczy, którzy wrócili w ciągu 7 dni od pierwszej sesji. [[metryka zabezpieczająca|Metryki zabezpieczające]]: odsetek graczy z co najmniej jedną awarią w pierwszym tygodniu (wolno go pogorszyć najwyżej o ${fmtNum(CRASH_TOL_PP)} [[punkt procentowy|punktu procentowego]]) i długość pierwszej sesji (wolno ją skrócić najwyżej o ${fmtCount(SESSION_TOL_MIN, 'minutę', 'minuty', 'minut')}).`,
    why: 'Decyzja ma zależeć od jednej liczby wybranej z góry. Wybieranie po teście tej metryki, która „wyszła”, to [[ogród rozwidlających się ścieżek]] (lekcja 7.9). Zabezpieczenia nie decydują o wdrożeniu, tylko pilnują, czy przy okazji czegoś nie psujemy (lekcja 11.15). Tolerancje zapisujemy teraz, bo po teście łatwo je dopasować do wyniku.',
    apply: at(3) },
  { id: 'liczebnosc', title: 'Liczebność i okno', predict: predictN, controls: ['mde'],
    what: (s) => {
      const p = planOf({ ...PLAN0, mde: s.mde / 100 }), d2 = (s.mde / 100) ** 2;
      const more = s.mde === MDE_PP ? 'Przesuń suwak „Efekt minimalny”: przy połowie efektu potrzeba mniej więcej cztery razy więcej graczy.'
        : `Suwak pokazuje plan dla innego efektu. Do planu testu zespół wpisuje ${ppS(MDE_PP, 0)}.`;
      return `[[analiza mocy|Analiza mocy]] dla dwóch odsetków (lekcja 7.7): liczba graczy na grupę = (kwantyl poziomu + kwantyl mocy)² × (odsetek A × (1 − odsetek A) + odsetek B × (1 − odsetek B)) / efekt². Przy poziomie ${fmtPct(ALPHA)}, mocy ${fmtPct(POWER)} i [[najmniejszy wykrywalny efekt|efekcie minimalnym]] ${ppN(s.mde, 1)}: kwantyle to ${fmtFixed(Z_LEVEL5, 5)} i ${fmtFixed(Z_POWER5, 5)} (w zaokrągleniu 1,96 i 0,84), więc (${Q5})² × (${fmtNum(pq(BASE), 6)} + ${fmtNum(pq(p.input.base + p.input.mde), 6)}) / ${fmtNum(d2, 8)} = ${fmtFixed(p.zz, 4)} × ${fmtNum(p.varSum, 6)} / ${fmtNum(d2, 8)} = ${fmtInt(p.nRaw)}, w górę ${fmtInt(p.nA)} na grupę, razem ${fmtInt(p.total)}. Przy ${fmtInt(DAILY)} nowych graczach dziennie to ${fmtInt(p.total)} / ${fmtInt(DAILY)} = ${fmtFixed(p.rawDays, 1)} dnia, w górę do [[pełny tydzień|pełnych tygodni]]: ${fmtCount(p.signupDays, 'dzień', 'dni', 'dni')} zapisów (lekcja 10.8). Ostatni zapisany gracz musi mieć jeszcze 7 dni na powrót: analiza w dniu ${fmtInt(p.signupDays)} + ${fmtInt(MATURE_DAYS)} = ${fmtInt(p.analysisDay)}. ${more}`;
    },
    why: 'Liczebność i datę analizy ustalamy przed startem. Data zapisana z góry chroni przed [[podglądanie wyników|podglądaniem wyników]] (lekcja 7.10): nikt nie kończy testu w dniu, w którym wynik akurat „wyszedł”. Pełne tygodnie dają obu grupom i całemu oknu tyle samo weekendów.',
    formulas: planFormulas, apply: (s, env) => ({ ...s, stage: 4, mde: Number(env.params.mde) }) },
  { id: 'proporcje', title: 'Start i kontrola proporcji', controls: ['srm'],
    what: (s) => `Test rusza. Codziennie liczymy graczy w wariantach i sprawdzamy, czy podział pasuje do planu 50/50. To kontrola [[niezgodność proporcji próby|niezgodności proporcji próby]] (lekcja 5.23). ${srmLine(s)}`,
    why: 'Niezgodność proporcji znaczy, że grupy przestały być losowe: coś usuwa graczy z jednej z nich, i to nie przypadkowych. Wtedy każda dalsza liczba jest niewiarygodna, nawet jeśli wygląda dobrze. Próg alarmu jest surowy, bo kontrolę liczymy codziennie i alarm ma się włączać tylko przy prawdziwej usterce.',
    formulas: (s) => [srmFormula(s)], apply: (s, env) => ({ ...s, stage: 5, srm: Boolean(env.params.srm) }) },
  { id: 'zbieranie', title: 'Zbieranie bez podglądania',
    what: (s) => `Kalendarz wypełnia się dzień po dniu: ${fmtCount(PLAN_DEFAULT.signupDays, 'dzień', 'dni', 'dni')} zapisów (niebieskie) i ${fmtCount(MATURE_DAYS, 'dzień', 'dni', 'dni')} dojrzewania (szare). Przycisk „sprawdź wynik dziś” jest nieaktywny, bo data analizy to dzień ${fmtInt(TOTAL_DAYS)}.${s.srm ? ` W kroku ${stepNo('proporcje')} kontrola dała alarm: w prawdziwym teście tu byłby koniec i naprawa zbierania. Dalej idziemy ścieżką bez usterki.` : ''}`,
    why: `Gdyby zaglądać po każdym z ${fmtInt(PLAN_DEFAULT.signupDays)} dni z nowymi wynikami i kończyć przy pierwszym p < ${fmtNum(ALPHA)}, szansa fałszywego alarmu wyniosłaby ${fmtPct(peekingFalseAlarm(PLAN_DEFAULT.signupDays))} zamiast ${fmtPct(ALPHA)} (lekcja 7.10). Jeśli zespół musi patrzeć wcześniej, potrzebny jest [[test sekwencyjny]] z surowszym progiem przy każdym spojrzeniu.`,
    apply: (s) => ({ ...s, stage: 6, day: TOTAL_DAYS }),
    animate: { duration: 3, lead: 'Mijają kolejne dni testu.',
      frame: (prev, next, t) => (t < 0.08 ? view(prev) : t >= 1 ? view(next) : lessonScene(6, work(next, GRID, Math.round(phase(t, 0.08, 1) * TOTAL_DAYS)).actors, work(next).caption)) } },
  { id: 'analiza', title: 'Analiza metryki głównej',
    what: () => `Dzień ${fmtInt(TOTAL_DAYS)}. Wróciło A: ${fmtInt(RESULT.sA)} / ${fmtInt(RESULT.nA)} = ${pct1(PRIMARY.pA)}, B: ${fmtInt(RESULT.sB)} / ${fmtInt(RESULT.nB)} = ${pct1(PRIMARY.pB)}. różnica = ${fmtFixed(pB, 1)} − ${fmtFixed(pA, 1)} = ${ppF(diffShown, 1)}. błąd standardowy = pierwiastek z (${fmtFixed(PRIMARY.pA, 3)} × ${fmtFixed(1 - PRIMARY.pA, 3)} / ${fmtInt(RESULT.nA)} + ${fmtFixed(PRIMARY.pB, 3)} × ${fmtFixed(1 - PRIMARY.pB, 3)} / ${fmtInt(RESULT.nB)}) = ${ppF(se, 2)}. Przedział 95% dla różnicy odsetków (lekcja 6.6): ${fmtFixed(diffShown, 1)} ± 1,96 × ${fmtFixed(se, 2)}, czyli od ${fmtFixed(PRIMARY.lower * 100, 1)} do ${ppF(PRIMARY.upper * 100, 1)}. Test z daje ${pText(PRIMARY.pValue)}. Korekta pomiarem sprzed zmiany (lekcja 11.13) tu nie pomoże: nowi gracze nie mają pomiaru sprzed testu.`,
    why: `Przedział mówi, jak duży może być efekt, a nie tylko, czy jest. Cały leży powyżej zera, więc różnica jest istotna: mało prawdopodobne, że zysk to przypadek (pewności nie daje żaden przedział). Najmniejszy zysk zgodny z danymi to ${ppF(PRIMARY.lower * 100, 1)}, mniej niż zakładane ${ppN(MDE_PP)}. To ważne, jeśli wdrożenie coś kosztuje. W kroku ${stepNo('decyzja')} dołożymy zabezpieczenia.`,
    formulas: analysisFormulas, apply: at(7) },
  { id: 'decyzja', title: 'Zabezpieczenia i decyzja', predict: predictDecision,
    what: () => `Gracze z co najmniej jedną awarią w pierwszym tygodniu: A ${fmtInt(CRASH.sA)} / ${fmtInt(CRASH.nA)} = ${fmtPct(CRASH_CMP.pA, 2)}, B ${fmtInt(CRASH.sB)} / ${fmtInt(CRASH.nB)} = ${fmtPct(CRASH_CMP.pB, 2)}. różnica = ${fmtFixed(cB, 2)} − ${fmtFixed(cA, 2)} = ${ppF(CRASH_CMP.difference * 100, 2)}, przedział od ${fmtSigned(CRASH_CMP.lower * 100, 2)} do ${ppS(CRASH_CMP.upper * 100, 2)}. Najgorszy koniec przedziału przekracza tolerancję ${ppS(CRASH_TOL_PP, 1)}, a przedział nie leży cały po stronie szkody: status „${STATUS_PL[CRASH_STATUS]}”. Decyzja: **${DECISION_PL[FINAL_DECISION]}**. Zysk w powrotach jest dobrze potwierdzony (cały przedział powyżej zera), ale nie wykluczyliśmy szkody w awariach większej niż tolerancja. Potrzeba dłuższego testu albo poprawki stabilności i ponownego sprawdzenia. Długość pierwszej sesji sprawdza się tak samo. Wszystkie decyzje z kroków 1–${fmtInt(STEP_ORDER.length)} razem to [[karta testu]] (test plan): tabela u dołu sceny.`,
    why: `„Istotne” to warunek konieczny, ale nie wystarczający. Decyzja łączy metrykę główną, zabezpieczenia i koszt wdrożenia. Gdyby przedział awarii leżał cały po stronie szkody, odpowiedź brzmiałaby „nie wdrażamy” mimo ${pText(PRIMARY.pValue)} (pierwsza pułapka).`,
    formulas: decisionFormulas, apply: at(8) },
];
if (steps.some((s, k) => s.id !== STEP_ORDER[k])) throw new Error('Lekcja 14.18: STEP_ORDER nie zgadza się z krokami.');

const lesson: Lesson<State> = {
  id: '14.18', title: 'Nowy samouczek: jak to sprawdzić, żeby wynik coś znaczył?', part: 14, level: 'rdzeń', requires: ['11.15', '7.7', '5.23'], defaultSeed: DEFAULT_SEED_14_18,
  question: `Zespół zrobił nowy samouczek dla graczy, którzy pierwszy raz wchodzą do Stacji. Dziś **${fmtPct(BASE)}** nowych graczy wraca w ciągu 7 dni. Zespół liczy na **${fmtSigned(MDE_PP, 0)} ${plural(MDE_PP, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')}**. Dziennie przychodzi ok. **${fmtInt(DAILY)}** nowych graczy. Jak zaplanować, przeprowadzić i przeanalizować test, żeby po jego końcu można było uczciwie powiedzieć „wdrażamy” albo „nie wdrażamy”?`,
  params: [
    { id: 'mde', label: 'Efekt minimalny', help: 'Najmniejszy wzrost powrotów, który test ma wykryć z mocą 80%.', kind: 'slider', default: MDE_PP, values: MDE_VALUES, format: (v) => `${ppN(v, 1)}` },
    { id: 'srm', label: 'Błąd w zbieraniu', help: 'Wersja B gubi część logów.', kind: 'toggle', default: false },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

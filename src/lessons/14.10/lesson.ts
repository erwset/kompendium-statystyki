/**
 * Lekcja 14.10 „Efekty sieciowe w grze wieloosobowej": test karabinu w meczach 4 na 4. Siedem kroków: test po graczach,
 * mecz ręczny (efekt bezpośredni i przelewający się), predykcja efektu wdrożenia, świat gospodarki (przelew w drugą stronę),
 * losowanie całych meczów, cena (błąd grupowy), odpowiedź. Dane: drawMultiplayerMatches (model.ts), stan trzyma tylko
 * fazę i wybór jednostki; świat jest liczony z ziarna i zapamiętany.
 */
import { ease, lerpCamera } from '../../engine/anim';
import { fmtCountCase, fmtFixed, fmtNum } from '../../engine/format';
import type { Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  DEFAULT_SEED_X, DIRECT, HAND_LEVEL, MATCHES, SERVERS, SPILL, SPILL_ECONOMY, TEAM, UNITS, UNIT_NAME, tCrit, totalEffect, spillRegression, stepNo, summarize, worldOf,
  type Shown, type Summary, type Unit, type World,
} from './model';
import {
  CAM_CLOSE, CAM_HAND, CAM_MID, colorsOf, diffFormula, graczy, grpText, handScores, interval, jednostek, num1, pts, schemeFormulas, spillText, termOf, tileScene, tilesOf, tr, unitTable, warm,
  type BarColor, type TableRow,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

/** `shown`: pomiar z widocznego świata (liczby tak, jak pokazane) — stan zależy od ziarna i jest łatwy do sprawdzenia w teście. */
export interface State { phase: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7; unit: Unit; eco: boolean; shown: Shown }

const TOTAL = totalEffect(DIRECT, SPILL), TOTAL_ECO = totalEffect(DIRECT, SPILL_ECONOMY);
/** Świat widoczny w stanie: przy losowaniu graczy do kroku 4, potem wybrana jednostka; krok 4 może pokazać świat gospodarki. */
const worldAt = (s: State, env: Env): World => worldOf(env, { unit: s.phase <= 4 ? 'player' : s.unit, spill: s.phase === 4 && s.eco ? SPILL_ECONOMY : SPILL });
const playerSummary = (env: Env): Summary => summarize(worldOf(env));
const setup = (env: Env): State => { warm(worldOf(env)); return { phase: 0, unit: 'player', eco: true, shown: playerSummary(env).shown }; };
const advance = (s: State, env: Env, patch: Partial<State>): State => { const t = { ...s, ...patch }, w = worldAt(t, env); warm(w); return { ...t, shown: summarize(w).shown }; };
const ecoSummary = (env: Env): Summary => summarize(worldOf(env, { spill: SPILL_ECONOMY }));
const unitSummary = (env: Env, unit: Unit): Summary => summarize(worldOf(env, { unit }));

// ───────────────────────────── scena ─────────────────────────────

const CAPTION_UNIT: Record<Unit, string> = {
  player: 'Karabin dostają pojedynczy gracze, jak w pierwszym kroku.',
  team: 'Każda drużyna ma własny kolor płytki: rywale w meczu mogą mieć karabin albo nie.',
  match: 'Całe płytki mają jeden kolor: karabin dostaje cały mecz.',
  server: 'Obrys pokazuje mecze serwera 1, rozrzucone po siatce: karabin dostają wszystkie naraz.',
};
const captionOf = (s: State): string => {
  if (s.phase === 0) return 'Mecze Areny: słupek to gracz. Wysokość nad przezroczystą płaszczyzną to wynik ponad średnią meczu, pod nią wynik poniżej średniej. Kolory pojawią się po podziale na grupy.';
  if (s.phase === 2) return 'Mecz ręczny w większej skali: drużyna 1 ma karabin, drużyna 2 nie ma.';
  if (s.phase === 4) return s.eco ? 'Świat gospodarki: te same mecze, przelew z plusem.' : 'Świat karabinu: przelew z minusem.';
  const base = 'Pomarańczowy słupek: gracz z karabinem. Niebieski: bez karabinu. Wysokość: wynik ponad średnią meczu.';
  return s.phase >= 5 ? `${base} ${CAPTION_UNIT[s.unit]}` : base;
};

function tableOf(s: State, env: Env): ReturnType<typeof unitTable> | null {
  if (s.phase === 0) return null;
  if (s.phase <= 3) return unitTable([{ name: 'gracz', s: playerSummary(env), truth: s.phase === 3 ? TOTAL : null }], 'Test po graczach');
  if (s.phase === 4) return unitTable([{ name: `karabin (przelew ${tr(SPILL)})`, s: playerSummary(env), truth: TOTAL }, { name: `gospodarka (przelew ${tr(SPILL_ECONOMY)})`, s: ecoSummary(env), truth: TOTAL_ECO }], 'Test po graczach w dwóch światach');
  const rows: TableRow[] = UNITS.map((u) => ({ name: UNIT_NAME[u], s: unitSummary(env, u), truth: TOTAL, strong: u === s.unit }));
  return unitTable(rows, 'Jednostka losowania');
}

const cameraAt = (p: number): SceneSpec['camera'] => (p === 2 ? CAM_HAND : p <= 4 ? CAM_CLOSE : CAM_MID);
const view = (s: State, env: Env): SceneSpec => {
  const w = worldAt(s, env);
  return tileScene(w, { color: s.phase === 0 ? () => 'neutral' : colorsOf(w), tile: tilesOf(w), outlineServer: s.phase >= 5 && s.unit === 'server', hand: s.phase === 2, camera: cameraAt(s.phase), table: tableOf(s, env), caption: captionOf(s) });
};

/** Pseudolosowa (stała) kolejność przekolorowania: gracz albo mecz o mniejszym numerze skrótu zmienia kolor wcześniej. */
const rank = (i: number): number => (Math.imul(i + 1, 2654435761) >>> 0) / 4294967296;

// ───────────────────────────── wzory ─────────────────────────────

function handFormula(team: 0 | 1): LiveFormula {
  const [a, b] = handScores(), has = team === 0 ? 1 : 0, share = team === 0 ? 0 : 1;
  return { result: termOf(`wynik drużyny ${team + 1}`, team === 0 ? a : b, fmtNum(team === 0 ? a : b), team === 0 ? 'z-karabinem' : 'bez-karabinu'),
    expr: [termOf('poziom', HAND_LEVEL, fmtNum(HAND_LEVEL)), '+', termOf('efekt bezpośredni', DIRECT, num1(DIRECT)), '×', termOf('ma karabin', has, String(has)), '+',
      termOf('efekt przelewający się', SPILL, spillText(SPILL)), '×', termOf('udział rywali z karabinem', share, String(share))] };
}
const totalFormula = (spill: number): LiveFormula => ({ result: termOf('efekt całkowity', totalEffect(DIRECT, spill), tr(totalEffect(DIRECT, spill))),
  expr: [termOf('efekt bezpośredni', DIRECT, num1(DIRECT)), '+', termOf('efekt przelewający się', spill, spillText(spill)), '×', termOf('udział rywali z karabinem', 1, '1')],
  note: 'Wszyscy z karabinem kontra nikt: każdy rywal też ma karabin, więc udział rywali wynosi 1.' });

// ───────────────────────────── predykcja ─────────────────────────────

export const PREDICT_TOTAL = 'm-p-wdrozenie';
/** Typowa pomyłka (wynik testu po graczach = sam efekt bezpośredni) nigdy nie jest „blisko”. */
export function totalVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - TOTAL);
  if (Math.abs(g - DIRECT) <= 0.25) return 'daleko';
  return d <= 0.25 ? 'trafione' : d <= 0.5 ? 'blisko' : 'daleko';
}
const predictTotal: PredictTask = {
  kind: 'predykcja', id: PREDICT_TOTAL, title: 'karabin dla wszystkich',
  prompt: 'Karabin dostają **wszyscy** gracze. **O ile zmieni się średni wynik gracza** w porównaniu ze światem, w którym nikt go nie ma? Ustaw suwak.',
  input: { type: 'slider', min: -2, max: 4, step: 0.5, format: (v) => `${tr(v)} pkt` },
  hints: [
    'Zastanów się, co zmienia się u jednego gracza, a co u jego rywali, gdy karabin mają wszyscy.',
    'Gracz zyskuje na własnym karabinie, ale każdy rywal też go ma. Udział rywali z karabinem wynosi teraz 1.',
    `efekt całkowity = efekt bezpośredni + efekt przelewający się × udział rywali z karabinem = ${num1(DIRECT)} + ${spillText(SPILL)} × 1 = ${num1(DIRECT)} − ${num1(-SPILL)} = ${num1(TOTAL)}`,
  ],
  explanation: `Karabin daje właścicielowi ${tr(DIRECT)} pkt, ale odbiera każdemu rywalowi ${num1(-SPILL)} pkt razy udział rywali z karabinem. Gdy mają go wszyscy, ten udział wynosi 1, więc wynik rośnie o ${tr(TOTAL)} pkt.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = totalVerdict(g);
    return { truthText: `${tr(TOTAL)} pkt`, verdict, comment: Math.abs(g - DIRECT) <= 0.25
      ? `To wynik testu po graczach, czyli sam efekt bezpośredni (${tr(DIRECT)} pkt). Przy wdrożeniu wszystkim rywale też mają karabin, więc trzeba dodać przelew.`
      : verdict === 'trafione' ? `Tak: ${num1(DIRECT)} − ${num1(-SPILL)} = ${num1(TOTAL)}. Każdy zyskuje na własnym karabinie i traci na cudzych.`
        : `Policz osobno zysk z własnego karabinu (${tr(DIRECT)} pkt) i stratę od karabinów rywali (${tr(SPILL)} pkt przy wszystkich rywalach z karabinem).` };
  },
  samples: { correct: TOTAL, wrong: DIRECT },
};

// ───────────────────────────── kroki ─────────────────────────────

const READS: Record<Unit, string> = {
  player: 'Gracz z karabinem gra średnio przeciw tylu samym rywalom z karabinem co gracz bez karabinu, więc różnica mierzy głównie efekt bezpośredni.',
  team: 'Gracz z karabinem gra średnio przeciw tylu samym rywalom z karabinem co gracz bez karabinu, więc różnica mierzy głównie efekt bezpośredni.',
  match: 'Gracz z karabinem gra tylko przeciw graczom z karabinem, a gracz bez karabinu tylko przeciw graczom bez karabinu, więc różnica mierzy efekt całkowity.',
  server: 'Gracz z karabinem gra tylko przeciw graczom z karabinem, a gracz bez karabinu tylko przeciw graczom bez karabinu, więc różnica mierzy efekt całkowity.',
};
const INTRO: Record<Unit, string> = {
  player: `Losujemy pojedynczych graczy, jak w kroku ${stepNo('test-graczy')}.`,
  team: 'Losujemy całe drużyny: karabin dostaje cała drużyna, a drużyna rywali ma go albo nie, niezależnie od niej.',
  match: 'Losujemy całe mecze: w meczu z karabinem mają go obie drużyny, w meczu bez karabinu nikt. Płytki zmieniają kolor w całości.',
  server: 'Losujemy całe serwery: karabin dostają wszystkie mecze jednego serwera naraz. Obrys pokazuje mecze serwera 1, rozrzucone po siatce.',
};

const steps: Array<Step<State>> = [
  { id: 'test-graczy', title: 'Test po graczach',
    what: (_s, env) => { const sh = playerSummary(env).shown; return `Karabin dostaje połowa graczy, wybrana skrótem identyfikatora. Pomarańczowy słupek to gracz z karabinem, niebieski to gracz bez karabinu. W tym losowaniu średnia graczy z karabinem wynosi ${fmtFixed(sh.meanT, 2)} pkt, bez karabinu ${fmtFixed(sh.meanC, 2)} pkt: ${fmtFixed(sh.meanT, 2)} − ${fmtFixed(sh.meanC, 2)} = ${fmtFixed(sh.diff, 2)} pkt. Przedział liczony tak, jakby wyniki wszystkich ${graczy(playerSummary(env).n)} były niezależne (to tzw. błąd naiwny, wrócimy do niego w kroku ${stepNo('cena')}): ${interval(sh.naive)}.`; },
    why: 'To jest wynik, który dostał szef. Zanim pomnoży go przez wszystkich graczy, sprawdzimy, na jakie pytanie ten test naprawdę odpowiada.',
    formulas: (_s, env) => [diffFormula(playerSummary(env), 'player')],
    apply: (s, env) => advance(s, env, { phase: 1, unit: 'player' }),
    animate: { duration: 2.5, lead: 'Dzielimy graczy na dwie grupy i kolorujemy słupki.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const w = worldAt(next, env), c = colorsOf(w);
        return tileScene(w, { color: (i): BarColor => (rank(i) < t ? c(i) : 'neutral'), camera: CAM_CLOSE, caption: captionOf(prev) });
      } } },
  { id: 'jeden-mecz', title: 'Jeden mecz pod lupą',
    what: () => { const [a, b] = handScores(); return `Obok siatki ustawiamy mecz ręcznie: cała drużyna 1 ma karabin, drużyna 2 nie ma, a poza efektami wszyscy mają po ${fmtNum(HAND_LEVEL)} pkt. Drużyna 1: ${fmtNum(HAND_LEVEL)} + ${num1(DIRECT)} + 0 = ${fmtNum(a)} pkt. Drużyna 2: ${fmtNum(HAND_LEVEL)} + 0 − ${num1(-SPILL)} = ${fmtNum(b)} pkt. Różnica w tym meczu wynosi ${fmtNum(a - b)} pkt. Zmiana wyniku od własnego karabinu to [[efekt bezpośredni przy interferencji|efekt bezpośredni]] (direct effect): ${tr(DIRECT)} pkt. Zmiana od karabinów u rywali to [[efekt przelewający się]] (spillover effect): ${tr(SPILL)} pkt razy udział rywali z karabinem.`; },
    why: 'Wynik gracza zależy nie tylko od niego, ale też od tego, ilu rywali ma karabin. Grupa „bez karabinu” gra przeciw graczom z karabinem, więc nie jest [[świat bez zmiany|światem bez zmiany]]. W następnym kroku zobaczymy, co to znaczy dla pytania szefa.',
    formulas: () => [handFormula(0), handFormula(1)],
    apply: (s, env) => advance(s, env, { phase: 2 }),
    animate: { duration: 1.5, lead: 'Przesuwamy kamerę na mecz ustawiony ręcznie.', frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : { ...view(next, env), camera: lerpCamera(cameraAt(1), cameraAt(2), ease(t)) }) } },
  { id: 'wdrozenie', title: 'Karabin dla wszystkich', predict: predictTotal,
    what: `Wdrożenie wszystkim to inne porównanie niż test: każdy rywal też ma karabin, więc udział rywali z karabinem wynosi 1. Efekt całkowity (wszyscy z karabinem kontra nikt): ${num1(DIRECT)} − ${num1(-SPILL)} = ${num1(TOTAL)}, czyli ${tr(TOTAL)} pkt. Sytuację, w której zmiana przydzielona jednym graczom zmienia wyniki innych, nazywamy [[interferencja|interferencją]] (interference).`,
    why: 'Test po graczach odpowiedział na inne pytanie niż to, które zadał szef. Mierzy, co karabin daje graczowi, gdy mniej więcej połowa rywali też go ma, a nie co się stanie, gdy mają go wszyscy.',
    formulas: () => [totalFormula(SPILL)],
    apply: (s, env) => advance(s, env, { phase: 3 }) },
  { id: 'gospodarka', title: 'W obie strony', controls: ['economy'],
    what: (_s, env) => `Zmieniamy świat: nowa zmiana to ceny na rynku, a przelew ma znak plus, bo gracze ze zmianą wystawiają więcej przedmiotów i inni też zyskują (przelew ${tr(SPILL_ECONOMY)}). Test po graczach pokazuje różnicę ${pts(ecoSummary(env).shown.diff)} pkt, ${ecoSummary(env).shown.diff === playerSummary(env).shown.diff ? 'tyle samo co' : 'prawie tyle samo co'} w świecie karabinu (${pts(playerSummary(env).shown.diff)} pkt). Prawda po wdrożeniu wszystkim: ${num1(DIRECT)} + ${num1(SPILL_ECONOMY)} × 1 = ${num1(TOTAL_ECO)} pkt. Przełącznik „Świat: gospodarka” przełącza scenę między światami.`,
    why: `Ten sam błąd raz zawyża, raz zaniża: test po graczach daje w obu światach około ${tr(DIRECT)} pkt, a prawda wynosi ${tr(TOTAL)} albo ${tr(TOTAL_ECO)} pkt. Kierunek zależy od znaku przelewu, którego z porównania dwóch grup nie widać.`,
    formulas: () => [totalFormula(SPILL), totalFormula(SPILL_ECONOMY)],
    apply: (s, env) => advance(s, env, { phase: 4, eco: Boolean(env.params.economy) }) },
  { id: 'cale-mecze', title: 'Losujemy całe grupy', controls: ['unit'],
    what: (s, env) => { const sh = unitSummary(env, s.unit).shown; return `${INTRO[s.unit]} W tym losowaniu średnia ${grpText(s.unit)} z karabinem wynosi ${fmtFixed(sh.meanT, 2)} pkt, bez karabinu ${fmtFixed(sh.meanC, 2)} pkt: ${fmtFixed(sh.meanT, 2)} − ${fmtFixed(sh.meanC, 2)} = ${fmtFixed(sh.diff, 2)} pkt. ${READS[s.unit]}`; },
    why: 'Gdy cała interakcja dzieje się w meczu, mecz jest najmniejszą jednostką, w której „z karabinem” i „bez karabinu” są dwoma osobnymi światami. Przydział całym grupom (meczom, drużynom, serwerom) to [[losowanie całych grup]] (cluster randomization). Drużyna nie wystarcza, bo rywale siedzą w drugiej drużynie. Przełącznik „Jednostka losowania” pokazuje wszystkie cztery możliwości.',
    formulas: (s, env) => [diffFormula(unitSummary(env, s.unit), s.unit)],
    apply: (s, env) => advance(s, env, { phase: 5, unit: String(env.params.unit) as Unit }),
    animate: { duration: 2.5, lead: 'Zmieniamy jednostkę losowania i przekolorowujemy płytki.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const a = worldAt(prev, env), b = worldAt(next, env), ca = colorsOf(a), cb = colorsOf(b), per = 2 * TEAM, p = ease(t);
        const pick = (m: number, from: BarColor, to: BarColor): BarColor => (rank(m) < t ? to : from);
        const ta = tilesOf(a), tb = tilesOf(b);
        return tileScene(b, { color: (i) => pick(Math.floor(i / per), ca(i), cb(i)), tile: (m, team) => pick(m, ta(m, team), tb(m, team)),
          outlineServer: next.unit === 'server', camera: lerpCamera(cameraAt(prev.phase), cameraAt(next.phase), p), caption: captionOf(prev) });
      } } },
  { id: 'cena', title: 'Cena: szerszy przedział', controls: ['unit'],
    what: (s, env) => {
      const sum = unitSummary(env, s.unit), sh = sum.shown;
      const tail = s.unit === 'player' ? ' Błąd grupowy prawie się nie różni od naiwnego, bo każdy gracz jest osobną jednostką.' : sum.nUnits < 30 ? ` Jednostek jest tylko ${sum.nUnits}, więc mnożnik rośnie, a przedział jest niestabilny: błąd grupowy liczony z ${fmtCountCase(sum.nUnits, 'sumy', 'sum')} mocno skacze między losowaniami, inny przydział dałby inny wynik.` : '';
      return `Błąd naiwny (${fmtFixed(sh.naiveSe, 2)} pkt) liczy tak, jakby wyniki ${graczy(sum.n)} były niezależne. [[błąd standardowy grupowy|Błąd grupowy]] (${fmtFixed(sh.clusterSe, 2)} pkt) liczymy z sum całych jednostek losowania: ${jednostek(sum.nUnits)}. Połowa przedziału grupowego: ${fmtFixed(sh.tCluster, 2)} × ${fmtFixed(sh.clusterSe, 2)} = ${fmtFixed(sh.halfCluster, 2)} pkt, czyli przedział ${interval(sh.clustered)}. Kwadrat stosunku błędu grupowego do naiwnego to [[efekt schematu]] (design effect).${tail} Mnożnik przedziału (${fmtFixed(sh.tCluster, 2)}) pochodzi z rozkładu t dla ${jednostek(sum.nUnits)}.${s.unit === 'server' ? '' : ` Przy ${fmtCountCase(SERVERS, 'serwerze', 'serwerach')} rośnie do ${fmtFixed(tCrit(SERVERS - 1), 2)}, a sam błąd grupowy liczony z ${fmtCountCase(SERVERS, 'sumy', 'sum')} mocno skacze między losowaniami.`}`;
    },
    why: 'Uczciwy przedział trzeba liczyć na poziomie jednostki losowania: im bardziej gracze jednej jednostki są do siebie podobni (wspólny poziom meczu, wspólny los), tym bardziej błąd grupowy przewyższa naiwny. Naiwny przedział wygląda wtedy na pewniejszy, niż jest.',
    formulas: (s, env) => schemeFormulas(unitSummary(env, s.unit)),
    apply: (s, env) => advance(s, env, { phase: 6, unit: String(env.params.unit) as Unit }) },
  { id: 'odpowiedz', title: 'Odpowiedź',
    what: (_s, env) => {
      const m = unitSummary(env, 'match').shown, reg = spillRegression(worldOf(env));
      const wire = reg ? ` Przy losowaniu graczy przelew da się też zmierzyć wprost. W tym losowaniu regresja wyniku na własny karabin i udział rywali z karabinem daje efekt bezpośredni ${fmtFixed(reg.direct.est, 2)} i przelewający się ${fmtFixed(reg.spill.est, 2)} (przedział przelewu z błędem liczonym po meczach: ${interval([reg.spill.lower, reg.spill.upper])}), razem ${fmtFixed(reg.direct.est, 2)} ${reg.spill.est < 0 ? '−' : '+'} ${fmtFixed(Math.abs(reg.spill.est), 2)} = ${fmtFixed(Math.round((reg.direct.est + reg.spill.est) * 100) / 100, 2)} pkt. Przelew jest szacowany z dużym błędem, więc ta droga potrzebuje wielu meczów i działa tylko wtedy, gdy przelew zależy wyłącznie od udziału rywali z karabinem.` : '';
      return `Po wdrożeniu karabinu wszystkim wynik gracza zmieni się o ${tr(TOTAL)} pkt, a nie o ${pts(playerSummary(env).shown.diff)} pkt z testu po graczach: karabin daje właścicielowi ${tr(DIRECT)} pkt, ale odbiera rywalom ${num1(-SPILL)} pkt razy ich udział z karabinem. Test na całych meczach dał ${pts(m.diff)} pkt, przedział grupowy ${interval(m.clustered)}.${wire}`;
    },
    why: 'Do pytania „co da wdrożenie” trzeba losować mecze (albo serwery, gdy przelew sięga całego serwera, jak kolejka czy rynek) i liczyć błąd po jednostkach losowania. Pytanie o wdrożenie wymaga innego planu testu niż pytanie, co zmiana daje graczowi.',
    formulas: (_s, env) => {
      const reg = spillRegression(worldOf(env)), out = [diffFormula(unitSummary(env, 'match'), 'match')];
      if (reg) out.push({ result: termOf('efekt całkowity z regresji', Math.round((reg.direct.est + reg.spill.est) * 100) / 100, fmtFixed(Math.round((reg.direct.est + reg.spill.est) * 100) / 100, 2)),
        expr: [termOf('efekt bezpośredni z regresji', reg.direct.est, fmtFixed(reg.direct.est, 2)), '+', termOf('efekt przelewający się z regresji', reg.spill.est, reg.spill.est < 0 ? `(−${fmtFixed(-reg.spill.est, 2)})` : fmtFixed(reg.spill.est, 2))],
        note: 'Z losowania graczy; przedział przelewu jest szeroki. Błąd liczymy po meczach, bo gracze jednego meczu nie są niezależni; przedział jest przybliżony.' });
      return out;
    },
    apply: (s, env) => advance(s, env, { phase: 7, unit: 'match' }) },
];

const params: ParamDef[] = [
  { id: 'economy', label: 'Świat: gospodarka', help: `Włączony: przelew ${tr(SPILL_ECONOMY)} (rynek). Wyłączony: karabin, przelew ${tr(SPILL)}.`, kind: 'toggle', default: true },
  { id: 'unit', label: 'Jednostka losowania', kind: 'choice', default: 'match', options: UNITS.map((u) => ({ value: u, label: UNIT_NAME[u] })) },
];

const lesson: Lesson<State> = {
  id: '14.10', title: `Nowy karabin dał około +${fmtNum(DIRECT)} punktów, ale komu je zabrał?`, part: 14, level: 'pogłębienie', requires: ['11.3', '5.8'], defaultSeed: DEFAULT_SEED_X,
  question: (_s, env) => `W Arenie testujemy nowy karabin. Połowa graczy, wybrana skrótem identyfikatora, dostaje karabin. Po ${fmtCountCase(MATCHES, 'meczu', 'meczach')} ${TEAM} na ${TEAM} gracze z karabinem mają średnio ${fmtFixed(playerSummary(env).shown.diff, 2)} punktu więcej niż gracze bez niego. Szef chce wdrożyć karabin wszystkim, licząc na taki sam zysk na gracza. Ile naprawdę zmieni się wynik, gdy karabin dostaną wszyscy, i jak trzeba było zaplanować test, żeby to zmierzyć?`,
  params, setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

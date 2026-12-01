import { ease, lerp, lerpCamera, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Env, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BUILD, CF_POST_MEAN, DAYS, DEFAULT_SEED_X, DEPLOY, LINE_HALF_BAND, LINE_RHYTHM, MID_GAP, NO_CHANGE, OBSERVED, POST_MEAN, PRE_MEAN, REPORT_ERROR,
  SUB_ORDER, TRUE_EFFECT_SHOWN, TRUE_TREND, WEEK, errorVerdict, r2, substitute, substituteLine, type SubId,
} from './model';
import { CAM_FRONT, CAM_OBLIQUE, LESSON_DOMAIN, type Look, type SubLine, worldScene } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; day: number | null }   // day: przykładowy dzień po wdrożeniu (krok 3, losowany)
const STEP_ORDER = ['raport', 'dwa-swiaty', 'nie-widac', 'porusza', 'zastepstwa', 'mapa', 'odpowiedz'] as const;
const stepNo = (id: (typeof STEP_ORDER)[number]): number => STEP_ORDER.indexOf(id) + 1;

const f2 = (x: number): string => fmtFixed(x, 2);
const ms = (x: number): string => `${f2(x)} ms`;
const PRE = r2(PRE_MEAN), POST = r2(POST_MEAN), CFP = r2(CF_POST_MEAN), NAIVE = r2(POST - PRE), DRIFT = r2(CFP - PRE), TRUE = TRUE_EFFECT_SHOWN;
const LAST = DAYS - 1, PRE_WEEKS = DEPLOY / WEEK, POST_WEEKS = (DAYS - DEPLOY) / WEEK;
const DAY_EFFECT = r2(OBSERVED[DEPLOY] - NO_CHANGE[DEPLOY]);
const TREND_PART = r2(TRUE_TREND * MID_GAP);
const SUB_NAMES: Record<SubId, string> = { srednia: 'średnia sprzed wdrożenia', tydzien: 'ostatni tydzień przed', linia: 'linia „przed” przedłużona z rytmem' };
const SUB_METHOD: Record<SubId, string> = { srednia: 'po − przed', tydzien: 'pierwszy tydzień po − ostatni przed', linia: 'przerwany szereg czasowy (lekcja 11.7)' };
const days = (a: number, b: number): string => `${fmtInt(a)}–${fmtInt(b)}`;

// ── wygląd sceny w każdej fazie ──
const SUB_LINES = SUB_ORDER.map((id) => substituteLine(id));
const BAND = { lo: LINE_RHYTHM.map((v) => v - LINE_HALF_BAND), hi: LINE_RHYTHM.map((v) => v + LINE_HALF_BAND) };
const subs = (ops: readonly number[], reveal: readonly number[] = [1, 1, 1]): SubLine[] => SUB_ORDER.map((id, i) => ({ key: id, values: SUB_LINES[i], opacity: ops[i], reveal: reveal[i] }));
const SUBS_OFF = subs([0, 0, 0], [0, 0, 0]);
function subsTable(): OverlaySpec {
  return {
    kind: 'table', id: 'zastepstwa', placement: 'corner', title: 'Czym zastępujemy świat bez zmiany',
    columns: ['metoda', 'efekt', `pomyłka względem ${f2(TRUE)}`],
    rows: SUB_ORDER.map((id) => { const s = substitute(id); return { header: SUB_NAMES[id], cells: [{ text: SUB_METHOD[id] }, { text: ms(s.effect), tag: 'zastepstwo' }, { text: fmtSigned(s.error, 2), strong: id === 'linia' }] }; }),
  };
}
const MAP: OverlaySpec = {
  kind: 'table', id: 'mapa', placement: 'full', title: 'Mapa części 11: czym zastępujemy świat bez zmiany',
  columns: ['co musi być prawdą, żeby zastępstwo było dobre', 'lekcja'],
  rows: [
    { header: 'średnia sprzed wdrożenia (raport)', cells: [{ text: 'bez zmiany metryka stałaby w miejscu' }, { text: 'lekcja 11.4' }] },
    { header: 'losowa grupa porównawcza w tym samym czasie', cells: [{ text: 'przydział do grup był naprawdę losowy' }, { text: 'lekcja 11.3' }] },
    { header: 'linia „przed” przedłużona z rytmem', cells: [{ text: 'trend i rytm tygodniowy trwałyby dalej' }, { text: 'lekcja 11.7' }] },
    { header: 'inna strefa bez zmiany w tych samych dniach', cells: [{ text: 'strefa bez zmiany zachowywałaby się tak samo' }, { text: 'lekcja 11.8' }] },
    { header: 'mieszanka innych stref', cells: [{ text: 'mieszanka dobrana przed zmianą pasowałaby też po niej' }, { text: 'lekcja 11.9' }] },
    { header: 'chwila tuż przed progiem', cells: [{ text: 'tuż przed i tuż po różni tylko zmiana' }, { text: 'lekcja 11.10' }] },
    { header: '„po” przeliczone na skład „przed”', cells: [{ text: 'różnica składu to jedyna inna różnica' }, { text: 'lekcja 11.11' }] },
    { header: 'te same jednostki zmierzone przed zmianą', cells: [{ text: 'jednostki same z siebie by się nie zmieniły' }, { text: 'lekcja 11.13' }] },
  ],
};
const BASE: Look = { cam: CAM_FRONT, zBack: 2, backOp: 0, backPostOp: 0, rungOp: 0, frontMeanOp: 0, backMeanOp: 0, subs: SUBS_OFF, band: null, overlay: null, caption: '' };
const CAP_SIM = 'Tylny pas po wdrożeniu: tylko w symulacji.';
function lookOf(p: number): Look {
  const two = { ...BASE, cam: CAM_OBLIQUE, zBack: -2, backOp: 1, backPostOp: 1 };
  switch (p) {
    case 0: return { ...BASE, caption: 'Przedni pas: dzień po dniu średni czas klatki w Arenie. Widać jeden świat, jak w prawdziwych danych.' };
    case 1: return { ...BASE, frontMeanOp: 1, caption: 'Niebieska linia: średnia przed wdrożeniem. Pomarańczowa: średnia po.' };
    case 2: return { ...two, rungOp: 1, caption: `Szczeble łączą ten sam dzień w dwóch światach. ${CAP_SIM}` };
    case 3: return { ...BASE, zBack: -2, caption: 'W prawdziwych danych tylnego pasu po wdrożeniu nie ma. Zostaje jeden świat.' };
    case 4: return { ...two, backMeanOp: 1, caption: `Średnie na tylnym pasie: świat bez zmiany też się obniżył. ${CAP_SIM}` };
    case 5: return { ...two, subs: subs([0.55, 0.55, 1]), band: { ...BAND, opacity: 1 }, overlay: subsTable(), caption: `Przerywane linie w kolorze akcentu: trzy zastępstwa świata bez zmiany. ${CAP_SIM}` };
    case 6: return { ...lookOf(5), overlay: MAP };
    default: return { ...two, subs: subs([0, 0, 1], [0, 0, 1]), band: { ...BAND, opacity: 1 }, overlay: subsTable(), caption: `Najlepsze z trzech zastępstw: przedłużona linia z rytmem i pas jej niepewności. ${CAP_SIM}` };
  }
}
const NAMES = {
  front: 'świat, który się wydarzył', back: 'świat bez zmiany (po wdrożeniu: tylko w symulacji)',
  frontMeans: [`średnia przed ${ms(PRE)}`, `średnia po ${ms(POST)}`] as [string, string],
  backMeans: [`średnia przed ${ms(PRE)}`, `bez buildu ${ms(CFP)}`] as [string, string],
};
const DATA = { observed: OBSERVED, noChange: NO_CHANGE, deploy: DEPLOY, n: DAYS, domain: LESSON_DOMAIN };
const sceneOf = (look: Look): SceneSpec => worldScene(DATA, look, NAMES);
const VIEWS = new Map<number, SceneSpec>();
const view = (s: State): SceneSpec => { let v = VIEWS.get(s.phase); if (!v) { v = sceneOf(lookOf(s.phase)); VIEWS.set(s.phase, v); } return v; };
const setup = (_env: Env): State => ({ phase: 0, day: null });
const STREAM_DAY = 7;

/** Klatka przejścia między dwoma wyglądami (liczby jako mieszanka, kamera przejazdem). */
function mix(a: Look, b: Look, p: number, extra: Partial<Look> = {}): Look {
  return {
    ...b, cam: lerpCamera(a.cam, b.cam, p), zBack: lerp(a.zBack, b.zBack, p), backOp: lerp(a.backOp, b.backOp, p), backPostOp: lerp(a.backPostOp, b.backPostOp, p),
    rungOp: lerp(a.rungOp, b.rungOp, p), frontMeanOp: lerp(a.frontMeanOp, b.frontMeanOp, p), backMeanOp: lerp(a.backMeanOp, b.backMeanOp, p), caption: a.caption, ...extra,
  };
}
const animated = (frame: (t: number) => Look) => (prev: State, next: State, t: number): SceneSpec =>
  (t <= 0 ? view(prev) : t >= 1 ? view(next) : sceneOf(frame(t)));

// ── wzory ──
const term = (label: string, v: number, tag?: string) => ({ label, value: v, text: f2(v), tag });
const naiveFormula = (): LiveFormula => ({ result: term('efekt według raportu', NAIVE, 'raport'), expr: [term('średnia po', POST, 'po'), '−', term('średnia przed', PRE, 'przed')] });
const trueFormula = (): LiveFormula => ({ result: term('efekt przyczynowy (średnio)', TRUE, 'efekt'), expr: [term('średnia po w świecie, który się wydarzył', POST, 'po'), '−', term('średnia po w świecie bez zmiany', CFP, 'swiat')] });
const dayFormula = (): LiveFormula => ({
  result: { label: `efekt dnia ${DEPLOY}`, value: DAY_EFFECT, text: fmtNum(DAY_EFFECT, 1), tag: 'efekt' },
  expr: [{ label: `dzień ${DEPLOY} w świecie, który się wydarzył`, value: OBSERVED[DEPLOY], text: fmtFixed(OBSERVED[DEPLOY], 1), tag: 'po' }, '−', { label: `dzień ${DEPLOY} w świecie bez zmiany`, value: NO_CHANGE[DEPLOY], text: fmtFixed(NO_CHANGE[DEPLOY], 1), tag: 'swiat' }],
});
const driftFormula = (): LiveFormula => ({ result: term('zmiana świata bez zmiany', DRIFT, 'swiat'), expr: [term('średnia po bez buildu', CFP, 'swiat'), '−', term('średnia przed', PRE, 'przed')] });
const splitFormula = (): LiveFormula => ({
  result: term('efekt według raportu', NAIVE, 'raport'),
  expr: [term('efekt przyczynowy', TRUE, 'efekt'), '+', { label: 'zmiana, która i tak by zaszła', value: DRIFT, text: `(${f2(DRIFT)})`, tag: 'swiat' }],
});
const subFormula = (id: SubId): LiveFormula => {
  const s = substitute(id);
  const obsLabel = id === 'tydzien' ? 'średnia pierwszego tygodnia po' : 'średnia po';
  const t = (label: string, v: number, tag?: string) => ({ label, value: v, text: fmtFixed(v, s.digits), tag });
  return { result: t(`efekt z zastępstwa: ${SUB_NAMES[id]}`, s.effect, 'zastepstwo'), expr: [t(obsLabel, s.observed, 'po'), '−', t(SUB_NAMES[id], s.stand, 'zastepstwo')] };
};

export const PREDICT_ERR = '11.2-p-pomylka';
const predictError: PredictTask = {
  kind: 'predykcja', id: PREDICT_ERR, title: 'o ile pomylił się raport',
  prompt: `Raport zastąpił świat bez zmiany średnią sprzed wdrożenia (${ms(PRE)}). **O ile pomylił się względem prawdziwego efektu ${ms(TRUE)}?** Wpisz: efekt według raportu − prawdziwy efekt (ujemna liczba = raport przesadza z poprawą).`,
  input: { type: 'number', min: -2, max: 2, step: 0.01, unit: 'ms', format: (v) => `${fmtSigned(v, 2)} ms` },
  hints: [
    'Czy tylny pas po wdrożeniu leży na wysokości średniej sprzed wdrożenia?',
    `Pomyłka raportu = efekt według raportu − prawdziwy efekt; efekt według raportu policzyliśmy w kroku ${stepNo('raport')}.`,
    `pomyłka = ${f2(NAIVE)} − (${f2(TRUE)}) = ${f2(REPORT_ERROR)} ms`,
  ],
  explanation: 'Raport przyjął, że bez buildu Arena stałaby w miejscu. Tymczasem świat bez zmiany sam się obniżył, a raport dopisał to obniżenie buildowi.',
  reveal: (answer) => {
    const g = Number(answer), verdict = errorVerdict(g);
    const comment = verdict === 'trafione'
      ? 'Tak: świat bez zmiany sam się przesunął w dół i raport doliczył to buildowi.'
      : Math.abs(g) < 0.15
        ? 'Zero zakłada, że okres przed to świat bez zmiany. Ale tylny pas po wdrożeniu leży niżej niż średnia sprzed wdrożenia: świat bez zmiany sam się porusza.'
        : Math.abs(g + REPORT_ERROR) <= 0.1
          ? 'Wielkość dobra, kierunek odwrotny. Raport pokazał większą poprawę niż prawdziwa, więc różnica raport − prawda jest ujemna.'
          : 'Porównaj tylny pas po wdrożeniu ze średnią sprzed wdrożenia: o tyle przesunął się świat bez zmiany.';
    return { truthText: `${fmtSigned(REPORT_ERROR, 2)} ms`, verdict, comment };
  },
  samples: { correct: REPORT_ERROR, wrong: 0 },
};

const steps: Array<Step<State>> = [
  {
    id: 'raport', title: 'Raport zespołu',
    what: `Przedni pas to dzienny średni czas klatki w Arenie: dni ${days(0, LAST)}, build ${BUILD} od dnia ${DEPLOY}. Średnia dni ${days(0, DEPLOY - 1)} wynosi ${ms(PRE)}, dni ${days(DEPLOY, LAST)}: ${ms(POST)}. Raport liczy: efekt = średnia po − średnia przed = ${f2(POST)} − ${f2(PRE)} = ${f2(NAIVE)} ms.`,
    why: 'To typowe porównanie przed/po. Zanim je ocenimy, trzeba ustalić, co ono naprawdę mierzy: z czym porównano dni po wdrożeniu.',
    formulas: () => [naiveFormula()],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'dwa-swiaty', title: 'Dwa światy',
    what: `Kamera obraca się, a za przednim pasem wyjeżdża drugi: ta sama Arena w tych samych dniach, ale bez buildu. W symulacji znamy oba. Dni ${days(DEPLOY, LAST)} w świecie bez buildu mają średnio ${ms(CFP)}. Dzień ${DEPLOY}: ${fmtFixed(OBSERVED[DEPLOY], 1)} − ${fmtFixed(NO_CHANGE[DEPLOY], 1)} = ${fmtNum(DAY_EFFECT, 1)} ms; średnio ${f2(POST)} − ${f2(CFP)} = ${f2(TRUE)} ms. Ta różnica to [[efekt przyczynowy]] (causal effect), a tylny pas to [[świat bez zmiany]] (counterfactual; inaczej kontrfakt).`,
    why: 'Efekt to różnica między dwoma światami w tych samych dniach, a nie między dwoma okresami. Szczeble między pasami mają w każdym dniu tę samą długość, bo build zmienił każdy dzień o tyle samo.',
    formulas: () => [dayFormula(), trueFormula()],
    apply: (s) => ({ ...s, phase: 2 }),
    animate: {
      duration: 2.5, lead: 'Obracamy kamerę i wysuwamy w głąb drugi świat.',
      frame: animated((t) => mix(lookOf(1), lookOf(2), ease(phase(t, 0, 0.75)), { rungOp: ease(phase(t, 0.7, 1)), frontMeanOp: 1 - ease(phase(t, 0, 0.3)) })),
    },
  },
  {
    id: 'nie-widac', title: 'Którego świata nie widać',
    what: (s) => `Tylny pas gaśnie, kamera wraca na wprost. W prawdziwej Arenie dni ${days(DEPLOY, LAST)} zdarzyły się tylko raz: z buildem. To [[podstawowy problem wnioskowania przyczynowego]] (fundamental problem of causal inference): dla tego samego dnia i tej samej sesji widzimy tylko jeden z dwóch wyników. Weźmy wylosowany dzień ${s.day ?? DEPLOY}: w danych jest ${fmtFixed(OBSERVED[s.day ?? DEPLOY], 1)} ms z buildem; ${fmtFixed(NO_CHANGE[s.day ?? DEPLOY], 1)} ms bez buildu zna tylko symulacja.`,
    why: 'Każda analiza przyczynowa musi świat bez zmiany czymś zastąpić. Pytanie tylko: czym i jak dobrze.',
    apply: (s, env) => ({ ...s, phase: 3, day: env.rng(STREAM_DAY).int(DEPLOY, LAST) }),
    animate: {
      duration: 2, lead: 'Gasimy tylny pas i wracamy do widoku z przodu.',
      frame: animated((t) => mix(lookOf(2), lookOf(3), ease(t), { rungOp: 1 - ease(phase(t, 0, 0.4)), backPostOp: 1 - ease(phase(t, 0, 0.5)), backOp: 1 - ease(phase(t, 0.3, 0.9)) })),
    },
  },
  {
    id: 'porusza', title: 'Świat bez zmiany też się porusza', predict: predictError,
    what: `Wracamy do symulacji. Na tylnym pasie średnia spada: zmiana świata bez zmiany = średnia po bez buildu − średnia przed = ${f2(CFP)} − ${f2(PRE)} = ${f2(DRIFT)} ms. Raport składa się z dwóch części: efekt według raportu = efekt przyczynowy + zmiana, która i tak by zaszła = ${f2(TRUE)} − ${f2(-DRIFT)} = ${f2(NAIVE)} ms. Źródło przesunięcia: powolny [[trend]]. Środki okresów dzieli ${fmtCount(MID_GAP, 'dzień', 'dni', 'dni')}, więc ${fmtNum(TRUE_TREND, 2)} × ${fmtInt(MID_GAP)} = ${f2(TREND_PART)} ms; resztę dokłada szum.`,
    why: 'Naiwne przed/po myli efekt z tym, co działo się „i tak”. Pełną listę takich zjawisk da lekcja 11.4.',
    formulas: () => [driftFormula(), splitFormula()],
    apply: (s) => ({ ...s, phase: 4 }),
    animate: { duration: 1.8, lead: 'Wracamy do widoku z ukosa i rysujemy średnie na tylnym pasie.', frame: animated((t) => { const late = ease(phase(t, 0.7, 1)); return mix(lookOf(3), lookOf(4), ease(t), { backOp: late, backPostOp: late, backMeanOp: late }); }) },
  },
  {
    id: 'zastepstwa', title: 'Trzy zastępstwa',
    what: (() => {
      const [a, b, c] = SUB_ORDER.map(substitute);
      return `Na tylnym pasie rysujemy po kolei trzy linie zastępcze. (a) Średnia sprzed wdrożenia: ${f2(a.observed)} − ${f2(a.stand)} = ${f2(a.effect)} ms, pomyłka ${fmtSigned(a.error, 2)}. (b) Ostatni tydzień przed kontra pierwszy po: ${fmtFixed(b.observed, b.digits)} − ${fmtFixed(b.stand, b.digits)} = ${fmtFixed(b.effect, b.digits)} ms, czyli ok. ${f2(b.effect)} ms, pomyłka ${fmtSigned(b.error, 2)} (prawdziwy efekt w tym tygodniu też ${f2(TRUE)}). (c) Linia „przed” przedłużona z rytmem tygodniowym (przerwany szereg czasowy, lekcja 11.7): świat bez zmiany średnio ${ms(c.stand)}, efekt ${f2(c.observed)} − ${f2(c.stand)} = ${f2(c.effect)} ms, pomyłka ${fmtSigned(c.error, 2)}. Jeszcze inne zastępstwo to [[grupa porównawcza]] (comparison group): jednostki, których zmiana nie objęła, a które pokazują, co działo się „i tak”.`;
    })(),
    why: 'Każda metoda tej części to inny sposób odtworzenia niewidocznego pasa. Lepsza metoda to lepsze zastępstwo. Pas wokół przedłużonej linii przypomina, że to szacunek: jego szerokość policzy lekcja 11.7.',
    formulas: () => SUB_ORDER.map(subFormula),
    apply: (s) => ({ ...s, phase: 5 }),
    animate: {
      duration: 4, lead: 'Rysujemy po kolei trzy linie zastępcze.',
      frame: animated((t) => {
        const r = [phase(t, 0, 0.3), phase(t, 0.33, 0.63), phase(t, 0.66, 0.96)];
        const ops = r.map((x, i) => (x <= 0 ? 0 : i < 2 ? lerp(1, 0.55, phase(t, 0.33 * (i + 1), 0.33 * (i + 1) + 0.1)) : 1));
        return { ...lookOf(4), backMeanOp: 1 - ease(phase(t, 0, 0.2)), subs: subs(ops, r), band: { ...BAND, opacity: ease(phase(t, 0.9, 1)) } };
      }),
    },
  },
  {
    id: 'mapa', title: 'Mapa części 11',
    what: 'Tabela zbiera wszystkie zastępstwa świata bez zmiany z tej części i lekcje, które je liczą. Każde ma swoje założenie, którego nie da się w pełni sprawdzić, na przykład „trend dalej by trwał” albo „strefa bez zmiany zachowywałaby się tak samo”.',
    why: 'Od tej chwili pytanie „jaka metoda?” brzmi: czym zastępuję świat bez zmiany i co musi być prawdą, żeby zastępstwo było dobre?',
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `Raport porównał „po” ze średnią sprzed wdrożenia, czyli założył, że bez buildu Arena miałaby dalej ${ms(PRE)}. Tymczasem świat bez zmiany sam się przesunął o ${ms(DRIFT)}, więc prawdziwy efekt to ${ms(TRUE)}, a nie ${ms(NAIVE)}. W prawdziwych danych świata bez zmiany nie zobaczymy: trzeba go zastąpić. Tu najlepiej wypada przedłużona linia z rytmem (${ms(substitute('linia').effect)}), którą lekcja 11.7 policzy z przedziałem.`,
    why: `Uczciwy raport mówi, z czym porównał: „w porównaniu z przedłużoną linią z rytmem build skrócił klatkę o ${ms(-substitute('linia').effect)}”. Na scenie zostaje ta linia z pasem niepewności i, tylko dla porównania, prawda z symulacji.`,
    formulas: () => [subFormula('linia'), trueFormula()],
    apply: (s) => ({ ...s, phase: 7 }),
  },
];

const lesson: Lesson<State> = {
  id: '11.2', title: `Ile dał build ${BUILD} — w porównaniu z czym?`, part: 11, level: 'rdzeń', requires: ['11.1'], defaultSeed: DEFAULT_SEED_X,
  question: `Build ${BUILD} wszedł do Areny w poniedziałek, dnia ${DEPLOY}. Przez ${fmtCount(PRE_WEEKS, 'tydzień', 'tygodnie', 'tygodni')} przed wdrożeniem średni dzienny czas klatki wynosił ${ms(PRE)}, przez ${fmtCount(POST_WEEKS, 'tydzień', 'tygodnie', 'tygodni')} po: ${ms(POST)}. Zespół raportuje: „build skrócił klatkę o ${ms(-NAIVE)}”. Z czym właściwie porównał wynik po wdrożeniu i co należałoby z czym porównać?`,
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

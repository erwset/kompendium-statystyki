import { ease, lerp, mixBlocks } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  CUTOFF, DEFAULT_SEED_X, D_MAX, D_SE, EMAIL_DAYS, EMAIL_LEAVE, EMAIL_STAY, EXPORT_DELAY, K, P6, P6_MAX, P6_SE, P6_WINNER, TEST_SIZE, TIME_SPLIT_DAY,
  VARIANTS, WEEKS, WEEK_SD, WINDOW_DAYS, BOUND_PLAYERS, BASE, boundAuc, makeRun, reportSettings, round, shown, type Run, type SplitKind,
} from './model';
import { type Bars, type EmailBar, EMAIL_TO, SPLIT_PLAYER, fa, featureBars, gridBlocks, sceneOf } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  bound: number;
  report: Run | null; noEmail: Run | null; gapLeak: Run | null; grouped: Run | null; temporal: Run | null;
}
const R = (x: number): number => round(x, 3);

const setup = (_env: Env): State => ({ phase: 0, bound: R(boundAuc()), report: null, noEmail: null, gapLeak: null, grouped: null, temporal: null });

function barsOf(s: State): Bars | null {
  const r = s.phase >= 5 ? s.temporal : s.phase === 4 ? s.grouped : s.phase >= 2 ? s.noEmail : s.report;
  if (!r) return null;
  return { test: s.phase >= 6 ? r.test : shown(r), deploy: r.deploy, bound: s.bound };
}
const splitOf = (phase: number): SplitKind => (phase >= 5 ? 'czas' : phase === 4 ? 'gracze' : 'wiersze');
const emailOf = (phase: number): EmailBar => (phase >= 2 ? 'wylaczony' : 'opis');
const CAPTIONS = [
  'Model z raportu: oś czasu cech u góry, schemat podziału danych po lewej.',
  'Słupki: AUC na teście (jak w raporcie) i po wdrożeniu. Przerywana linia: granica możliwości.',
  'Cecha „e-mail” sięga za dzień odcięcia — wyłączamy ją.',
  'Okno cechy „dni bez sesji” kończy się w dniu eksportu, po odcięciu.',
  `Wszystkie tygodnie gracza ${fmtInt(SPLIT_PLAYER)} są teraz po jednej stronie.`,
  'Uczymy na wcześniejszych graczach, oceniamy na późniejszych.',
  'Słupek testu bez przewagi zwycięzcy: jeden pomiar.',
  'Uczciwa ocena: test zgadza się z wdrożeniem.',
  'Uczciwa ocena: test zgadza się z wdrożeniem.',
];
function view(s: State): SceneSpec {
  return sceneOf({ features: featureBars(emailOf(s.phase), s.phase >= 3 ? EXPORT_DELAY : null), split: splitOf(s.phase), bars: barsOf(s), bound: s.bound, caption: CAPTIONS[s.phase] });
}

const term = (label: string, value: number, tag?: string): LiveFormula['result'] => ({ label, value, text: fa(value), ...(tag ? { tag } : {}) });
const diffFormula = (label: string, a: [string, number, string?], b: [string, number, string?]): LiveFormula => ({
  result: term(label, R(a[1] - b[1])), expr: [term(a[0], a[1], a[2]), '−', term(b[0], b[1], b[2])],
});
const gapText = (run: Run): string => `${fa(shown(run))} na teście i ${fa(run.deploy)} po wdrożeniu`;
const moveVerb = (from: number, to: number): string => (to < from ? 'spada' : to > from ? 'rośnie' : 'stoi');

// ── predykcje ──
export const PREDICT_FEATURE = '14.16-p-cecha', PREDICT_WINNER = '14.16-p-zwyciezca';
const predictFeature: PredictTask = {
  kind: 'predykcja', id: PREDICT_FEATURE, title: 'która cecha przecieka',
  prompt: `Dzień odcięcia to dzień ${fmtInt(CUTOFF)}, dane wyeksportowano ${fmtCount(EXPORT_DELAY, 'dzień', 'dni', 'dni')} później. **Która z cech przecieka?**`,
  input: { type: 'choice', options: [
    { id: 'a', text: `średnia długość sesji z ostatnich ${fmtInt(WINDOW_DAYS)} dni przed dniem odcięcia` },
    { id: 'b', text: 'liczba dni bez sesji policzona w dniu eksportu danych' },
    { id: 'c', text: 'sprzęt gracza (słaby, średni, mocny)' },
  ] },
  hints: ['Dla każdej cechy zapytaj, kiedy kończy się okno, z którego ją liczono.', 'Długość okna nie ma znaczenia — liczy się jego koniec względem dnia odcięcia.', 'Dzień eksportu leży po dniu odcięcia, więc cecha liczona w dniu eksportu widzi dni, których model w chwili decyzji nie zna.'],
  explanation: 'Przecieka cecha, której okno kończy się po chwili decyzji: dni bez sesji liczone w dniu eksportu.',
  reveal: (answer) => {
    const ok = answer === 'b';
    return { truthText: 'liczba dni bez sesji w dniu eksportu', verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? `Tak. Odchodzący po odcięciu już nie grają, więc w dniu eksportu każdy z nich ma co najmniej ${fmtCount(EXPORT_DELAY, 'dzień', 'dni', 'dni')} bez sesji.`
        : answer === 'a' ? `Kusi, bo ${fmtInt(WINDOW_DAYS)} dni to długo. Ale to okno kończy się przed dniem odcięcia — ta liczba istnieje w chwili decyzji.`
        : 'Sprzęt jest znany od pierwszej sesji, długo przed decyzją. Przecieka cecha, której okno sięga za dzień odcięcia.' };
  },
  samples: { correct: 'b', wrong: 'a' },
};
/** Składnik „po czasie” nazwany od kierunku (wartość zawsze ≥ 0). */
export function timeShiftLabel(diff: number): string {
  return diff > 0 ? 'wzrost przy podziale po czasie' : diff < 0 ? 'spadek przy podziale po czasie' : 'zmiana przy podziale po czasie';
}
/** Zdanie o podziale po czasie; diff = AUC po czasie − AUC po graczach (z pokazanych liczb). */
export function timeShiftText(diff: number): string {
  if (diff > 0) return `Podział po czasie podniósł wynik o ${fa(diff)}.`;
  if (diff < 0) return `Podział po czasie obniżył wynik o ${fa(-diff)}.`;
  return 'Podział po czasie nie zmienił wyniku.';
}
export function winnerVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - P6_WINNER);
  if (d <= 0.01) return 'trafione';
  if (Math.abs(g - P6.auc) < d) return 'daleko';   // „wszystkie są takie same” nigdy nie jest „blisko”
  return d <= 0.025 ? 'blisko' : 'daleko';
}
const p6 = { auc: fmtFixed(P6.auc, 2), se: fmtFixed(P6_SE, D_SE), max: fmtFixed(P6_MAX, D_MAX) };
const predictWinner: PredictTask = {
  kind: 'predykcja', id: PREDICT_WINNER, title: 'AUC zwycięzcy',
  prompt: `Masz ${fmtInt(P6.variants)} wariantów modelu o tym samym prawdziwym AUC ${p6.auc}. Test liczy ${fmtInt(P6.testSize)} graczy (${fmtInt(P6.leavers)} odchodzi). Wybierasz wariant z najwyższym AUC na teście. Załóż, że szum wyniku każdego wariantu jest niezależny od szumu pozostałych. **Jakie AUC zobaczysz u zwycięzcy?**`,
  input: { type: 'slider', min: 0.6, max: 0.85, step: 0.005, format: (v) => fmtFixed(v, 3) },
  hints: ['Każdy wynik na teście to prawdziwe AUC plus szum. Zwycięzca wygrał także w szumie.',
    `Błąd standardowy AUC przy tym teście wynosi ok. ${p6.se}, a średnie maksimum z ${fmtInt(P6.variants)} losowań ze standardowego dzwonu to ${p6.max}.`,
    `AUC zwycięzcy = ${p6.auc} + ${p6.max} × ${p6.se} = ${fa(P6_WINNER)}`],
  explanation: `Zwycięzca jest średnio o ${p6.max} błędu standardowego lepszy, niż jest naprawdę — bo wybraliśmy go po teście. To rachunek dla niezależnych wyników; gdy warianty ocenia ten sam zbiór testowy, ich wyniki są ze sobą powiązane (ci sami gracze), więc przewaga jest mniejsza, ale nadal dodatnia i rośnie z liczbą wariantów.`,
  reveal: (answer) => {
    const verdict = winnerVerdict(Number(answer));
    return { truthText: `ok. ${fa(P6_WINNER)} (${p6.auc} + ${p6.max} × ${p6.se})`, verdict,
      comment: verdict === 'trafione' ? 'Tak: wszystkie warianty są równie dobre, ale zwycięzca miał najwięcej szczęścia w szumie testu.'
        : Math.abs(Number(answer) - P6.auc) < 0.01 ? 'Prawdziwe AUC jest równe, ale wynik na teście ma szum, a wybieramy najwyższy wynik — razem z największym szumem.'
        : 'Przesunięcie zwycięzcy = średnie maksimum z liczby wariantów × błąd standardowy AUC.' };
  },
  samples: { correct: 0.735, wrong: P6.auc },
};

const steps: Array<Step<State>> = [
  { id: 'raport', title: 'Raport i rzeczywistość',
    what: (s) => `Model z raportu to „sąsiedzi”: szansa odejścia gracza = odsetek odchodzących wśród ${fmtInt(K)} najbardziej podobnych wierszy danych uczących. W raporcie (najlepszy z ${fmtInt(VARIANTS)} wariantów) ma AUC ${gapText(s.report!)}. Przerywana linia to granica możliwości: AUC samej prawdziwej szansy odejścia, ${fa(s.bound)} (policzone na ${fmtInt(BOUND_PLAYERS)} graczach).`,
    why: (s) => `Żaden model nie przewidzi odejść lepiej niż prawdziwa szansa — resztę rozstrzyga przypadek. Wynik z raportu leży nad granicą o ${fa(shown(s.report!))} − ${fa(s.bound)} = ${fa(R(shown(s.report!) - s.bound))}. To sygnał, że w teście była informacja, której po wdrożeniu nie będzie.`,
    formulas: (s) => [diffFormula('różnica', ['AUC na teście', shown(s.report!), 'test'], ['AUC po wdrożeniu', s.report!.deploy, 'wdrozenie'])],
    apply: (s, env) => ({ ...s, phase: 1, report: makeRun(env, reportSettings) }) },
  { id: 'email', title: 'Cecha z przyszłości',
    what: (s) => `E-mail „Wróć do Stacji” wychodzi po ${fmtCount(EMAIL_DAYS, 'dniu', 'dniach', 'dniach')} bez sesji, czyli już po dniu decyzji. Dostaje go ${fmtPct(EMAIL_LEAVE)} odchodzących i ${fmtPct(EMAIL_STAY)} zostających. Wyłączamy tę cechę: AUC na teście ${moveVerb(shown(s.report!), shown(s.noEmail!))} z ${fa(shown(s.report!))} do ${fa(shown(s.noEmail!))}, a po wdrożeniu ${moveVerb(s.report!.deploy, s.noEmail!.deploy)} z ${fa(s.report!.deploy)} do ${fa(s.noEmail!.deploy)}. Informacja z przyszłości w danych to [[przeciek danych]] (data leakage), a taka cecha to [[cecha z przyszłości]] (look-ahead feature).`,
    why: 'Pytanie kontrolne dla każdej cechy: „czy w chwili decyzji ta liczba już istnieje?”. W dniu decyzji e-maila nie dostał jeszcze nikt, więc po wdrożeniu ta cecha nic nie mówi — a model na niej polegał.',
    formulas: (s) => [diffFormula('spadek na teście', ['AUC z e-mailem', shown(s.report!), 'test'], ['AUC bez e-maila', shown(s.noEmail!), 'test'])],
    apply: (s, env) => ({ ...s, phase: 2, noEmail: makeRun(env, BASE) }),
    animate: { duration: 1.6, lead: 'Sprawdzamy, z jakich dni naprawdę pochodzi cecha „e-mail”.',
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const p = ease(t), a = barsOf(prev), b = barsOf(next)!;
        const bars = a ? { test: lerp(a.test, b.test, p), deploy: lerp(a.deploy, b.deploy, p), bound: b.bound } : b;
        return sceneOf({ features: featureBars('wyciek', null, lerp(CUTOFF, EMAIL_TO, Math.min(1, p * 1.6)), lerp(1, 0.4, p)), split: 'wiersze', bars, bound: next.bound, caption: CAPTIONS[2] });
      } } },
  { id: 'ktora', title: 'Zgadnij, zanim klikniesz', predict: predictFeature,
    what: (s) => `Na osi czasu pojawia się belka cechy „dni bez sesji w dniu eksportu”. Dane wyeksportowano ${fmtCount(EXPORT_DELAY, 'dzień', 'dni', 'dni')} po odcięciu, więc okno tej cechy kończy się w dniu ${fmtInt(CUTOFF + EXPORT_DELAY)} — za linią odcięcia. Odchodzący po odcięciu już nie grają, więc każdy z nich ma co najmniej ${fmtCount(EXPORT_DELAY, 'dzień', 'dni', 'dni')} bez sesji. Z tą cechą (bez e-maila) model miałby AUC ${gapText(s.gapLeak!)}.`,
    why: `Przeciek często siedzi nie w nazwie cechy, tylko w dacie, kiedy ją policzono. Średnia z ${fmtInt(WINDOW_DAYS)} dni przed odcięciem kończy się przed decyzją, więc jest w porządku, choć okno jest długie.`,
    apply: (s, env) => ({ ...s, phase: 3, gapLeak: makeRun(env, { ...BASE, gap: true }) }) },
  { id: 'gracze', title: 'Ten sam gracz po obu stronach',
    what: (s) => `Tabela ma ${fmtCount(WEEKS, 'wiersz', 'wiersze', 'wierszy')} na gracza (gracz × tydzień). Przy podziale po wierszach z każdego gracza testowego jeden tydzień trafiał do testu, a ${fmtInt(WEEKS - 1)} pozostałe — do nauki (na schemacie gracz ${fmtInt(SPLIT_PLAYER)}). Tygodnie jednego gracza różnią się mało (minuty sesji i Areny wahają się z tygodnia na tydzień typowo o ok. ${fmtPct(WEEK_SD)}), więc „sąsiedzi” znajdują w nauce jego własne wiersze i rozpoznają gracza zamiast wzorca. Teraz wszystkie wiersze gracza idą na jedną stronę: to [[podział po graczach]] (grouped split). AUC na teście ${moveVerb(shown(s.noEmail!), shown(s.grouped!))} z ${fa(shown(s.noEmail!))} do ${fa(shown(s.grouped!))}.`,
    why: 'Dane testowe mają udawać nowych graczy. Jeśli gracz był w nauce, test jest łatwiejszy od wdrożenia — a po wdrożeniu każdy gracz jest dla modelu nowy.',
    formulas: (s) => [diffFormula('przewaga podziału po wierszach', ['AUC po wierszach', shown(s.noEmail!), 'test'], ['AUC po graczach', shown(s.grouped!), 'test'])],
    apply: (s, env) => ({ ...s, phase: 4, grouped: makeRun(env, { ...BASE, split: 'gracze' }) }),
    animate: { duration: 1.6, lead: `Przenosimy wszystkie tygodnie gracza ${fmtInt(SPLIT_PLAYER)} na jedną stronę.`,
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const p = ease(t), a = barsOf(prev)!, b = barsOf(next)!;
        return sceneOf({ features: featureBars('wylaczony', EXPORT_DELAY), split: 'gracze', blocks: mixBlocks(gridBlocks('wiersze'), gridBlocks('gracze'), p),
          bars: { test: lerp(a.test, b.test, p), deploy: lerp(a.deploy, b.deploy, p), bound: b.bound }, bound: next.bound, caption: CAPTIONS[4] });
      } } },
  { id: 'czas', title: 'Podział po czasie',
    what: (s) => `Uczymy na graczach, którzy przyszli w dniach 0–${fmtInt(TIME_SPLIT_DAY - 1)}, a oceniamy na tych z dni ${fmtInt(TIME_SPLIT_DAY)}–${fmtInt(CUTOFF)} (${fmtCount(s.temporal!.nTest, 'gracz', 'graczy', 'graczy')}). Test leży później niż nauka, tak jak wdrożenie: to [[podział po czasie]] (temporal split). Każdy gracz jest przy tym w całości po jednej stronie. AUC na teście: ${fa(shown(s.temporal!))} (po graczach było ${fa(shown(s.grouped!))}).`,
    why: 'Model zawsze przewiduje przyszłość, więc ocena też powinna. W naszym świecie reguły odejść się nie zmieniają, więc wynik różni się od podziału po graczach tylko przypadkiem. W prawdziwej Stacji nowy build albo inna kohorta obniżyłyby wynik testu tak samo jak wynik po wdrożeniu — i właśnie to chcemy zobaczyć przed wdrożeniem.',
    formulas: (s) => [diffFormula('zmiana', ['AUC po czasie', shown(s.temporal!), 'test'], ['AUC po graczach', shown(s.grouped!), 'test'])],
    apply: (s, env) => ({ ...s, phase: 5, temporal: makeRun(env, { ...BASE, split: 'czas' }) }) },
  { id: 'raz', title: 'Test otwierany raz', predict: predictWinner,
    what: (s) => `Rachunek z pytania: przewaga zwycięzcy = średnie maksimum z ${fmtInt(P6.variants)} losowań ze standardowego dzwonu × błąd standardowy AUC = ${p6.max} × ${p6.se} = ${fmtFixed(P6_MAX * P6_SE, 3)}, więc zwycięzca pokazuje ok. ${p6.auc} + ${fmtFixed(P6_MAX * P6_SE, 3)} = ${fa(P6_WINNER)}. Ten rachunek zakłada niezależne wyniki wariantów. Na wspólnym zbiorze testowym wyniki są dodatnio powiązane, więc to górne oszacowanie: prawdziwa przewaga jest mniejsza, ale nadal dodatnia. W naszym raporcie przewagę liczymy tak samo, jak dla testu ${fmtInt(TEST_SIZE)} graczy (warianty nie są tu naprawdę uczone — to pokaz idei): ${fmtFixed(s.temporal!.sel.emax, D_MAX)} × ${fmtFixed(s.temporal!.sel.se, D_SE)} = ${fa(s.temporal!.sel.bonus)}. Warianty wybieramy więc na [[dane walidacyjne|danych walidacyjnych]] (validation data) — osobnej części danych — a test otwieramy raz: AUC ${fa(s.temporal!.test)}.`,
    why: 'Każde spojrzenie na test, po którym coś zmieniamy, zamienia test w dane uczące. To [[ogród rozwidlających się ścieżek]] z lekcji 7.9 w wersji modeli: wybór też jest dopasowaniem, tyle że do szumu testu.',
    formulas: (s) => [{ result: term('przewaga zwycięzcy', s.temporal!.sel.bonus), expr: [{ label: `średnie maksimum z ${fmtInt(VARIANTS)}`, value: s.temporal!.sel.emax, text: fmtFixed(s.temporal!.sel.emax, D_MAX) }, '×', { label: 'błąd standardowy AUC', value: s.temporal!.sel.se, text: fmtFixed(s.temporal!.sel.se, D_SE) }] }],
    apply: (s) => ({ ...s, phase: 6 }) },
  { id: 'uczciwie', title: 'Uczciwa ocena',
    what: (s) => `Cztery kroki po kolei: (1) cechy tylko z danych sprzed dnia odcięcia; (2) podział po graczach i po czasie; (3) wybór wariantu na danych walidacyjnych albo [[walidacja krzyżowa|walidacją krzyżową]] po graczach; (4) jeden pomiar na danych testowych. Wynik: ${fa(s.temporal!.test)} na teście i ${fa(s.temporal!.deploy)} po wdrożeniu.`,
    why: (s) => `Różnica ${fa(Math.abs(R(s.temporal!.test - s.temporal!.deploy)))} to już tylko przypadek: test i nowi gracze to dwie różne próby po kilkuset graczy. Wynik na teście ma przewidywać wynik po wdrożeniu — tylko wtedy jest coś wart.`,
    formulas: (s) => [diffFormula('różnica', ['AUC na teście', s.temporal!.test, 'test'], ['AUC po wdrożeniu', s.temporal!.deploy, 'wdrozenie'])],
    apply: (s) => ({ ...s, phase: 7 }) },
  { id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const [a, b, c, d] = [shown(s.report!), shown(s.noEmail!), shown(s.grouped!), shown(s.temporal!)];
      return `Przeciekły trzy rzeczy. E-mail „Wróć do Stacji” (cecha z przyszłości) dawał największą część: ${fa(a)} − ${fa(b)} = ${fa(R(a - b))}. Wiersze tych samych graczy w obu częściach: ${fa(b)} − ${fa(c)} = ${fa(R(b - c))}. Wybór najlepszego z ${fmtInt(VARIANTS)} wariantów po teście: ${fa(s.temporal!.sel.bonus)}. ${timeShiftText(R(d - c))} Uczciwy model ma AUC ${fa(s.temporal!.test)} na teście i ${fa(s.temporal!.deploy)} po wdrożeniu — test wreszcie przewiduje wdrożenie. Model z raportu dał po wdrożeniu ${fa(s.report!.deploy)}.`;
    },
    why: 'Uczciwa ocena nie poprawia modelu, tylko mówi prawdę o tym, co zobaczymy po wdrożeniu. Przy cechach dostępnych w dniu decyzji granicą jest AUC prawdziwej szansy — wynik wyraźnie wyższy to sygnał przecieku.',
    formulas: (s) => {
      const parts = [R(shown(s.report!) - shown(s.noEmail!)), R(shown(s.noEmail!) - shown(s.grouped!)), R(shown(s.temporal!) - shown(s.grouped!)), s.temporal!.sel.bonus];
      const expr: LiveFormula['expr'] = [term('e-mail', parts[0])];
      // nazwa składnika od kierunku: wzrost po czasie zmniejsza różnicę (−), spadek ją zwiększa (+)
      expr.push('+', term('wiersze', parts[1]), parts[2] > 0 ? '−' : '+', term(timeShiftLabel(parts[2]), Math.abs(parts[2])), '+', term('wybór wariantu', parts[3]));
      return [{ result: term('AUC w raporcie − uczciwe AUC', R(shown(s.report!) - s.temporal!.test)), expr }];
    },
    apply: (s) => ({ ...s, phase: 8 }) },
];

const lesson: Lesson<State> = {
  id: '14.16', title: 'Wysokie AUC na teście, niskie po wdrożeniu — co poszło nie tak?', part: 14, level: 'rdzeń', requires: ['9.13', '14.12'], defaultSeed: DEFAULT_SEED_X,
  question: (_s, env) => {
    const r = makeRun(env, reportSettings);
    return `Model odejść miał na danych testowych [[auc|AUC]] **${fa(shown(r))}**. Po miesiącu działania na nowych graczach wyszło **${fa(r.deploy)}**. W opisie modelu jest m.in. cecha „dostał e-mail ‚Wróć do Stacji’”, tabela z jednym wierszem na gracza i tydzień, podział na dane uczące i testowe „losowo, po wierszach” oraz zdanie „wybraliśmy najlepszy z ${fmtInt(VARIANTS)} wariantów według wyniku na teście”. Gdzie wyciekła informacja, której model w chwili decyzji nie będzie miał — i jak ocenić model uczciwie?`;
  },
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

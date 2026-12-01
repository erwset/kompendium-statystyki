/** Lekcja 13.4 — Katalog typowych błędów. */
import { ease } from '../../engine/anim';
import { DEFAULT_SEED } from '../../engine/env';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Env, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BUILD, BUILD_MS, CATALOG, DROP_PER_HOUR, DROP_PER_SESSION, ERR_PER_SESSION_AFTER, ERR_PER_SESSION_BEFORE, FAMILIES, FAMILY_IDS,
  MIN_PER_HOUR, MIX_MS, NAIVE_MS, NOTE_EVENTS_MLN, RATE_AFTER, RATE_BEFORE, SESSION_MIN_AFTER, SESSION_MIN_BEFORE, SESSION_SHORTER,
  STEP_FAMILIES, STEP_SYMPTOMS, STREAM_PICK, TRAPS_IN_COMPENDIUM, TREND_MS, buildGuessVerdict, leftForBuild, pitfall, round2, stepNo,
  type FamilyId, type StepId,
} from './model';
import { NOTE, NOTE_ERRORS, fallActors, fallRows, mapScene, ms2, noteBand, noteText } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

/** `pick` — przykładowa karta spoza notatki, zaznaczona na scenie ostatniego kroku (jedyna rzecz zależna od ziarna; teksty od niej nie zależą). */
export interface State { phase: number; pick: string }
const PICKABLE = CATALOG.filter((p) => !NOTE.some((n) => n.cards.includes(p.id)));
const setup = (env: Env): State => ({ phase: 0, pick: PICKABLE[env.rng(STREAM_PICK).int(0, PICKABLE.length - 1)].id });
const at = (id: StepId): number => stepNo(id);

/** Zdania notatki znalezione do danej fazy i znalezione w niej. */
function noteFound(phase: number): { found: Set<string>; now: Set<string> } {
  const found = new Set<string>(), now = new Set<string>();
  for (const n of NOTE) if (n.foundAt && at(n.foundAt) <= phase) { found.add(n.id); if (at(n.foundAt) === phase) now.add(n.id); }
  return { found, now };
}
const cardsOf = (ids: Set<string>): Set<string> => new Set(NOTE.filter((n) => ids.has(n.id)).flatMap((n) => [...n.cards]));
const famTable = (id: string, title: string, columns: string[], rows: Array<[string, string]>): OverlaySpec =>
  ({ kind: 'table', id, title, placement: 'bottom', columns, rows: rows.map(([h, c]) => ({ header: h, cells: [{ text: c }] })) });
const ALL = new Set<FamilyId>(FAMILY_IDS);
const familyCards = (ids: readonly string[]): string => fmtList(ids.map((c) => `${pitfall(c).family}: ${pitfall(c).name}`));
const FIX_MIX_LEFT = leftForBuild(true, false);
const ORDER_SPOILS: Record<FamilyId, string> = {
  A: 'każdy przedział i test liczony dalej',
  B: 'każdą liczbę policzoną z tabeli',
  C: 'porównanie i test na złej liczbie',
  D: 'przypisanie przyczyny',
  E: 'pewność wniosku',
  F: 'przedziały i testy oparte na losowaniu',
  G: 'to, co zapamięta czytelnik',
};

function view(s: State): SceneSpec {
  const p = s.phase;
  if (p === at('pytania') || p === at('kolejnosc')) {
    const order = p === at('kolejnosc');
    return mapScene({ accent: ALL }, [famTable('tabela', order ? 'Kolejność sprawdzania: błąd psuje wszystko dalej' : 'Siedem pytań diagnostycznych',
      order ? ['błąd tutaj psuje'] : ['pytanie'], FAMILIES.map((f) => [`${f.id}. ${f.name}`, order ? ORDER_SPOILS[f.id] : f.question]))],
    order ? 'A → B → C → D → E → F → G: od tabeli do zdania.' : 'Nagłówek kolumny to pytanie, które zadajesz każdej analizie.');
  }
  if (p === at('objaw')) {
    const lit = new Set(STEP_SYMPTOMS.flatMap((x) => [...x.matches]));
    return mapScene({ lit, accent: new Set([...lit].map((c) => pitfall(c).family)) },
      [famTable('objawy', 'Objaw zapala karty', ['karty'], STEP_SYMPTOMS.map((x) => [`„${x.text}”`, familyCards(x.matches)]))],
      'Pomarańczowe karty pasują do objawów z tabeli.');
  }
  const fams = (['ab', 'cd', 'efg'] as const).find((id) => at(id) === p);
  if (fams) {
    const { found, now } = noteFound(p), acc = STEP_FAMILIES[fams]!;
    return mapScene({ lit: cardsOf(found), accent: new Set(acc) }, [noteBand(found, now, fmtList(FAMILY_IDS.slice(0, FAMILY_IDS.indexOf(acc[acc.length - 1]) + 1)))],
      'Pomarańczowe karty: błędy znalezione w notatce.');
  }
  if (p === at('suma')) return sumScene(1);
  if (p >= at('odpowiedz')) {
    const { found } = noteFound(p);
    return mapScene({ lit: cardsOf(found), selected: s.pick }, [famTable('odpowiedz', `Notatka: ${fmtCount(NOTE_ERRORS, 'błąd', 'błędy', 'błędów')}`, ['rodzina i karta'],
      NOTE.filter((n) => n.cards.length).map((n) => [n.text, familyCards(n.cards)]))], 'Niebieska karta z obwódką: przykład wyboru w przeglądarce katalogu.');
  }
  return mapScene({}, [], p === 0 ? 'Mapa katalogu: kolumny to rodziny błędów.' : `${fmtCount(CATALOG.length, 'karta', 'karty', 'kart')} w ${fmtCountCase(FAMILIES.length, 'kolumnie', 'kolumnach')}.`);
}
const sumScene = (grow: number): SceneSpec =>
  mapScene({ lit: new Set(['D2', 'D4']) }, [], 'Wodospad z 13.S1: naiwny wynik to suma trzech składników.', fallActors(fallRows(true, false), grow));

// ───────────────────────────── wzory ─────────────────────────────

const t = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });
export function hourFormulas(): LiveFormula[] {
  const row = (lbl: string, per: number, min: number, rate: number): LiveFormula => ({
    result: t(`błędy na godzinę ${lbl}`, rate, fmtFixed(rate, 2)),
    expr: [t('błędy na sesję', per, fmtFixed(per, 2)), '×', t('minuty w godzinie', MIN_PER_HOUR, fmtInt(MIN_PER_HOUR)), '/', t('minuty sesji', min, fmtInt(min))],
  });
  return [
    row('przed', ERR_PER_SESSION_BEFORE, SESSION_MIN_BEFORE, RATE_BEFORE),
    row('po', ERR_PER_SESSION_AFTER, SESSION_MIN_AFTER, RATE_AFTER),
    { result: t('stosunek po do przed', 1 - DROP_PER_HOUR, fmtPct(1 - DROP_PER_HOUR)), expr: [t('błędy na godzinę po', round2(RATE_AFTER), fmtFixed(RATE_AFTER, 2)), '/', t('błędy na godzinę przed', round2(RATE_BEFORE), fmtFixed(RATE_BEFORE, 2))], note: `Spadek na godzinę: ${fmtPct(DROP_PER_HOUR)}; na sesję wychodziło ${fmtPct(DROP_PER_SESSION)}, bo sesje się skróciły.` },
  ];
}
export function sumFormulas(): LiveFormula[] {
  return [
    { result: t('naiwny wynik przed/po', NAIVE_MS, fmtFixed(NAIVE_MS, 2), 'naiwnie'), expr: [t('składnik trendu', TREND_MS, `(${fmtFixed(TREND_MS, 2)})`, 'trend'), '+', t('składnik składu', MIX_MS, `(${fmtFixed(MIX_MS, 2)})`, 'sklad'), '+', t('składnik buildu', BUILD_MS, `(${fmtFixed(BUILD_MS, 2)})`, 'build')] },
    { result: t('przypisane buildowi po samej poprawce składu', FIX_MIX_LEFT, fmtFixed(FIX_MIX_LEFT, 2), 'zostaje'), expr: [t('naiwny wynik', NAIVE_MS, fmtFixed(NAIVE_MS, 2), 'naiwnie'), '+', t('poprawka składu', -MIX_MS, fmtFixed(-MIX_MS, 2), 'sklad')] },
  ];
}

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_FAMILY = '13.4-p-rodzina';
export const PREDICT_BUILD = '13.4-p-build';
const famOptions = FAMILIES.map((f) => ({ id: f.id, text: `${f.id}. ${f.name}` }));
const predictFamily: PredictTask = {
  kind: 'predykcja', id: PREDICT_FAMILY, title: 'do której rodziny należy objaw',
  prompt: 'Objaw: „odsetek graczy, którzy wrócili, jest niższy dla nowego buildu”. **Która rodzina pułapek pasuje najlepiej?**',
  input: { type: 'choice', options: famOptions },
  hints: ['Zapytaj, jak długo obserwowano każdą grupę graczy.', 'Nowy build jest na rynku krócej, więc jego gracze mieli mniej dni na powrót.', 'Brakuje powrotów, które jeszcze nie zdążyły się zdarzyć: to sprawa tego, jak dane trafiły do tabeli (rodzina B, cenzurowanie).'],
  explanation: 'Nowa kohorta jest obserwowana krócej, więc część jej powrotów jeszcze się nie wydarzyła. To cenzurowanie, rodzina B.',
  reveal: (answer) => {
    const a = String(answer);
    const comment = a === 'B'
      ? 'Tak. Nowa kohorta miała mniej dni na powrót; to [[cenzurowanie]], a nie gorszy build.'
      : a === 'D'
        ? 'Kusi zmiana składu graczy, ale skład nie tłumaczy, czemu każda nowa grupa wypada gorzej. Ta grupa była po prostu obserwowana krócej (B, cenzurowanie).'
        : 'Zacznij od pytania B: kogo lub czego brakuje w tabeli. Brakuje powrotów, które jeszcze nie nastąpiły.';
    return { truthText: 'B. Jak dane trafiły do tabeli', verdict: a === 'B' ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: 'B', wrong: 'D' },
};
const predictBuild: PredictTask = {
  kind: 'predykcja', id: PREDICT_BUILD, title: 'ile zostanie dla buildu',
  prompt: `Naiwne porównanie przed/po w Arenie dało ${ms2(NAIVE_MS)}. Składa się z trendu, zmiany składu sprzętu i działania buildu. **Poprawiamy tylko skład. Ile ms zostanie przypisane buildowi?**`,
  input: { type: 'number', min: -3, max: 0, step: 0.01, unit: 'ms', format: (v) => ms2(v) },
  hints: ['Poprawka składu usuwa tylko jeden składnik naiwnego wyniku.', `Skład dawał ${ms2(MIX_MS)}; trend zostaje w wyniku.`, `zostaje = naiwny wynik − składnik składu = ${fmtFixed(NAIVE_MS, 2)} + ${fmtFixed(-MIX_MS, 2)} = ${fmtFixed(FIX_MIX_LEFT, 2)} ms`],
  explanation: 'Po samej poprawce składu w wyniku zostaje trend, a całą resztę przypisujemy buildowi.',
  reveal: (answer) => {
    const g = Number(answer), verdict = buildGuessVerdict(g);
    const comment = verdict === 'trafione'
      ? 'Tak. Trend nadal siedzi w wyniku, więc build dostaje za dużo.'
      : Math.abs(g - BUILD_MS) < Math.abs(g - FIX_MIX_LEFT)
        ? 'To prawdziwy efekt buildu, ale po jednej poprawce trend wciąż jest w wyniku. Jedna poprawka nie wystarcza.'
        : 'Odejmij od naiwnego wyniku tylko składnik składu; trend zostaje.';
    return { truthText: ms2(FIX_MIX_LEFT), verdict, comment };
  },
  samples: { correct: round2(FIX_MIX_LEFT), wrong: BUILD_MS },
};

// ───────────────────────────── kroki ─────────────────────────────

const n = CATALOG.length;
const steps: Array<Step<State>> = [
  { id: 'katalog', title: 'Po co katalog',
    what: `Na scenie mapa ${fmtCountCase(n, 'karty', 'kart')} w ${fmtCountCase(FAMILIES.length, 'kolumnie', 'kolumnach')}. Każda karta to jeden typowy błąd: kusząca myśl, objaw i lekcja, która go wyjaśnia. W lekcjach kompendium jest ok. ${fmtInt(TRAPS_IN_COMPENDIUM)} pułapek; większość to odmiany tych ${fmtInt(n)}.`,
    why: 'Błędy w analizach telemetrii się powtarzają. Rozpoznany wzór oszczędza godziny szukania, a lekcja z karty mówi, jak go naprawić.',
    apply: (s) => ({ ...s, phase: at('katalog') }) },
  { id: 'pytania', title: `${fmtCount(FAMILIES.length, 'pytanie', 'pytania', 'pytań')}`,
    what: `Każda kolumna ma swoje [[pytanie diagnostyczne]] (diagnostic question): pytanie, które zadajesz każdej analizie, także gdy nic nie wygląda podejrzanie. Tabela u dołu podaje wszystkie ${fmtInt(FAMILIES.length)}. Jedna odpowiedź „nie wiem” to sygnał, żeby sprawdzić całą rodzinę kart w tej kolumnie.`,
    why: 'Objaw widać dopiero wtedy, gdy wiadomo, gdzie patrzeć. Pytania prowadzą do błędów, których nikt nie podejrzewa, bo zadaje się je zawsze.',
    apply: (s) => ({ ...s, phase: at('pytania') }) },
  { id: 'objaw', title: 'Od objawu do rodziny', predict: predictFamily,
    what: `Objaw „${STEP_SYMPTOMS[0].text}” zapala rodzinę A: [[pseudoreplikacja]] (pseudoreplication) i bootstrap po próbkach. Objaw „${STEP_SYMPTOMS[1].text}” zapala C i D: paradoks Simpsona i [[efekt składu]] (composition effect). Objaw „${STEP_SYMPTOMS[2].text}” zapala D: trend i [[regresja do średniej]] (regression to the mean).`,
    why: 'Objaw zawęża szukanie do jednej, dwóch kolumn. Dalej sprawdzasz tylko karty w nich, zamiast wszystkich naraz.',
    apply: (s) => ({ ...s, phase: at('objaw') }) },
  { id: 'ab', title: 'Notatka: rodziny A i B',
    what: `Notatka u dołu, zdanie po zdaniu. Pytanie A: co jest jednym wierszem? Test policzono na ${fmtNum(NOTE_EVENTS_MLN, 1)} mln zdarzeń, a niezależne są sesje albo gracze. To pseudoreplikacja (lekcja 12.1). Pytanie B: kogo brakuje? Notatka nie daje tu sygnału; sampler i utrata logów bez zastrzeżeń.`,
    why: 'Zaczynamy od danych. Zła jednostka albo zły dobór unieważnia wszystko, co policzono później.',
    apply: (s) => ({ ...s, phase: at('ab') }) },
  { id: 'cd', title: 'Rodziny C i D', formulas: () => hourFormulas(),
    what: `Pytanie C: jak policzono liczbę? Błędy liczono na sesję. Sprawdzamy w tabeli sesji: po buildzie ${BUILD} sesje skróciły się z ${fmtInt(SESSION_MIN_BEFORE)} do ${fmtInt(SESSION_MIN_AFTER)} min (${fmtInt(SESSION_MIN_AFTER)} / ${fmtInt(SESSION_MIN_BEFORE)} = ${fmtPct(1 - SESSION_SHORTER)}, czyli o ${fmtPct(SESSION_SHORTER)} krócej). Właściwą miarą jest [[tempo]] (rate): błędy na godzinę = błędy na sesję × ${fmtInt(MIN_PER_HOUR)} / minuty sesji. Przed: ${fmtFixed(ERR_PER_SESSION_BEFORE, 2)} × ${fmtInt(MIN_PER_HOUR)} / ${fmtInt(SESSION_MIN_BEFORE)} = ${fmtFixed(RATE_BEFORE, 2)}, po: ${fmtFixed(ERR_PER_SESSION_AFTER, 2)} × ${fmtInt(MIN_PER_HOUR)} / ${fmtInt(SESSION_MIN_AFTER)} = ${fmtFixed(RATE_AFTER, 2)}. Stosunek po do przed: ${fmtFixed(RATE_AFTER, 2)} / ${fmtFixed(RATE_BEFORE, 2)} = ${fmtPct(1 - DROP_PER_HOUR)}, więc spadek wynosi ${fmtPct(DROP_PER_HOUR)}, nie ${fmtPct(DROP_PER_SESSION)}. Pytanie D: co jeszcze się zmieniło? Środa–piątek po kontra cały tydzień przed: różne dni tygodnia mają różny ruch (lekcja 10.8).`,
    why: 'Gdy jednostka jest ustalona, sprawdzamy, czy liczba mierzy to, co mówi zdanie, i czy porównanie jest uczciwe. Krótsza sesja sama obniża liczbę błędów na sesję.',
    apply: (s) => ({ ...s, phase: at('cd') }) },
  { id: 'efg', title: 'Rodziny E, F i G',
    what: `Pytanie E: ile porównań? „Nowe gorące miejsce” to jedna z setek komórek mapy, wybrana po obejrzeniu, bez poprawki na [[problem wielokrotnych porównań]] (multiple comparisons problem) i bez podzielenia przez czas obecności graczy (lekcje 12.4 i 12.2). Liczymy to jako jeden błąd: mapa. Pytanie F: losowości tu nie ma, rodzina nie dotyczy. Pytanie G: „rozwiązał problem” po naiwnym przed/po to za mocne zdanie; najwyżej „zgodne z poprawą” (lekcja 11.17). Bilans: ${fmtCount(NOTE_ERRORS, 'błąd', 'błędy', 'błędów')} w ${fmtCountCase(new Set(NOTE.flatMap((x) => x.cards.slice(0, 1).map((c) => pitfall(c).family))).size, 'rodzinie', 'rodzinach')}.`,
    why: 'Błędy rzadko chodzą pojedynczo. Każdy etap analizy, od tabeli po zdanie, ma własne, więc trzeba przejść wszystkie pytania.',
    apply: (s) => ({ ...s, phase: at('efg') }) },
  { id: 'suma', title: 'Pułapki się sumują', predict: predictBuild, formulas: () => sumFormulas(),
    what: `Wodospad ze studium 13.S1. Naiwne przed/po = składnik trendu + składnik składu + składnik buildu = (${fmtFixed(TREND_MS, 2)}) + (${fmtFixed(MIX_MS, 2)}) + (${fmtFixed(BUILD_MS, 2)}) = ${fmtFixed(NAIVE_MS, 2)} ms (wartości bez szumu z wodospadu 13.S1). Poprawka samego składu zostawia ${fmtFixed(NAIVE_MS, 2)} + ${fmtFixed(-MIX_MS, 2)} = ${fmtFixed(FIX_MIX_LEFT, 2)} ms. Build dostaje ${fmtFixed(-FIX_MIX_LEFT, 2)} / ${fmtFixed(-BUILD_MS, 2)} = ${krotnie(FIX_MIX_LEFT / BUILD_MS)} więcej, niż zrobił naprawdę, czyli o ${fmtPct(FIX_MIX_LEFT / BUILD_MS - 1)} za dużo.`,
    why: 'Znalezienie jednego błędu nie kończy diagnozy. Trend wciąż siedzi w wyniku, więc trzeba przejść wszystkie pytania, a nie zatrzymać się na pierwszym trafieniu.',
    apply: (s) => ({ ...s, phase: at('suma') }),
    animate: { duration: 3, lead: 'Wodospad rośnie: najpierw naiwny wynik, potem jego składniki.',
      frame: (prev, next, tt) => (tt <= 0 ? view(prev) : tt >= 1 ? view(next) : sumScene(ease(tt))) } },
  { id: 'kolejnosc', title: 'Kolejność ma znaczenie',
    what: `Pytania zadajemy w stałej kolejności ${FAMILY_IDS.join(' → ')}: od tego, co jest w tabeli, do tego, co jest w zdaniu. Błąd wcześniej w łańcuchu psuje wszystko dalej: zła jednostka (A) daje złą wartość p, zły przedział i za mocne słowo we wniosku.`,
    why: 'Sprawdzanie od końca, od wartości p, każe poprawiać rzeczy, które i tak zmienią się po naprawie jednostki.',
    apply: (s) => ({ ...s, phase: at('kolejnosc') }) },
  { id: 'odpowiedz', title: 'Odpowiedź',
    what: `Notatka ma ${fmtCount(NOTE_ERRORS, 'błąd', 'błędy', 'błędów')}: zły mianownik (spadek ${fmtPct(DROP_PER_HOUR)} zamiast ${fmtPct(DROP_PER_SESSION)}), pseudoreplikację, niepełny tydzień, gorące miejsce bez poprawki i bez normalizacji oraz za mocne zdanie. Poprawiona wersja: „Błędy klienta w Tunelu na godzinę gry: ${fmtFixed(RATE_BEFORE, 2)} → ${fmtFixed(RATE_AFTER, 2)} (${fmtPct(-DROP_PER_HOUR)}), ale okno „po” to tylko środa–piątek. Do przeliczenia na pełnych tygodniach, z przedziałem po sesjach. Porównanie przed/po buildem ${BUILD} jest najwyżej zgodne z poprawą, bez sprawdzianów trendu.”`,
    why: 'Mapa katalogu zostaje jako narzędzie. W piaskownicy filtrujesz karty po objawie, rodzinie albo części kompendium, a panel karty podaje lekcję, która błąd wyjaśnia i naprawia.',
    apply: (s) => ({ ...s, phase: at('odpowiedz') }) },
];

const lesson: Lesson<State> = {
  id: '13.4', title: 'Raport wygląda dobrze — gdzie zwykle kryje się błąd?', part: 13, level: 'rdzeń', requires: ['13.3'], defaultSeed: DEFAULT_SEED,
  question: `Analityk przysyła notatkę: „${noteText()}” Każde zdanie zawiera prawdziwą liczbę. **Ile jest w tej notatce błędów, jakich i jak szukać ich systematycznie**, zamiast liczyć na to, że coś „zgrzytnie”?`,
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

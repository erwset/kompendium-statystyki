/**
 * 14.20 — pułapki: „istotny tu, nieistotny tam” (słaby sprzęt, nowi kontra dawni) i „najlepszy segment z pulpitu”
 * (klątwa zwycięzcy). Oba pokazy są płaskie: las dwóch segmentów i chmura przekrojów w niższym obszarze.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  ALPHA, MULT_NEW, S_REPEAT, S_TRAP1, S_TRAP2, S_TRAP2_RE, SECTIONS, TAU_SECTIONS, TRUE_EXCESS, WEAK_NEW_N, WEAK_OLD_N, WINNERS, Z95,
  drawSections, drawWeakPair, exactlyOneChance, isWinner, pTwo, remeasure, sectionShrunk, weakContrast, weakSignificant,
  type Section, type WeakPair,
} from './model';
import { CAM_TALL, SMALL, cloudScene, f1, f2, forestScene, range2, type ForestRow } from './scene';

const TESTS = 200;
const sig = (s: boolean): string => (s ? 'istotny' : 'nieistotny');

// ───────────────────────────── pułapka 1: istotny tu, nieistotny tam ─────────────────────────────

export interface WeakState { same: boolean; pair: WeakPair; tests: number; exactlyOne: number; coversZero: number }

const weakView = (d: WeakState): SceneSpec => {
  const w = d.pair, c = weakContrast(w), s = weakSignificant(w);
  const mk = (i: 0 | 1, label: string): ForestRow => ({
    key: i === 0 ? 'dawni' : 'nowi', slot: i === 0 ? 0 : 1, label, effect: w.effects[i], lower: w.effects[i] - Z95 * w.ses[i], upper: w.effects[i] + Z95 * w.ses[i], color: 'blue', truth: w.truths[i],
    info: `${label}: ${f2(w.effects[i])} min, ${sig(s[i])}`,
  });
  const rows: ForestRow[] = [
    mk(0, `słaby, dawni · ${fmtInt(WEAK_OLD_N)}`), mk(1, `słaby, nowi · ${fmtInt(WEAK_NEW_N)}`),
    { key: 'roznica', slot: 3, label: 'nowi − dawni', effect: c.diff, lower: c.lower, upper: c.upper, color: 'orange', info: `nowi − dawni: ${f2(c.diff)} min (przedział ${range2(c.lower, c.upper)})` },
  ];
  return forestScene({ layout: SMALL, rows, bracket: { from: 1, to: 0 }, caption: 'Niebieskie: efekt w każdym z dwóch segmentów słabego sprzętu. Pomarańczowy: ich różnica. Krótka kreska to prawda.' });
};

function weakReadouts(d: WeakState): Readout[] {
  const w = d.pair, s = weakSignificant(w), c = weakContrast(w);
  const seg = (i: 0 | 1, label: string): Readout => ({ label, text: `${f2(w.effects[i])} min, p = ${fmtP(pTwo(w.effects[i] / w.ses[i]))} (${sig(s[i])})`, value: w.effects[i], strong: true });
  const out: Readout[] = [
    seg(0, 'słaby, dawni'), seg(1, 'słaby, nowi'),
    { label: 'różnica nowi − dawni', text: `${f2(c.diff)} min, przedział od ${f2(c.lower)} do ${f2(c.upper)}${c.lower <= 0 && c.upper >= 0 ? ' (obejmuje zero)' : ' (nie obejmuje zera)'}`, value: c.diff, tag: 'roznica' },
    { label: 'prawdziwa różnica nowi − dawni', text: `${f2(w.truths[1] - w.truths[0])} min` },
  ];
  if (d.tests > 0) {
    const n = fmtCount(d.tests, 'test', 'testy', 'testów');
    out.push(
      { label: `dokładnie jeden z dwóch segmentów istotny (z ${n})`, text: fmtPct(d.exactlyOne / d.tests), value: d.exactlyOne / d.tests, strong: true },
      { label: 'rachunek z mocy każdego segmentu', text: fmtPct(exactlyOneChance(d.same ? 1 : MULT_NEW)) },
      { label: 'przedział różnicy obejmuje zero', text: fmtPct(d.coversZero / d.tests), value: d.coversZero / d.tests },
    );
  }
  return out;
}

/** Pokaz dwóch segmentów słabego sprzętu; z przełącznikiem „mnożnik dla nowych = 1” (pułapka) albo bez (zadanie: zawsze ten sam efekt). */
export function makeWeakDemo(perClick: number, withToggle = false): Demo<WeakState> {
  return {
    params: withToggle ? [{ id: 'rowny', label: 'Mnożnik dla nowych = 1', help: 'Włączone: nowi i dawni mają ten sam prawdziwy efekt. Wyłączone: nowi reagują mocniej.', kind: 'toggle', default: true }] : [],
    init: (env: Env) => {
      const same = withToggle ? Boolean(env.params.rowny) : true;
      return { same, pair: drawWeakPair(env.rng(S_TRAP1), same ? 1 : MULT_NEW), tests: 0, exactlyOne: 0, coversZero: 0 };
    },
    view: weakView, readouts: weakReadouts,
    actions: [{
      id: 'powtorz', label: `Powtórz ${fmtInt(perClick)} razy`, progress: (d) => Math.min(1, d.tests / perClick),
      *run(d, env) {
        const rng = env.rng(S_REPEAT * 1000 + d.tests);
        let exactlyOne = 0, coversZero = 0;
        for (let i = 0; i < perClick; i++) {
          const w = drawWeakPair(rng, d.same ? 1 : MULT_NEW), s = weakSignificant(w), c = weakContrast(w);
          if (s[0] !== s[1]) exactlyOne++;
          if (c.lower <= 0 && c.upper >= 0) coversZero++;
        }
        return { ...d, tests: d.tests + perClick, exactlyOne: d.exactlyOne + exactlyOne, coversZero: d.coversZero + coversZero };
      },
    }],
    intro: `Dwa segmenty słabego sprzętu: dawni i nowi.${withToggle ? ' Przy włączonym przełączniku mają ten sam prawdziwy efekt.' : ' Mają ten sam prawdziwy efekt.'} Naciśnij „Powtórz ${fmtInt(perClick)} razy”: policzymy testy, w których jeden segment wyszedł istotny, a drugi nie.`,
  };
}
export const weakDemo = makeWeakDemo(TESTS, true);

// ───────────────────────────── pułapka 2: najlepszy segment z pulpitu ─────────────────────────────

export interface CloudState { secs: readonly Section[]; first: readonly number[]; re: readonly Section[] | null }
const winnersOf = (secs: readonly Section[]): number[] => secs.map((_, i) => i).filter((i) => isWinner(secs[i]));
const avg = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

function cloudView(d: CloudState, env: Env): SceneSpec {
  const shown = d.re ?? d.secs, mark = new Set(d.first);
  return cloudScene({
    sections: shown, camera: CAM_TALL, truth: Boolean(env.params.prawda), truthFor: (i) => mark.has(i),
    color: (i) => (mark.has(i) ? 'orange' : 'blue'),
    caption: d.re ? 'Ten sam świat zmierzony od nowa. Pomarańczowe: przekroje, które wygrały w pierwszym teście.' : 'Każda kropka to przekrój pulpitu. Pomarańczowe leżą na prawo od przerywanej linii: to „wygrane”.',
  });
}

function cloudReadouts(d: CloudState, env: Env): Readout[] {
  const first = d.first.map((i) => d.secs[i]), best = first.reduce<Section | null>((b, s) => (b === null || s.excess > b.excess ? s : b), null);
  const out: Readout[] = [{ label: `wygranych w pierwszym teście (z ${fmtInt(d.secs.length)})`, text: fmtInt(first.length), value: first.length }];
  if (first.length === 0 || best === null) return [...out, { label: 'najlepszy przekrój', text: 'brak wygranych w tym losowaniu: zmień ziarno' }];
  out.push(
    { label: 'średnia nadwyżka wygranych w pierwszym teście', text: `${f2(avg(first.map((s) => s.excess)))} min`, value: avg(first.map((s) => s.excess)) },
    { label: 'najlepszy przekrój: zmierzona nadwyżka', text: `${f1(best.excess)} min`, value: best.excess, strong: true },
    { label: `najlepszy przekrój po ściąganiu (rozrzut prawdziwych nadwyżek ${f2(TAU_SECTIONS)} min)`, text: `${f2(sectionShrunk(best.excess, best.se))} min` },
  );
  if (env.params.prawda) out.push({ label: 'najlepszy przekrój: prawdziwa nadwyżka', text: `${f1(best.truth)} min` });
  if (d.re) {
    const again = d.first.map((i) => d.re![i].excess);
    out.push({ label: 'te same przekroje po powtórzeniu testu: średnia nadwyżka', text: `${f2(avg(again))} min`, value: avg(again), strong: true });
  }
  return out;
}

export const cloudDemo: Demo<CloudState> = {
  params: [{ id: 'prawda', label: 'Pokaż prawdę', help: 'Od pomarańczowej kropki biegnie odcinek do prawdziwej nadwyżki tego przekroju.', kind: 'toggle', default: false }],
  init: (env) => {
    const secs = drawSections(env.rng(S_TRAP2), SECTIONS, TRUE_EXCESS);
    return { secs, first: winnersOf(secs), re: null };
  },
  view: cloudView, readouts: cloudReadouts,
  actions: [{ id: 'powtorz', label: 'Powtórz test', *run(d, env) { return { ...d, re: remeasure(d.secs, env.rng(S_TRAP2_RE)) }; } }],
  intro: 'Pulpit sprawdził wiele przekrojów. Włącz „Pokaż prawdę”, a potem naciśnij „Powtórz test”: te same przekroje zmierzymy od nowa.',
};

export const traps: Trap[] = [
  {
    id: '14.20-t1', title: 'Istotny tu, nieistotny tam',
    claim: '„U nowych graczy wyszło istotnie, u dawnych nie, więc zmiana działa tylko na nowych.”',
    body: `Dwie wartości p po dwóch stronach progu ${fmtNum(ALPHA)} nie są dowodem, że segmenty się różnią. Segment nowych jest mały, więc ma szeroki przedział, a jego wynik mocno skacze między testami: raz wychodzi istotny, raz nie, przy tym samym prawdziwym efekcie. O tym, czy dwa segmenty różnią się efektem, rozstrzyga przedział **różnicy** ich efektów (błąd różnicy = pierwiastek z (błąd 1² + błąd 2²)). Jeśli obejmuje zero, to z tych danych nie wiemy, czy nowi zyskują więcej.`,
    watch: `Zostaw włączony przełącznik „Mnożnik dla nowych = 1” (prawda: oba segmenty mają ten sam efekt) i naciśnij „Powtórz ${fmtInt(TESTS)} razy”. W około jednej trzeciej testów jeden segment jest istotny, a drugi nie, choć prawda jest ta sama (rachunek podaje odczyt obok). Przedział różnicy prawie zawsze obejmuje zero. Wyłącz przełącznik, żeby zobaczyć świat, w którym nowi naprawdę zyskują więcej.`,
    demo: weakDemo,
    fix: { lessonId: '9.6', text: 'Kolumna interakcji' },
  },
  {
    id: '14.20-t2', title: 'Najlepszy segment z pulpitu',
    claim: `„Najlepszy segment z pulpitu dał +${fmtFixed(WINNERS[0].excess, 1)} minuty, więc wdrażamy zmianę specjalnie dla niego.”`,
    body: `Liczba zmierzona w segmencie wybranym jako najlepszy z ${fmtInt(SECTIONS)} przekrojów nie jest jego efektem. Wygrywają przekroje, którym los dołożył dodatnią pomyłkę, więc wynik jest średnio zawyżony: to [[klątwa zwycięzcy]]. Nawet prawdziwy zwycięzca wychodzi zawyżony, a większość wygranych to szum. Dowód daje dopiero osobny test nastawiony na ten jeden segment.`,
    watch: `Włącz „Pokaż prawdę”: od pomarańczowych kropek biegną odcinki do prawdziwych nadwyżek, prawie wszystkie równych zero (jedyny prawdziwy przekrój, jeśli wygrał, ma ${fmtFixed(TRUE_EXCESS, 1)}). Potem naciśnij „Powtórz test”: te same przekroje zmierzone od nowa wracają ku zeru, a średnia wygranych z pierwszego testu spada. Ściąganie z rozrzutem prawdziwych nadwyżek ${f2(TAU_SECTIONS)} min sprowadza wygrane ku zeru bez drugiego testu, ale robi to ze wszystkimi, także z jedynym prawdziwym przekrojem (porównaj odczyt po ściąganiu z prawdą). Prawdziwego zwycięzcy nie rozpozna; to zadanie osobnego testu.`,
    demo: cloudDemo,
    fix: { lessonId: '14.9', text: 'Ściąganie do średniej' },
  },
];

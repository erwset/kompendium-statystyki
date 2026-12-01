/**
 * Lekcja 2.15 — dwie pułapki ze specyfikacji:
 *   1. „Kolizja = ktoś trafi w mój identyfikator” — dwie krzywe od liczby sesji, przełącznik moja / jakakolwiek;
 *   2. „Mam dane, więc mam obraz całości” — ankieta (c) i zgłoszenia (d): wszystkie sesje / to, co widzi mechanizm doboru.
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  A_N,
  ID_N,
  STREAM_TRAP,
  WORLD_MOMENTS,
  clipTotal,
  collisionChance,
  cross,
  drawBerk,
  drawDurations,
  drawMoments,
  freeTotal,
  lengthBiasedMean,
  mainStreams,
  mineChance,
  orMask,
  pairsOf,
  plainMean,
  share,
  sums,
  worldTruth,
  type BerkFlags,
} from './model';
import { F_TRAP, chartParts, compose, minut, pctOr, sesji, squareParts, worldParts } from './scene';

// ───────────────────────────── pułapka 1 ─────────────────────────────

export const T1_MAX = 300;

interface T1State {
  n: number;
  mine: boolean;
}

const t1Demo: Demo<T1State> = {
  params: [
    { id: 'moja', label: 'Ktoś trafia w moją sesję (zamiast: jakakolwiek para)', kind: 'toggle', default: true },
    { id: 'sesje', label: 'Liczba sesji', kind: 'slider', default: A_N, min: 2, max: T1_MAX, step: 1, format: (v) => sesji(v) },
  ],
  intro: `Identyfikator ma ${fmtInt(ID_N)} wartości. Przełącznik zmienia pytanie, suwak — liczbę sesji.`,
  init: (env) => ({ n: Math.round(typeof env.params.sesje === 'number' ? env.params.sesje : A_N), mine: env.params.moja === true }),
  view(s): SceneSpec {
    return compose(
      F_TRAP,
      chartParts(F_TRAP, {
        N: ID_N,
        domain: [1, T1_MAX],
        log: false,
        n: s.n,
        show: 'both',
        title: s.mine ? 'pytanie: ktoś trafia w identyfikator mojej sesji' : 'pytanie: jakakolwiek para ma ten sam identyfikator',
        caption: `Niebieska krzywa: ktoś trafia w moją sesję. Pomarańczowa: jakakolwiek para. Kreska: ${sesji(s.n)}.`,
      }),
    );
  },
  readouts(s): Readout[] {
    const any = collisionChance(s.n, ID_N);
    const mine = mineChance(s.n, ID_N);
    return [
      { label: 'ktoś trafia w moją sesję', text: fmtFixed(mine, 3), value: mine, tag: 'moja', strong: s.mine },
      { label: 'jakakolwiek para', text: fmtFixed(any, 3), value: any, tag: 'jakakolwiek', strong: !s.mine },
      { label: 'par sesji', text: fmtInt(pairsOf(s.n)), value: pairsOf(s.n) },
      { label: 'sesji, które mogą trafić w moją', text: fmtInt(s.n - 1), value: s.n - 1 },
    ];
  },
};

// ───────────────────────────── pułapka 2 ─────────────────────────────

/** Liczby z myśli analityka: rachunek bez losowania (nie zależy od ziarna). */
const TRUTH = worldTruth();

interface T2State {
  panel: 'c' | 'd';
  seen: boolean;
  dur: Float64Array | null;
  moments: Float64Array | null;
  berk: BerkFlags | null;
}

const t2Demo: Demo<T2State> = {
  params: [
    {
      id: 'panel',
      label: 'Panel',
      kind: 'choice',
      default: 'c',
      options: [
        { value: 'c', label: '(c) ankieta w losowej chwili' },
        { value: 'd', label: '(d) zgłoszenia' },
      ],
    },
    { id: 'widok', label: 'To, co widzi ankieta / zespół jakości (zamiast: wszystkie sesje)', kind: 'toggle', default: false },
  ],
  intro: 'Te same sesje dwa razy: wszystkie i tylko te, które przepuścił mechanizm doboru.',
  init(env) {
    const panel = env.params.panel === 'd' ? 'd' : 'c';
    const seen = env.params.widok === true;
    if (panel === 'c') {
      // te same sesje i chwile co w kroku 5 (strumień kroków), żeby odczyty zgadzały się z krokiem
      const { rW, rM } = mainStreams(env);
      const dur = drawDurations(rW);
      return { panel, seen, dur, moments: drawMoments(sums(dur).total, WORLD_MOMENTS, rM), berk: null };
    }
    return { panel, seen, dur: null, moments: null, berk: drawBerk(env.rng(STREAM_TRAP + 3)) };
  },
  view(s): SceneSpec {
    if (s.panel === 'c') {
      const d = s.dur!;
      const w = worldParts({
        d,
        moments: s.moments!,
        shown: s.seen ? s.moments!.length : 0,
        region: { top: 5.2, bottom: -5 },
        title: s.seen ? `to, co widzi ankieta: sesje złapane przez ${fmtInt(s.moments!.length)} losowych chwil` : `wszystkie sesje z logów: ${fmtInt(d.length)}`,
        readouts: [`średnia z logów: ${minut(plainMean(d))}`, s.seen ? `średnia z ankiety: ${minut(lengthBiasedMean(d))}` : 'ankieta: przełącz widok'],
      });
      return compose(F_TRAP, { ...w, caption: s.seen ? 'Pomarańczowe sesje złapała ankieta: długie częściej niż krótkie.' : 'Wszystkie sesje jedna za drugą; szerokość klocka to długość sesji.' });
    }
    const b = s.berk!;
    const mask = orMask(b);
    const c = cross(b, s.seen ? mask : undefined);
    return compose(
      F_TRAP,
      squareParts(F_TRAP, {
        flags: b,
        visible: s.seen ? mask : null,
        title: s.seen ? 'to, co widzi zespół jakości: przycięcie lub awaria' : `wszystkie sesje: ${fmtInt(b.cat.length)}`,
        side: c,
        caption: s.seen ? 'Wygaszone sesje nie miały żadnej wady i nie trafiły do zgłoszeń.' : 'Pomarańczowy pas: przycięcie. Lampka: awaria, w obu pasach tak samo często.',
      }),
    );
  },
  readouts(s): Readout[] {
    if (s.panel === 'c') {
      const m = plainMean(s.dur!);
      const b = lengthBiasedMean(s.dur!);
      return [
        { label: 'średnia z logów', text: minut(m), value: Number(m.toFixed(1)) },
        { label: 'średnia z ankiety', text: s.seen ? minut(b) : 'ukryta', ...(s.seen ? { value: Number(b.toFixed(1)) } : {}), strong: s.seen },
      ];
    }
    const c = cross(s.berk!, s.seen ? orMask(s.berk!) : undefined);
    const zc = share(c.clipCrash, clipTotal(c));
    const zb = share(c.freeCrash, freeTotal(c));
    return [
      { label: 'awaria z przycięciem', text: pctOr(zc), value: zc, tag: 'awaria-z' },
      { label: 'awaria bez przycięcia', text: pctOr(zb), value: zb, tag: 'awaria-bez', strong: s.seen },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'moja-sesja',
    title: 'Kolizja = ktoś trafi w mój identyfikator',
    claim: `„${fmtInt(ID_N)} wartości i ${sesji(A_N)}. Szansa, że ktoś trafi w identyfikator mojej sesji, to ok. ${fmtInt(A_N - 1)} / ${fmtInt(ID_N)}, czyli ${fmtPct(mineChance(A_N, ID_N))}, więc kolizje są rzadkie.”`,
    body: `Rachunek jest dobry, tylko odpowiada na inne pytanie. „Ktoś trafi w moją sesję” to ${fmtInt(A_N - 1)} szans na trafienie: szansa ${fmtFixed(mineChance(A_N, ID_N), 3)}. Kolizja w systemie to **jakakolwiek** para sesji z tym samym identyfikatorem, a par jest ${fmtInt(pairsOf(A_N))}, nie ${fmtInt(A_N - 1)}. Przy tych samych ${fmtCountCase(A_N, 'sesji', 'sesjach')} szansa jakiejkolwiek kolizji to ${fmtFixed(collisionChance(A_N, ID_N), 3)}.\n\nW praktyce: identyfikator sesji, ziarno generatora albo skrót nazwy zasobu muszą być unikalne w całym systemie, więc liczy się szansa dla dowolnej pary. Ziarna w systemach równoległych rozwija lekcja 4.20, test odstępów urodzinowych dla generatorów — lekcja 4.19.`,
    watch: 'Przełącz pytanie i przesuń suwak liczby sesji. Porównaj obie krzywe przy tej samej liczbie sesji i znajdź miejsce, w którym pomarańczowa przekracza 50%.',
    demo: t1Demo,
    fix: { lessonId: '4.20', text: 'Ziarna w obliczeniach równoległych: jak uniknąć kolizji' },
  },
  {
    id: 'obraz-calosci',
    title: 'Mam dane, więc mam obraz całości',
    claim: `„Ankieta mówi ${fmtInt(TRUTH.biased)} min na sesję, a zgłoszenia mówią, że przycięcia idą w parze z mniejszą liczbą awarii. To wnioski o naszych graczach.”`,
    body: `Oba zbiory powstały przez dobór. Ankieta widzi sesję z szansą proporcjonalną do jej długości, więc jej średnia (ok. ${fmtInt(TRUTH.biased)} min) opisuje sesję gracza złapanego w losowej chwili, a typowa sesja z logów trwa ok. ${fmtInt(TRUTH.mean)} min. Zgłoszenia widzą tylko sesje z przycięciem lub awarią; sesja bez przycięcia jest tam wyłącznie z powodu awarii, więc zależność „przycięcie — mniej awarii” wytworzył filtr.\n\nZanim wyciągniesz wniosek o wszystkich graczach, zapytaj, jak każdy przypadek trafił do danych. Obciążenia doboru, w tym paradoks inspekcji, rozwija lekcja 5.12. Dlaczego nie wolno „kontrolować” filtra, który zależy od obu cech — lekcja 11.5 (zderzak); dobór jako jedno z pięciu wyjaśnień zależności — lekcja 11.1.`,
    watch: 'W obu panelach przełącz widok na „to, co widzi ankieta / zespół jakości” i porównaj odczyty z widokiem wszystkich sesji.',
    demo: t2Demo,
    fix: { lessonId: '5.12', text: 'Obciążenia doboru: jak dane same się wybierają' },
  },
];

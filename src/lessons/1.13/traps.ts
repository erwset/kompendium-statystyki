/**
 * Lekcja 1.13 — pułapki („kiedy to kłamie”), każda z pokazem na tej samej płaskiej belce:
 *   1. średnia tygodnia jako średnia z siedmiu średnich dziennych (suwak ruchu w weekend),
 *   2. średni odsetek grup jako odsetek całości (przełącznik: wagi = sesje / grupy po równo),
 *   3. średnia po próbkach jako średnia po czasie (przełącznik: zapis co sekundę / co klatkę).
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, plural } from '../../engine/format';
import type { Demo, LiveFormula, Readout, Trap } from '../../engine/types';
import { CLIP_GROUPS, MS_PER_S, PLAYERS, SESSIONS, WEEK, framesPerSec, playersOf } from './model';
import { CAM_SMALL, SMALL, SMALL_TOP, beamActors, headLines, ms, probek, sesji } from './scene';

/** „40 próbek”, „62,5 próbki” (ułamek: dopełniacz liczby pojedynczej). */
const probekF = (v: number): string => `${fmtNum(v, 1)} ${plural(Number(fmtNum(v, 1).replace(',', '.')), 'próbka', 'próbki', 'próbek', 'próbki')}`;

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const t = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });

// ───────────────────────────── 1. średnie dzienne ─────────────────────────────

interface WeekState {
  weekend: number;
}

/** Dwie średnie tygodnia: z siedmiu średnich dziennych i ze wszystkich sesji. */
export function weekMeans(weekend: number): { days: number; daysSum: number; all: number; allSum: number; sessions: number } {
  const daysSum = WEEK.workdays * WEEK.workMs + WEEK.weekendDays * WEEK.weekendMs;
  const days = WEEK.workdays + WEEK.weekendDays;
  const sessions = WEEK.workdays * WEEK.workSessions + WEEK.weekendDays * weekend;
  const allSum = WEEK.workdays * WEEK.workSessions * WEEK.workMs + WEEK.weekendDays * weekend * WEEK.weekendMs;
  return { days: daysSum / days, daysSum, all: allSum / sessions, allSum, sessions };
}

const WEEK_DOMAIN: [number, number] = [19, 21.5];

const weekDemo: Demo<WeekState> = {
  params: [{ id: 'weekend', label: 'Sesji w każdym dniu weekendu', kind: 'slider', default: WEEK.weekendSessions, min: WEEK.min, max: WEEK.max, step: WEEK.step, format: fmtInt }],
  intro: `Pięć dni roboczych po ${sesji(WEEK.workSessions)} ze średnią ${ms(WEEK.workMs, 1)}, dwa dni weekendu ze średnią ${ms(WEEK.weekendMs, 1)}. Suwak zmienia ruch w weekend. Zrównaj go z dniem roboczym i zobacz, kiedy obie średnie się spotykają.`,
  init: (env) => ({ weekend: num(env.params.weekend, WEEK.weekendSessions) }),
  view(s) {
    const w = weekMeans(s.weekend);
    const items = [
      ...Array.from({ length: WEEK.workdays }, (_, k) => ({ key: `d${k + 1}`, value: WEEK.workMs, weight: WEEK.workSessions, tags: ['robocze'], info: `dzień roboczy ${fmtInt(k + 1)}: ${sesji(WEEK.workSessions)}, ${ms(WEEK.workMs, 1)}` })),
      ...Array.from({ length: WEEK.weekendDays }, (_, k) => ({ key: `w${k + 1}`, value: WEEK.weekendMs, weight: s.weekend, color: 'orange' as const, tags: ['weekend'], info: `dzień weekendu ${fmtInt(k + 1)}: ${sesji(s.weekend)}, ${ms(WEEK.weekendMs, 1)}` })),
    ];
    return {
      camera: CAM_SMALL,
      actors: beamActors(
        {
          layout: SMALL,
          domain: WEEK_DOMAIN,
          items,
          fulcrum: { value: w.all, opacity: 1, text: `wszystkie sesje: ${ms(w.all, 2)}` },
          markers: [{ key: 'dni', value: w.days, text: `średnia ze średnich dni: ${ms(w.days, 2)}`, row: 0, tags: ['dni'] }],
          groups: [
            { key: 'robocze', value: WEEK.workMs, text: 'dni robocze', tags: ['robocze'] },
            { key: 'weekend', value: WEEK.weekendMs, text: 'weekend', tags: ['weekend'] },
          ],
          axisTitle: 'średni czas klatki dnia (ms)',
        },
        headLines([{ key: 'tytul', text: 'siedem dni: pole klocka ∝ liczbie sesji' }], SMALL_TOP),
      ),
      caption: 'Każdy klocek to jeden dzień (niebieskie: robocze, pomarańczowe: weekend), pole ∝ liczbie sesji. Trójkąt: średnia wszystkich sesji; niski znacznik: zwykła średnia siedmiu średnich dziennych.',
    };
  },
  readouts(s): Readout[] {
    const w = weekMeans(s.weekend);
    const d = Math.round(w.all * 100) / 100 - Math.round(w.days * 100) / 100;
    return [
      { label: 'średnia ze średnich dziennych', text: ms(w.days, 2), value: w.days, tag: 'dni' },
      { label: 'średnia wszystkich sesji', text: ms(w.all, 2), value: w.all, tag: 'srednia', strong: true },
      { label: 'różnica (z liczb pokazanych)', text: ms(Math.abs(d), 2), value: Math.abs(d), strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const w = weekMeans(s.weekend);
    const dw = t('dni robocze', WEEK.workdays, fmtInt(WEEK.workdays), 'robocze');
    const de = t('dni weekendu', WEEK.weekendDays, fmtInt(WEEK.weekendDays), 'weekend');
    const mw = t('średnia dnia roboczego', WEEK.workMs, fmtNum(WEEK.workMs, 1), 'robocze');
    const me = t('średnia dnia weekendu', WEEK.weekendMs, fmtNum(WEEK.weekendMs, 1), 'weekend');
    return [
      {
        result: t('średnia ze średnich dziennych (ms)', w.days, fmtFixed(w.days, 2), 'dni'),
        expr: ['(', dw, '×', mw, '+', de, '×', me, ')', '/', t('liczba dni', WEEK.workdays + WEEK.weekendDays, fmtInt(WEEK.workdays + WEEK.weekendDays))],
        note: 'Każdy dzień waży tyle samo, choć dni mają różny ruch.',
      },
      {
        result: t('średnia wszystkich sesji (ms)', w.all, fmtFixed(w.all, 2), 'srednia'),
        expr: [
          '(',
          t('sesje w dni robocze', WEEK.workdays * WEEK.workSessions, fmtInt(WEEK.workdays * WEEK.workSessions), 'robocze'),
          '×',
          mw,
          '+',
          t('sesje w weekend', WEEK.weekendDays * s.weekend, fmtInt(WEEK.weekendDays * s.weekend), 'weekend'),
          '×',
          me,
          ')',
          '/',
          t('wszystkie sesje', w.sessions, fmtInt(w.sessions)),
        ],
        note: 'Wagi = liczby sesji. Średnie się spotykają, gdy weekendowy dzień ma tyle sesji co roboczy.',
      },
    ];
  },
};

// ───────────────────────────── 2. średni odsetek ─────────────────────────────

interface PctState {
  equal: boolean;
}

const clipsOf = (g: { n: number; rate: number }): number => Math.round(g.n * g.rate);
const PCT_TOTAL_N = CLIP_GROUPS.reduce((a, g) => a + g.n, 0);
const PCT_TOTAL_CLIPS = CLIP_GROUPS.reduce((a, g) => a + clipsOf(g), 0);
const PCT_ALL = PCT_TOTAL_CLIPS / PCT_TOTAL_N;
const PCT_PLAIN = CLIP_GROUPS.reduce((a, g) => a + g.rate, 0) / CLIP_GROUPS.length;
/** Klasa z najwyższym odsetkiem (w danych lekcji jedyna i najmniej liczna). */
const PCT_TOP = CLIP_GROUPS.reduce((a, g) => (g.rate > a.rate ? g : a));

const pctDemo: Demo<PctState> = {
  params: [{ id: 'wagi', label: 'Wagi grup', kind: 'choice', default: 'sesje', options: [{ value: 'sesje', label: 'liczby sesji' }, { value: 'rowne', label: 'grupy po równo' }] }],
  intro: `Odsetek sesji z przycięciem w trzech klasach sprzętu, jak w lekcji 1.12: ${CLIP_GROUPS.map((g) => `${g.name} ${fmtPct(g.rate)} z ${sesji(g.n)}`).join(', ')}. Przełącz wagi i porównaj punkt podparcia.`,
  init: (env) => ({ equal: env.params.wagi === 'rowne' }),
  view(s) {
    const items = CLIP_GROUPS.map((g, k) => ({ key: `g${k}`, value: g.rate, weight: s.equal ? 1 : g.n, label: g.name, tags: [`klasa-${k}`], info: `${g.name} sprzęt: ${fmtInt(clipsOf(g))} z ${sesji(g.n)} z przycięciem (${fmtPct(g.rate)})` }));
    const main = s.equal ? PCT_PLAIN : PCT_ALL;
    const other = s.equal ? PCT_ALL : PCT_PLAIN;
    return {
      camera: CAM_SMALL,
      actors: beamActors(
        {
          layout: SMALL,
          domain: [0, 0.4],
          items,
          fulcrum: { value: main, opacity: 1, text: `${s.equal ? 'średnia odsetków' : 'odsetek całości'}: ${fmtPct(main, 1)}` },
          markers: [{ key: 'inny', value: other, text: `${s.equal ? 'odsetek całości' : 'średnia odsetków'}: ${fmtPct(other, 1)}`, row: 0 }],
          axisTitle: 'odsetek sesji z przycięciem',
          tickFormat: (v) => fmtPct(v),
        },
        headLines([{ key: 'tytul', text: s.equal ? 'grupy po równo: pole klocków takie samo' : 'pole klocka ∝ liczbie sesji w grupie' }], SMALL_TOP),
      ),
      caption: 'Klocek to klasa sprzętu w miejscu swojego odsetka przycięć. Trójkąt: średnia przy wybranych wagach; niski znacznik: druga z dwóch liczb.',
    };
  },
  readouts: (): Readout[] => [
    { label: 'zwykła średnia trzech odsetków', text: fmtPct(PCT_PLAIN, 1), value: PCT_PLAIN },
    { label: `odsetek całości: ${fmtInt(PCT_TOTAL_CLIPS)} / ${fmtInt(PCT_TOTAL_N)}`, text: fmtPct(PCT_ALL, 1), value: PCT_ALL, strong: true },
  ],
  formulas: (): LiveFormula[] => [
    {
      result: t('odsetek całości', PCT_ALL, fmtPct(PCT_ALL), 'srednia'),
      expr: ['(', ...CLIP_GROUPS.flatMap((g, k) => [...(k > 0 ? ['+'] : []), t(`przycięcia: ${g.name}`, clipsOf(g), fmtInt(clipsOf(g)), `klasa-${k}`)]), ')', '/', t('wszystkie sesje', PCT_TOTAL_N, fmtInt(PCT_TOTAL_N))],
      note: `Przycięcia w grupie = sesje × odsetek, np. ${fmtInt(CLIP_GROUPS[0].n)} × ${fmtNum(CLIP_GROUPS[0].rate, 2)} = ${fmtInt(clipsOf(CLIP_GROUPS[0]))}.`,
    },
    {
      result: t('zwykła średnia odsetków (w punktach procentowych)', PCT_PLAIN * 100, fmtNum(PCT_PLAIN * 100, 1)),
      expr: ['(', ...CLIP_GROUPS.flatMap((g, k) => [...(k > 0 ? ['+'] : []), t(`odsetek: ${g.name}`, g.rate * 100, fmtNum(g.rate * 100), `klasa-${k}`)]), ')', '/', t('liczba grup', CLIP_GROUPS.length, fmtInt(CLIP_GROUPS.length))],
    },
  ],
};

// ───────────────────────────── 3. zapis co klatkę ─────────────────────────────

interface FrameState {
  perFrame: boolean;
}

/** Wagi sesji: sekundy (próbki co sekundę) albo klatki (sekundy × klatki na sekundę). */
const frameWeights = (perFrame: boolean): number[] => SESSIONS.map((x) => (perFrame ? x.n * framesPerSec(x.mean) : x.n));
const FR_SECONDS = SESSIONS.reduce((a, x) => a + x.n, 0);
const FR_FRAMES = frameWeights(true).reduce((a, b) => a + b, 0);
/** Suma czasów wszystkich klatek (ms) = łączny czas gry, bo klatki wypełniają czas. */
const FR_TIME_MS = SESSIONS.reduce((a, x, k) => a + frameWeights(true)[k] * x.mean, 0);
const FR_PER_SECOND = SESSIONS.reduce((a, x) => a + x.n * x.mean, 0) / FR_SECONDS;
const FR_PER_FRAME = FR_TIME_MS / FR_FRAMES;

const frameDemo: Demo<FrameState> = {
  params: [{ id: 'klatki', label: 'Zapis co klatkę zamiast co sekundę', kind: 'toggle', default: false }],
  intro: 'Sesje z lekcji. Przy zapisie co sekundę każda sekunda gry daje jedną próbkę. Przy zapisie co klatkę szybka maszyna daje więcej próbek na sekundę niż wolna. Przełącz i patrz na klocki.',
  init: (env) => ({ perFrame: env.params.klatki === true }),
  view(s) {
    const w = frameWeights(s.perFrame);
    const items = SESSIONS.map((x, k) => ({
      key: x.id,
      value: x.mean,
      weight: w[k],
      color: x.player === 0 ? ('orange' as const) : ('blue' as const),
      label: x.id,
      tags: [`sesja-${x.id}`],
      info: `${x.id}: ${fmtInt(x.n)} s gry, ${fmtNum(framesPerSec(x.mean), 1)} kl./s, ${probek(s.perFrame ? w[k] : x.n)}`,
    }));
    const main = s.perFrame ? FR_PER_FRAME : FR_PER_SECOND;
    const other = s.perFrame ? FR_PER_SECOND : FR_PER_FRAME;
    return {
      camera: CAM_SMALL,
      actors: beamActors(
        {
          layout: SMALL,
          domain: [12, 28],
          items,
          fulcrum: { value: main, opacity: 1, text: `${s.perFrame ? 'co klatkę' : 'co sekundę'}: ${ms(main, 2)}` },
          markers: [{ key: 'inny', value: other, text: `${s.perFrame ? 'co sekundę' : 'co klatkę'}: ${ms(other, 2)}`, row: 0 }],
          groups: playersOf(SESSIONS).map((g) => ({ key: String(g.player), value: g.mean, text: PLAYERS[g.player] })),
          axisTitle: 'czas klatki (ms)',
        },
        headLines([{ key: 'tytul', text: s.perFrame ? 'zapis co klatkę: masa = liczba klatek' : 'zapis co sekundę: masa = sekundy gry' }], SMALL_TOP),
      ),
      caption: 'Pomarańczowy klocek: sesja Ali na słabym sprzęcie. Trójkąt: średnia po próbkach przy wybranym zapisie; niski znacznik: przy drugim.',
    };
  },
  readouts: (s): Readout[] => [
    { label: 'średnia po próbkach, zapis co sekundę', text: ms(FR_PER_SECOND, 2), value: FR_PER_SECOND, strong: !s.perFrame },
    { label: 'średnia po próbkach, zapis co klatkę', text: ms(FR_PER_FRAME, 2), value: FR_PER_FRAME, strong: s.perFrame },
    { label: `udział sesji Ali w próbkach: ${s.perFrame ? 'co klatkę' : 'co sekundę'}`, text: fmtPct(frameWeights(s.perFrame)[0] / frameWeights(s.perFrame).reduce((a, b) => a + b, 0), 1), value: frameWeights(s.perFrame)[0] / frameWeights(s.perFrame).reduce((a, b) => a + b, 0) },
  ],
  formulas(s): LiveFormula[] {
    if (!s.perFrame)
      return [
        {
          result: t('średnia po próbkach, co sekundę (ms)', FR_PER_SECOND, fmtFixed(FR_PER_SECOND, 2), 'srednia'),
          expr: [t('suma czasów próbek', FR_PER_SECOND * FR_SECONDS, fmtInt(FR_PER_SECOND * FR_SECONDS)), '/', t('liczba próbek (tyle co sekund gry)', FR_SECONDS, fmtInt(FR_SECONDS))],
        },
      ];
    const a = SESSIONS[0];
    return [
      {
        result: t('średnia po próbkach, co klatkę (ms)', FR_PER_FRAME, fmtFixed(FR_PER_FRAME, 2), 'srednia'),
        expr: [t('suma czasów klatek (czyli czas gry w ms)', FR_TIME_MS, fmtInt(FR_TIME_MS)), '/', t('liczba klatek', FR_FRAMES, fmtInt(FR_FRAMES))],
        note: `Klatki sesji = sekundy × klatki na sekundę = sekundy × ${fmtInt(MS_PER_S)} / czas klatki; dla ${a.id}: ${fmtInt(a.n)} × ${fmtInt(MS_PER_S)} / ${fmtInt(a.mean)} = ${fmtInt(a.n * framesPerSec(a.mean))}.`,
      },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

const W0 = weekMeans(WEEK.weekendSessions);

export const traps: Trap[] = [
  {
    id: '1.13-p1',
    title: 'Średnia z siedmiu średnich dziennych',
    claim: '„Średnia tygodnia to średnia z siedmiu średnich dziennych — pulpit ma je wszystkie, wystarczy uśrednić w arkuszu.”',
    body: `Kusi, bo pulpit podaje średnie dzienne i jedna formuła w arkuszu daje liczbę tygodnia. Ale dni mają różny ruch: zwykła średnia daje każdemu dniu jeden głos, więc spokojny wtorek waży tyle samo co tłoczna sobota. Średnia wszystkich sesji tygodnia to średnia ważona średnich dziennych, z wagami = liczby sesji. Przy ${fmtCountCase(WEEK.workSessions, 'sesji', 'sesjach')} w dzień roboczy i ${fmtCountCase(WEEK.weekendSessions, 'sesji', 'sesjach')} w dzień weekendu średnia siedmiu średnich dziennych daje ${ms(W0.days, 2)}, a średnia wszystkich sesji ${ms(W0.all, 2)}.`,
    watch: 'Przesuń suwak ruchu w weekend do ruchu dnia roboczego, a potem do końca w prawo. Patrz, jak trójkąt odjeżdża od niskiego znacznika, a znacznik stoi w miejscu.',
    demo: weekDemo,
    fix: { lessonId: '10.8', text: 'Średnie z szeregów o zmiennym ruchu' },
  },
  {
    id: '1.13-p2',
    title: 'Średni odsetek grup',
    claim: '„Średni odsetek przycięć z trzech klas sprzętu to odsetek przycięć wszystkich sesji.”',
    body: `Kusi, bo odsetki wyglądają jak gotowe, porównywalne liczby. Ale odsetek to też średnia — średnia z zer i jedynek (lekcja 0.2) — więc obowiązuje to samo ważenie. Zwykła średnia trzech odsetków daje ${fmtPct(PCT_PLAIN, 1)}, a w całości przycięcie miało ${fmtInt(PCT_TOTAL_CLIPS)} z ${sesji(PCT_TOTAL_N)}, czyli ${fmtPct(PCT_ALL, 1)}. ${PCT_TOP.name[0].toUpperCase()}${PCT_TOP.name.slice(1)} sprzęt ma najwyższy odsetek, ale tylko ${sesji(PCT_TOP.n)} z ${fmtInt(PCT_TOTAL_N)}, a zwykła średnia daje mu tyle samo głosu co pozostałym klasom.`,
    watch: `Przełącz wagi na „grupy po równo”. Trójkąt przesuwa się do zwykłej średniej odsetków, ${fmtPct(PCT_PLAIN, 1)}: takiego odsetka nie ma ani w całości, ani w żadnej klasie sprzętu.`,
    demo: pctDemo,
    fix: { lessonId: '2.5', text: 'Prawdopodobieństwo całkowite, czyli ta sama suma udziałów' },
  },
  {
    id: '1.13-p3',
    title: 'Próbka to nie zawsze sekunda',
    claim: '„Średnia po próbkach to średnia po czasie gry.”',
    body: `Kusi, bo w tej lekcji próbki padają co sekundę, więc liczba próbek to liczba sekund. Ale to prawda tylko przy stałym kroku zapisu w czasie. Gdy telemetria zapisuje każdą klatkę, szybka maszyna daje więcej próbek na sekundę: sesja Ali (${ms(SESSIONS[0].mean, 0)}) daje ${probekF(framesPerSec(SESSIONS[0].mean))} na sekundę, sesja Celiny przy ${ms(SESSIONS[3].mean, 0)} — ${probekF(framesPerSec(SESSIONS[3].mean))}. Wagi przechylają się w stronę szybkich maszyn i średnia spada z ${ms(FR_PER_SECOND, 2)} do ${ms(FR_PER_FRAME, 2)}, choć gra działa tak samo. Zanim uśrednisz, sprawdź, co jest jednym wierszem.`,
    watch: 'Włącz „zapis co klatkę”. Pomarańczowy klocek Ali maleje, klocki Celiny rosną, trójkąt jedzie w lewo.',
    demo: frameDemo,
    fix: { lessonId: '5.15', text: 'Próbkowanie co klatkę i co sekundę' },
  },
];

/** Lekcja 12.11 — pułapki: DISTINCT *, pomijanie braków, „kosmetyczne” SRM. */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { CameraSpec, Demo, Trap, Vec3 } from '../../engine/types';
import { srmChiSquare } from '../../world';
import { ANCHOR_MISS, type Data, DEFAULT_CONFIG, N, NO_FIXES, buildData, fixesAt, lossySplit, report, truthOf } from './model';
import { barsActors, dupTableActors, fmtCrash, fmtMs, missingBars } from './scene';

export const TCAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 10.8, viewWidth: 16 };
const SPLIT_T = Math.round((N * (1 - DEFAULT_CONFIG.tilt)) / 2), SPLIT_C = N - SPLIT_T, SPLIT_P = srmChiSquare(SPLIT_C, SPLIT_T, 0.5).pValue;
const LEFT = { x0: -7.8, x1: -1.4, y0: -5.1, y1: 4.7 };

// ───────────── 1. DISTINCT * ─────────────
const distinctDemo: Demo<{ d: Data; key: boolean }> = {
  params: [{ id: 'klucz', label: 'Usuwaj kopie po kluczu (wyłączone: DISTINCT *)', kind: 'toggle', default: false }],
  init: (env) => ({ d: buildData(env), key: env.params.klucz === true }),
  view: ({ d, key }) => {
    const before = report(d, NO_FIXES).sessions, after = key ? report(d, { ...NO_FIXES, dedup: true }).sessions : before;
    return {
      camera: TCAM,
      actors: [
        ...barsActors('distinct', [
          { key: 'przed', label: 'wiersze', value: before, text: fmtInt(before), color: 'blue' },
          { key: 'po', label: key ? 'po kluczu' : 'DISTINCT *', value: after, text: fmtInt(after), color: key ? 'accent' : 'muted' },
        ], before * 1.15, LEFT),
        ...dupTableActors(d, [-0.8, 2.9, 6.2], 4.4, 0.75, key, false),
      ],
      caption: key ? 'Po kluczu sesja_id zostaje pierwsza kopia każdej sesji.' : 'Kopie różnią się czasem serwera, więc DISTINCT * nie widzi w nich powtórzeń.',
    };
  },
  readouts: ({ d, key }) => [{ label: 'sesje po „usunięciu kopii”', text: fmtInt(report(d, { ...NO_FIXES, dedup: key }).sessions), value: report(d, { ...NO_FIXES, dedup: key }).sessions, strong: true }],
};

// ───────────── 2. braki pominięte ─────────────
const AX = { x0: 0.6, x1: 7.4, y: -1.2, lo: 19, hi: 21 };
const missingDemo: Demo<{ d: Data }> = {
  params: [{ id: 'slaby', label: 'Braki na słabym sprzęcie', kind: 'slider', default: DEFAULT_CONFIG.miss[0] * 100, min: 0, max: 50, step: 5, format: (v) => `${fmtInt(v)}%` }],
  init: (env) => ({ d: buildData(env, { ...DEFAULT_CONFIG, miss: [Number(env.params.slaby ?? 30) / 100, DEFAULT_CONFIG.miss[1], DEFAULT_CONFIG.miss[2]] }) }),
  view: ({ d }) => {
    const m = missingBars(d), skip = report(d, fixesAt(5)).frameMean, truth = truthOf(d).frameMean;
    const xOf = (v: number): number => AX.x0 + ((Math.min(AX.hi, Math.max(AX.lo, v)) - AX.lo) / (AX.hi - AX.lo)) * (AX.x1 - AX.x0);
    const p = (v: number, dy: number): Vec3 => [xOf(v), AX.y + dy, 0.2];
    return {
      camera: TCAM,
      actors: [
        ...barsActors('braki', m.bars, 0.55, LEFT, { value: m.overall, text: `całość ${fmtPct(m.overall, 1)}`, color: 'accent' }),
        { kind: 'axis', id: 'os-ms', from: [AX.x0, AX.y, 0], to: [AX.x1, AX.y, 0], ticks: axisTicks([AX.lo, AX.hi], 4, (v) => fmtFixed(v, 1)), title: 'średni czas klatki [ms]' },
        { kind: 'blocks', id: 'srednie', shape: 'sphere', items: [
          { key: 'pom', pos: p(skip, 0), size: [0.35, 0.35, 0.35], color: 'blue', tags: ['pominiete'] },
          { key: 'pr', pos: p(truth, 0), size: [0.35, 0.35, 0.35], color: 'accent', tags: ['prawda'] },
        ] },
        { kind: 'labels', id: 'srednie-podpisy', items: [
          { key: 'pom', pos: p(skip, 1.9), text: `bez pustych: ${fmtMs(skip)}`, style: 'normal', color: 'blue', anchor: 'center' },
          { key: 'pr', pos: p(truth, 0.9), text: `prawda: ${fmtMs(truth)}`, style: 'normal', color: 'accent', anchor: 'center' },
        ] },
      ],
      caption: 'Lewo: odsetek pustych w klasach sprzętu. Prawo: średnia z niepustych i prawdziwa średnia.',
    };
  },
  readouts: ({ d }) => [
    { label: 'średnia z niepustych', text: fmtMs(report(d, fixesAt(5)).frameMean), value: report(d, fixesAt(5)).frameMean, strong: true },
    { label: 'prawdziwa średnia', text: fmtMs(truthOf(d).frameMean), value: truthOf(d).frameMean },
  ],
};

// ───────────── 3. SRM „kosmetyka” ─────────────
const RIGHT = { x0: 1.0, x1: 7.6, y0: -5.1, y1: 4.7 };
const srmDemo: Demo<{ d: Data; loss: number }> = {
  params: [{ id: 'gubi', label: 'Grupa testowa gubi sesje z awarią', kind: 'slider', default: 0, min: 0, max: 50, step: 5, format: (v) => `${fmtInt(v)}%` }],
  init: (env) => ({ d: buildData(env), loss: Number(env.params.gubi ?? 0) / 100 }),
  view: ({ d, loss }) => {
    const s = lossySplit(d, loss), e = (s.control + s.treatment) / 2, rc = s.crashC / s.control, rt = s.crashT / s.treatment;
    return {
      camera: TCAM,
      actors: [
        ...barsActors('liczebnosci', [
          { key: 'k', label: 'kontrolna', value: s.control, text: fmtInt(s.control), color: 'blue' },
          { key: 't', label: 'testowa', value: s.treatment, text: fmtInt(s.treatment), color: 'orange' },
        ], s.control * 1.2, LEFT, { value: e, text: '', color: 'accent' }),
        ...barsActors('awarie', [
          { key: 'k', label: 'awarie: kontrolna', value: rc, text: fmtCrash(rc), color: 'blue' },
          { key: 't', label: 'awarie: testowa', value: rt, text: fmtCrash(rt), color: 'orange' },
        ], 0.2, RIGHT),
      ],
      caption: 'Lewo: liczba sesji w grupach, linia przerywana — oczekiwana połowa. Prawo: odsetek awarii w grupach — spadek w testowej to tylko zgubione sesje.',
    };
  },
  readouts: ({ d, loss }) => {
    const s = lossySplit(d, loss), t = srmChiSquare(s.control, s.treatment, 0.5);
    return [
      { label: 'chi-kwadrat, wartość p', text: `${fmtFixed(t.statistic, 2)}, p = ${fmtP(t.pValue)}`, value: t.statistic, strong: true },
      { label: 'zgubione sesje z awarią', text: fmtInt(s.lost), value: s.lost },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'distinct', title: 'DISTINCT * nie usuwa kopii',
    claim: '„Usunąłem duplikaty przez `SELECT DISTINCT *`.”',
    body: 'Myśl: kopia to identyczny wiersz. Ale ponowiona wysyłka ma inny `czas_serwera` (czasem też numer próby wysyłki), więc wiersze nie są identyczne i `DISTINCT *` nic nie usuwa. Kopie usuwamy po [[klucz deduplikacji|kluczu deduplikacji]] (`sesja_id`, `zdarzenie_id`), zostawiając pierwszą. Ten sam kłopot z kopiami udającymi skupienie pokazuje lekcja 8.H2.',
    watch: 'Przełączaj „DISTINCT * / po kluczu” i patrz na drugi słupek oraz przygaszone kopie w tabeli.',
    demo: distinctDemo,
    fix: { lessonId: '0.3', text: 'poziom szczegółowości tabeli' },
  },
  {
    id: 'braki', title: 'Pominięte braki zmieniają wynik',
    claim: `„Puste wartości po prostu pomijam — to tylko ${fmtPct(ANCHOR_MISS, 1)}.”`,
    body: 'Myśl: braki zmniejszają próbę, ale nie zmieniają wyniku. Tutaj braki zależą od sprzętu (słaby gubi pomiar najczęściej), więc pomijając je, wycinamy głównie wolne sesje i średnia wychodzi za niska. W porównaniu przed/po jest gorzej: jeśli build zmienił wysyłanie telemetrii na słabym sprzęcie, „efekt” zrobią same braki. Braki przy awarii opisuje też lekcja 5.12 (utrata logów przy awarii).',
    watch: 'Przesuń suwak braków na słabym sprzęcie od 0 do 50% i patrz, jak niebieski punkt odjeżdża od prawdy.',
    demo: missingDemo,
    fix: { lessonId: '14.4', text: 'dlaczego brakuje danych' },
  },
  {
    id: 'srm', title: 'Małe SRM to nie kosmetyka',
    claim: `„SRM ${fmtInt(SPLIT_C)} / ${fmtInt(SPLIT_T)} — ${fmtNum(DEFAULT_CONFIG.tilt * 100, 1)}% różnicy, kosmetyka.”`,
    body: `Myśl: drobne odchylenie od 50 / 50 nie szkodzi. Ale przy ${fmtInt(N)} sesji rozjazd co najmniej taki (w którąkolwiek stronę) zdarza się przypadkiem bardzo rzadko (wartość p ${SPLIT_P < 0.001 ? 'poniżej 0,001' : `= ${fmtP(SPLIT_P)}`}). Kontrolę proporcji robi się w każdym teście, więc test wstrzymujemy dopiero poniżej 0,001 — tu ten próg jest przekroczony. Taki rozjazd to sygnał, że coś gubi albo dubluje sesje jednej grupy, np. awarie przed zapisem przydziału — a zgubione sesje nie są losowe. Wtedy grupa testowa wygląda stabilniej, choć build niczego nie poprawił. Co dalej z testem: lekcja 14.18.`,
    watch: 'Przesuń suwak „gubi sesje z awarią” w prawo: chi-kwadrat rośnie, a odsetek awarii w grupie testowej spada.',
    demo: srmDemo,
    fix: { lessonId: '5.23', text: 'niezgodność proporcji próby' },
  },
];

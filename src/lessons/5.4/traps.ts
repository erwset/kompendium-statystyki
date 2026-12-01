/**
 * Lekcja 5.4 — trzy pułapki ze specyfikacji:
 *   1. rytm zgodny z krokiem (suwaki okresu i kroku; najgorszy start i rozrzut wyników po startach);
 *   2. ukryty rytm w kolejności tabeli (serwery logowania nadają identyfikatory na zmianę);
 *   3. „jeden start wystarczy” (jeden grzebień nie daje rozrzutu; kilka niezależnych grzebieni daje).
 */
import { fmtCount, fmtCountCase, fmtInt, fmtList, fmtPct } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, Demo, Env, LabelItem, LineSeries, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  BAD_SERVER,
  DEFAULT_LOG,
  N_FRAMES,
  N_SESSIONS,
  PERIOD,
  SERVERS,
  SERVER_CRASH,
  SERVER_TRUTH,
  STARTS_AXIS,
  STREAM_TRAP,
  TRAP2,
  TRAP3,
  allStarts,
  crashSample,
  drawCrashes,
  drawNoise,
  expectedCrashShare,
  frameValues,
  meanOf,
  serverOf,
  shown,
  spreadOf,
  worstStarts,
  type LogConfig,
  type StartResult,
} from './model';
import { CAM_TRAP, LEFT, TRAP, X0, X1, label, msF, sesji, stage } from './scene';

// ───────────────────────────── pułapka 1: rytm zgodny z krokiem ─────────────────────────────

interface T1State {
  cfg: LogConfig;
  k: number;
  values: Float64Array;
  results: StartResult[];
}

const t1Demo: Demo<T1State> = {
  params: [
    { id: 'okres', label: 'Okres rytmu (klatki)', kind: 'slider', default: PERIOD, min: 5, max: 60, step: 1, format: (v) => `co ${fmtInt(v)} klatek` },
    { id: 'krok', label: 'Krok', kind: 'slider', default: PERIOD, min: 2, max: 60, step: 1, format: (v) => `co ${fmtInt(v)}. klatka` },
  ],
  init(env: Env): T1State {
    const period = Math.round(Number(env.params.okres ?? PERIOD));
    const k = Math.round(Number(env.params.krok ?? PERIOD));
    const cfg = { ...DEFAULT_LOG, period };
    const noise = drawNoise(env.rng(STREAM_TRAP));
    return { cfg, k, values: frameValues(noise, cfg), results: allStarts(noise, k, cfg) };
  },
  view(s): SceneSpec {
    const w = worstStarts(s.results).starts[0];
    return stage(
      {
        values: s.values,
        from: 1,
        k: s.k,
        start: w,
        starts: { results: s.results, k: s.k, count: s.k, current: w, domain: STARTS_AXIS },
        truth: meanOf(s.values),
        title: `Czas klatki (ms): rytm co ${fmtInt(s.cfg.period)}, zapis co ${fmtInt(s.k)}.`,
        startsTitle: `Średnia (ms) przy każdym starcie (krok ${fmtInt(s.k)})`,
        read: `najgorszy start: ${fmtInt(w)}`,
        caption: 'Grzebień stoi na najgorszym starcie. Słupek nad kwadratem = średnia zapisanych klatek przy tym starcie.',
        camera: CAM_TRAP,
      },
      TRAP,
    );
  },
  readouts(s): Readout[] {
    const w = worstStarts(s.results);
    const means = s.results.map((r) => r.mean);
    const sd = spreadOf(means);
    return [
      { label: 'prawda (cały log)', text: msF(meanOf(s.values), 2), value: shown(meanOf(s.values), 2), tag: 'prawda' },
      { label: w.starts.length > 1 ? `najgorszy start (jeden z ${fmtInt(w.starts.length)})` : 'najgorszy start', text: `${fmtInt(w.starts[0])}: bez szumu ${msF(w.clean, 2)}`, strong: true },
      { label: `rozrzut wyników po ${fmtCountCase(s.k, 'starcie', 'startach')}`, text: msF(sd, 3), value: shown(sd, 3), tag: 'starty', strong: true },
    ];
  },
  intro: 'Szukaj par okres–krok z dużym rozrzutem: krok równy okresowi, krok dwa razy mniejszy, krok będący wielokrotnością okresu. Potem ustaw krok bez wspólnego dzielnika z okresem.',
};

// ───────────────────────────── pułapka 2: rytm w kolejności tabeli ─────────────────────────────

interface T2State {
  k: number;
  start: number;
  crashed: Uint8Array;
}

/** Ile pierwszych sesji pokazać jako klocki. */
const ROW = 24;
const T2_AXIS: [number, number] = [0, 0.4];

const t2Demo: Demo<T2State> = {
  params: [
    { id: 'krok', label: 'Co która sesja', kind: 'slider', default: TRAP2.bad, min: 2, max: 12, step: 1, format: (v) => `co ${fmtInt(v)}.` },
    { id: 'start', label: 'Start', help: 'Od 1 do kroku; większa wartość jest przycinana do kroku.', kind: 'slider', default: BAD_SERVER + 1, min: 1, max: 12, step: 1, format: (v) => `sesja ${fmtInt(v)}` },
  ],
  init(env) {
    const k = Math.round(Number(env.params.krok ?? TRAP2.bad));
    const start = Math.min(k, Math.round(Number(env.params.start ?? BAD_SERVER + 1)));
    return { k, start, crashed: drawCrashes(env.rng(STREAM_TRAP + 2)) };
  },
  view(s): SceneSpec {
    const pitch = (X1 - X0) / ROW;
    const blocks: BlockItem[] = [];
    const labels: LabelItem[] = [
      label('tytul', [LEFT, 7.2, 0], `Tabela sesji: pierwsze ${fmtInt(ROW)} z ${fmtInt(N_SESSIONS)} (wyższy klocek = awaria)`, { style: 'title', anchor: 'left', keepLit: true }),
    ];
    for (let id = 1; id <= ROW; id++) {
      const on = id >= s.start && (id - s.start) % s.k === 0;
      const h = s.crashed[id - 1] ? 1.6 : 0.7;
      const x = X0 + (id - 0.5) * pitch;
      blocks.push({ key: id, pos: [x, 4.2 + h / 2, 0], size: [pitch * 0.7, h, 0.1], color: on ? 'orange' : 'blue', tags: on ? ['sesje', 'w-probie'] : ['sesje'], info: `sesja ${fmtInt(id)}: serwer ${SERVERS[serverOf(id)]}${s.crashed[id - 1] ? ', awaria' : ''}${on ? ' — w próbie' : ''}` });
      labels.push(label(`l${id}`, [x, 3.7, 0], SERVERS[serverOf(id)], { style: 'muted' }));
    }
    const y = linearScale(T2_AXIS, [-5.6, 0.6]);
    const bpitch = (X1 - X0) / s.k;
    const bars: BlockItem[] = [];
    for (let r = 1; r <= s.k; r++) {
      const c = crashSample(s.crashed, s.k, r);
      const v = c.crashes / c.size;
      const h = Math.max(0.03, y(Math.min(T2_AXIS[1], v)) - y(0));
      bars.push({ key: `b${r}`, pos: [X0 + (r - 0.5) * bpitch, y(0) + h / 2, 0], size: [bpitch * 0.6, h, 0.1], color: 'orange', tags: r === s.start ? ['starty', 'biezacy'] : ['starty'], info: `start ${fmtInt(r)}: ${fmtPct(v, 1)} awarii w ${sesji(c.size)}` });
      labels.push(label(`n${r}`, [X0 + (r - 0.5) * bpitch, -6.15, 0], fmtInt(r), { style: r === s.start ? 'value' : 'muted', color: r === s.start ? 'accent' : undefined }));
    }
    labels.push(
      label('tytul-startow', [LEFT, 1.5, 0], `Odsetek awarii w próbie przy każdym starcie (co ${fmtInt(s.k)}. sesja)`, { style: 'title', anchor: 'left', keepLit: true }),
      label('prawda', [X1, y(SERVER_TRUTH) + 0.35, 0], `przerywana: cała tabela, ${fmtPct(SERVER_TRUTH, 2)}`, { style: 'muted', anchor: 'right', tags: ['prawda'] }),
      label('start', [LEFT, -7.2, 0], 'numer startu (wyróżniony = bieżący)', { style: 'muted', anchor: 'left' }),
    );
    const lines: LineSeries[] = [{ key: 'prawda', points: [[X0, y(SERVER_TRUTH), 0.3], [X1, y(SERVER_TRUTH), 0.3]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] }];
    const actors: ActorSpec[] = [
      { kind: 'blocks', id: 'sesje', shape: 'box', items: blocks },
      { kind: 'blocks', id: 'starty', shape: 'box', items: bars },
      { kind: 'axis', id: 'os', from: [X0 - 0.15, y(0), 0], to: [X0 - 0.15, y(T2_AXIS[1]), 0], ticks: axisTicks(T2_AXIS, 5, (v) => fmtPct(v)), tickDir: [-1, 0, 0] },
      { kind: 'lines', id: 'kreski', series: lines },
      { kind: 'labels', id: 'podpisy', items: labels },
    ];
    return { camera: CAM_TRAP, actors, caption: 'Pomarańczowy klocek = sesja w próbie. Pod klockiem — serwer logowania, który nadał jej numer.' };
  },
  readouts(s): Readout[] {
    const c = crashSample(s.crashed, s.k, s.start);
    const servers = SERVERS.filter((_, i) => c.byServer[i] > 0);
    return [
      { label: 'odsetek awarii w próbie', text: fmtPct(c.crashes / c.size, 2), value: shown((c.crashes / c.size) * 100, 2) / 100, strong: true, tag: 'w-probie' },
      { label: 'serwery w próbie', text: fmtList([...servers]) },
      { label: 'oczekiwany odsetek przy tym starcie', text: fmtPct(expectedCrashShare(s.k, s.start), 2), value: shown(expectedCrashShare(s.k, s.start) * 100, 2) / 100 },
      { label: 'prawda (cała tabela)', text: fmtPct(SERVER_TRUTH, 2), value: SERVER_TRUTH, tag: 'prawda' },
    ];
  },
  intro: `Ustaw co ${fmtInt(TRAP2.bad)}. sesję i przesuwaj start, potem co ${fmtInt(TRAP2.good)}. sesję.`,
};

// ───────────────────────────── pułapka 3: jeden start ─────────────────────────────

interface T3State {
  m: number;
  step: number;
  /** Starty grzebieni (1…step, różne). */
  starts: number[];
  means: number[];
  truth: number;
}

const t3Demo: Demo<T3State> = {
  params: [{ id: 'grzebienie', label: 'Liczba grzebieni', help: `Łączna liczba zapisanych klatek zostaje ta sama: ${fmtInt(N_FRAMES / PERIOD)}.`, kind: 'slider', default: TRAP3.combs, min: 1, max: TRAP3.maxCombs, step: 1, format: (v) => `${fmtInt(v)} × co ${fmtInt(PERIOD * v)}. klatka` }],
  init(env) {
    const m = Math.round(Number(env.params.grzebienie ?? TRAP3.combs));
    const step = PERIOD * m;
    const values = frameValues(drawNoise(env.rng(STREAM_TRAP)), DEFAULT_LOG);
    const pool = Array.from({ length: step }, (_, i) => i + 1);
    env.rng(STREAM_TRAP + 3).shuffle(pool);
    const starts = pool.slice(0, m);
    const means = starts.map((r) => {
      let sum = 0;
      let n = 0;
      for (let f = r; f <= N_FRAMES; f += step) {
        sum += values[f - 1];
        n++;
      }
      return sum / n;
    });
    return { m, step, starts, means, truth: meanOf(values) };
  },
  view(s): SceneSpec {
    const y = linearScale(STARTS_AXIS, [-5.4, 4.6]);
    const pitch = (X1 - X0) / TRAP3.maxCombs;
    const bars: BlockItem[] = [];
    const labels: LabelItem[] = [label('tytul', [LEFT, 6.4, 0], `Średnia zapisanych klatek z każdego grzebienia (krok ${fmtInt(s.step)})`, { style: 'title', anchor: 'left', keepLit: true })];
    s.means.forEach((v, i) => {
      const x = X0 + (i + 0.5) * pitch;
      const h = Math.max(0.03, y(v) - y(STARTS_AXIS[0]));
      bars.push({ key: `g${i}`, pos: [x, y(STARTS_AXIS[0]) + h / 2, 0], size: [pitch * 0.5, h, 0.1], color: 'orange', tags: ['grzebienie'], info: `grzebień ${fmtInt(i + 1)}: start ${fmtInt(s.starts[i])}, ${msF(v, 2)}` });
      labels.push(label(`v${i}`, [x, y(v) + 0.4, 0], msF(v, 1), { style: 'value', color: 'orange' }));
      labels.push(label(`s${i}`, [x, -6.0, 0], `start ${fmtInt(s.starts[i])}`, { style: 'muted' }));
    });
    const lines: LineSeries[] = [{ key: 'prawda', points: [[X0, y(s.truth), 0.3], [X1, y(s.truth), 0.3]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] }];
    labels.push(label('prawda', [X1, 5.5, 0], `przerywana: cały log, ${msF(s.truth, 2)}`, { style: 'muted', anchor: 'right', tags: ['prawda'] }));
    const actors: ActorSpec[] = [
      { kind: 'blocks', id: 'grzebienie', shape: 'box', items: bars },
      { kind: 'axis', id: 'os', from: [X0 - 0.15, y(STARTS_AXIS[0]), 0], to: [X0 - 0.15, y(STARTS_AXIS[1]), 0], ticks: axisTicks(STARTS_AXIS, 8, (v) => fmtInt(v)), tickDir: [-1, 0, 0] },
      { kind: 'lines', id: 'kreski', series: lines },
      { kind: 'labels', id: 'podpisy', items: labels },
    ];
    return { camera: CAM_TRAP, actors, caption: `Każdy grzebień ma własny losowy start i zapisuje co ${fmtInt(s.step)}. klatkę. Słupek = średnia jednego grzebienia (ms).` };
  },
  readouts(s): Readout[] {
    const all = meanOf(s.means);
    const out: Readout[] = [
      { label: 'średnia z całego zapisu', text: msF(all, 2), value: shown(all, 2), strong: true },
      { label: 'prawda (cały log)', text: msF(s.truth, 2), value: shown(s.truth, 2), tag: 'prawda' },
    ];
    if (s.m === 1) out.push({ label: 'błąd standardowy', text: 'nie da się policzyć: jeden wynik, zero rozrzutu' });
    else {
      const sd = spreadOf(s.means) * Math.sqrt(s.m / (s.m - 1));
      const se = shown(sd, 3) / Math.sqrt(s.m);
      out.push({ label: `rozrzut między grzebieniami (${fmtCount(s.m, 'wynik', 'wyniki', 'wyników')} → dzielimy przez ${fmtInt(s.m - 1)})`, text: msF(sd, 3), value: shown(sd, 3) });
      out.push({ label: `błąd standardowy ≈ rozrzut / pierwiastek z ${fmtInt(s.m)}`, text: msF(se, 3), value: shown(se, 3), strong: true });
    }
    return out;
  },
  intro: 'Zacznij od jednego grzebienia, potem dodawaj kolejne. Zmieniaj ziarno, żeby zobaczyć inne starty.',
};

// ───────────────────────────── pułapki ─────────────────────────────

const bad = SERVER_CRASH[BAD_SERVER];
const good = SERVER_CRASH[(BAD_SERVER + 1) % SERVERS.length];

export const traps: Trap[] = [
  {
    id: '5.4-p1-rytm',
    title: 'Rytm zgodny z krokiem',
    claim: `„Zapisuję co ${fmtInt(PERIOD)}. klatkę od losowego startu. Start jest losowy, więc wynik jest jak z losowania.”`,
    body: `Losowy jest tylko start. Jeśli dane mają rytm, a krok dzieli się przez coś wspólnego z jego okresem, grzebień odwiedza tylko część faz rytmu. Wtedy wynik zależy prawie wyłącznie od startu: średnio po wszystkich startach jest dobry, ale pojedynczy zapis bywa bardzo zły. W telemetrii rytmów jest dużo: doczyt zasobów, synchronizacja sieci, zapis na dysk, cykl dnia.`,
    watch: 'Ustaw krok równy okresowi i patrz na odczyt „najgorszy start” oraz na rozrzut wyników po startach. Potem zmień krok o 1 i porównaj.',
    demo: t1Demo,
    fix: { lessonId: '5.13', text: 'Częstość i aliasing: to samo zjawisko w zapisie co określony czas' },
  },
  {
    id: '5.4-p2-tabela',
    title: 'Ukryty rytm w kolejności tabeli',
    claim: `„Biorę co ${fmtInt(TRAP2.bad)}. wiersz tabeli \`sesje\` — wiersze są w przypadkowej kolejności.”`,
    body: `Numery sesji nadają na zmianę ${fmtInt(SERVERS.length)} serwery logowania: ${fmtList([...SERVERS])}, potem znowu ${SERVERS[0]}. Serwer ${SERVERS[BAD_SERVER]} ma awarie w ${fmtPct(bad)} sesji, pozostałe w ${fmtPct(good)}. Co ${fmtInt(TRAP2.bad)}. sesja to zawsze ten sam serwer, więc zależnie od startu próba pokaże ${fmtPct(good)} albo ${fmtPct(bad)}. Co ${fmtInt(TRAP2.good)}. sesja przechodzi przez wszystkie serwery po kolei i przy każdym starcie daje średnio prawdę: (${fmtInt(SERVERS.length - 1)} × ${fmtPct(good)} + ${fmtPct(bad)}) / ${fmtInt(SERVERS.length)} = ${fmtPct(SERVER_TRUTH, 2)}. Kolejność wierszy w tabeli prawie nigdy nie jest przypadkowa: numery, czas wstawienia, partycje.`,
    watch: `Przy kroku ${fmtInt(TRAP2.bad)} przesuwaj start i patrz na odczyt „serwery w próbie”. Potem ustaw krok ${fmtInt(TRAP2.good)}.`,
    demo: t2Demo,
    fix: { lessonId: '5.21', text: 'Podpróbka z dużej bazy: sposoby, które nie zależą od kolejności wierszy' },
  },
  {
    id: '5.4-p3-jeden-start',
    title: 'Jeden start wystarczy, bo jest losowy',
    claim: '„Start wylosowałem, więc wynik jest losowy jak w każdej próbie. Błąd policzę zwykłym wzorem z odchylenia w próbie.”',
    body: `Zwykły wzór na błąd standardowy zakłada prostą próbę losową. W zapisie systematycznym z rytmem cała niepewność siedzi w jednym losowaniu — starcie — a z jednego wyniku rozrzutu nie policzysz. Lekarstwo: kilka niezależnych grzebieni, każdy z własnym losowym startem i dłuższym krokiem (np. ${fmtInt(TRAP3.combs)} grzebienie co ${fmtInt(PERIOD * TRAP3.combs)} klatek zamiast jednego co ${fmtInt(PERIOD)}). Ta sama liczba zapisów, a rozrzut między grzebieniami pokazuje, jak bardzo wynik zależy od startu. Uwaga: przy rzadkim, ostrym rytmie grzebienie zwykle i tak omijają skoki — rozrzut wychodzi wtedy mały, a wynik zaniżony. Dlatego rytm lepiej rozbić krokiem bez wspólnego dzielnika albo zapisem losowym.`,
    watch: 'Przy jednym grzebieniu odczyt błędu standardowego mówi, że nie da się go policzyć. Dodawaj grzebienie i zmieniaj ziarno: zobacz, co się dzieje, gdy któryś grzebień trafi w skoki.',
    demo: t3Demo,
    fix: { lessonId: '6.9', text: 'Niepewność z danych zależnych: bootstrap grupowy i blokowy' },
  },
];


/**
 * Lekcja 1.15 — pułapki („kiedy to kłamie"):
 *   1. więcej próbek w wokselu ≠ więcej graczy — jedna sesja AFK przejmuje najgorętszy woksel (scena 3D),
 *   2. dwie mapy ciepła z własnymi skalami kolorów wyglądają tak samo, choć ruch spadł (scena płaska, z góry).
 */
import { fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Demo, LabelItem, LiveFormula, Readout, Trap } from '../../engine/types';
import {
  AFK,
  ARENA,
  ARENA_SIZE,
  BALCONY_FLOOR,
  DAYS,
  DEFAULT_CLOUD,
  STREAM_MAIN,
  STREAM_TRAP_DAY2,
  STREAM_TRAP_SESSIONS,
  TRAP_SESSIONS,
  TRAP_VOX,
  drawAfk,
  drawCloud,
  drawSessions,
  topCounts,
  voxelSessions,
  type V3,
} from './model';
import { CAM_MAIN, arenaLabels, buildScene, label, m, probek, sesji } from './scene';

// ───────────────────────────── 1. próbki to czas, nie ludzie ─────────────────────────────

interface Cell {
  key: string;
  center: V3;
  count: number;
  sessions: number;
}

export interface AfkState {
  afk: boolean;
  cells: Cell[];
}

/** Wszystkie komórki o największej wartości pola (remisy razem). */
function topCells(cells: Cell[], by: 'count' | 'sessions'): Cell[] {
  let best = 0;
  for (const c of cells) best = Math.max(best, c[by]);
  return cells.filter((c) => c[by] === best);
}

const tieNote = (k: number): string => (k > 1 ? ` (jeden z ${fmtInt(k)} takich)` : '');

const afkDemo: Demo<AfkState> = {
  params: [{ id: 'afk', label: 'Dodaj jedną sesję AFK', help: 'Jeden gracz stoi bez ruchu w rogu balkonu.', kind: 'toggle', default: false }],
  intro: `Te same próbki z popołudnia co w krokach, rozdzielone na ${sesji(TRAP_SESSIONS)} graczy. Przełącznik dokłada jedną sesję gracza, który odszedł od klawiatury (AFK) i zostawił awatara w rogu balkonu: ${probek(AFK.n)}. Woksele mają bok ${m(TRAP_VOX, 0)}.`,
  init(env) {
    const afk = env.params.afk === true;
    const base = drawCloud(env.rng(STREAM_MAIN));
    const ses = drawSessions(env.rng(STREAM_TRAP_SESSIONS), base.length / 3);
    let pts = base;
    let ids: ArrayLike<number> = ses;
    if (afk) {
      const extra = drawAfk(env.rng(STREAM_TRAP_SESSIONS + 1));
      pts = new Float64Array(base.length + extra.length);
      pts.set(base);
      pts.set(extra, base.length);
      const all = new Int32Array(pts.length / 3);
      all.set(ses);
      all.fill(TRAP_SESSIONS, ses.length);
      ids = all;
    }
    return { afk, cells: voxelSessions(pts, ids, TRAP_VOX) };
  },
  view(s) {
    const hot = topCells(s.cells, 'count');
    const h = hot[0];
    const top = h.count;
    const items: BlockItem[] = s.cells.map((c) => {
      const share = c.count / top;
      const isHot = c.count === top;
      return {
        key: c.key,
        pos: c.center,
        size: TRAP_VOX * 0.94,
        color: isHot ? 'orange' : share >= 0.5 ? 'blue' : 'blueSoft',
        opacity: isHot ? 0.85 : 0.1 + 0.7 * share,
        tags: isHot ? ['najgoretszy'] : ['woksele'],
        info: `woksel: ${probek(c.count)}, ${sesji(c.sessions)}`,
      };
    });
    const labels: LabelItem[] = [
      ...arenaLabels(BALCONY_FLOOR).slice(0, 1),
      label('goracy', [ARENA.min[0], ARENA.max[1] + 0.5, ARENA.min[2]], `najgorętszy woksel${tieNote(hot.length)}: ${probek(h.count)}, ${sesji(h.sessions)}`, {
        anchor: 'left',
        style: 'value',
        color: 'orange',
        tags: ['najgoretszy'],
      }),
    ];
    return buildScene({ camera: CAM_MAIN, balcony: BALCONY_FLOOR, plateOpacity: 0.15, voxels: items, labels, caption: 'Woksele: im więcej próbek, tym ciemniejszy klocek. Pomarańczowy klocek to woksel z największą liczbą próbek.' });
  },
  readouts(s): Readout[] {
    const hot = topCells(s.cells, 'count')[0];
    const busy = topCells(s.cells, 'sessions')[0];
    return [
      { label: 'najgorętszy woksel: próbki', text: fmtInt(hot.count), value: hot.count, tag: 'najgoretszy', strong: true },
      { label: 'najgorętszy woksel: różne sesje', text: fmtInt(hot.sessions), value: hot.sessions, tag: 'najgoretszy', strong: true },
      { label: 'najwięcej różnych sesji w jednym wokselu', text: fmtInt(busy.sessions), value: busy.sessions },
      { label: 'ten woksel: próbki', text: fmtInt(busy.count), value: busy.count },
    ];
  },
};

// ───────────────────────────── 2. każda mapa ma własną skalę ─────────────────────────────

export interface ScaleState {
  shared: boolean;
  days: Array<{ n: number; counts: Int32Array; nx: number; nz: number; max: number }>;
}

/** Scena płaska: dwie mapy z góry obok siebie (tylna ściana Areny u góry każdej mapy). */
const MAP_GAP = 2;
const MAP_X0 = [-ARENA_SIZE[0] - MAP_GAP / 2, MAP_GAP / 2];
const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 2 * ARENA_SIZE[0] + MAP_GAP + 1.4, orbit: false };

const scaleDemo: Demo<ScaleState> = {
  params: [{ id: 'wspolna', label: 'Wspólna skala kolorów', help: 'Wyłączone: każda mapa od zera do własnego maksimum.', kind: 'toggle', default: false }],
  intro: `Dwie mapy ciepła z góry, kratki ${m(TRAP_VOX, 0)} × ${m(TRAP_VOX, 0)}: dzień 1 ma ${probek(DAYS[0])}, dzień 2 — ${probek(DAYS[1])}, a rozkład pozycji jest ten sam. Przełączaj skalę kolorów.`,
  init(env) {
    const shared = env.params.wspolna === true;
    const clouds = [drawCloud(env.rng(STREAM_MAIN), { ...DEFAULT_CLOUD, n: DAYS[0] }), drawCloud(env.rng(STREAM_TRAP_DAY2), { ...DEFAULT_CLOUD, n: DAYS[1] })];
    return {
      shared,
      days: clouds.map((c, k) => {
        const t = topCounts(c, TRAP_VOX);
        let max = 0;
        for (const v of t.counts) max = Math.max(max, v);
        return { n: DAYS[k], ...t, max };
      }),
    };
  },
  view(s) {
    const common = Math.max(...s.days.map((d) => d.max));
    const blocks: BlockItem[] = [];
    const labels: LabelItem[] = [];
    const H = ARENA_SIZE[2];
    s.days.forEach((d, k) => {
      const scale = s.shared ? common : d.max;
      for (let ix = 0; ix < d.nx; ix++) {
        for (let iz = 0; iz < d.nz; iz++) {
          const c = d.counts[ix * d.nz + iz];
          if (c === 0) continue;
          const share = c / scale;
          blocks.push({
            key: `${k}:${ix},${iz}`,
            pos: [MAP_X0[k] + (ix + 0.5) * TRAP_VOX, H / 2 - (iz + 0.5) * TRAP_VOX, 0],
            size: [TRAP_VOX * 0.96, TRAP_VOX * 0.96, 0.05],
            color: share >= 0.5 ? 'blue' : 'blueSoft',
            opacity: 0.06 + 0.9 * share,
            tags: [`dzien-${k + 1}`],
            info: `dzień ${fmtInt(k + 1)}: ${probek(c)} w kratce`,
          });
        }
      }
      const cx = MAP_X0[k] + ARENA_SIZE[0] / 2;
      labels.push(label(`tytul-${k}`, [cx, H / 2 + 0.6, 0.1], `dzień ${fmtInt(k + 1)}: ${probek(d.n)}`, { anchor: 'bottom', style: 'title', tags: [`dzien-${k + 1}`] }));
      labels.push(label(`max-${k}`, [cx, -H / 2 - 0.6, 0.1], `najwięcej w kratce: ${fmtInt(d.max)}`, { anchor: 'top', style: 'value', tags: [`dzien-${k + 1}`] }));
    });
    labels.push(label('skala', [0, -H / 2 - 2.2, 0.1], s.shared ? `skala wspólna: od 0 do ${fmtInt(common)} próbek w kratce` : 'skala własna: każda mapa od 0 do swojego maksimum', { anchor: 'top', style: 'muted' }));
    const actors: ActorSpec[] = [
      ...MAP_X0.map((x0, k): ActorSpec => ({ kind: 'plane', id: `tlo-${k}`, center: [x0 + ARENA_SIZE[0] / 2, 0, -0.1], size: [ARENA_SIZE[0], H], normal: 'z', color: 'floor', outline: true })),
      { kind: 'blocks', id: 'kratki', shape: 'box', items: blocks },
      { kind: 'labels', id: 'podpisy', items: labels },
    ];
    return {
      camera: FLAT,
      actors,
      caption: 'Dwie mapy z góry; u góry każdej mapy tylna ściana Areny, u dołu wejście. Ciemniejsza i mniej przezroczysta kratka = więcej próbek.',
    };
  },
  readouts(s): Readout[] {
    const [a, b] = s.days;
    return [
      { label: 'dzień 1: najwięcej próbek w kratce', text: fmtInt(a.max), value: a.max, tag: 'dzien-1' },
      { label: 'dzień 2: najwięcej próbek w kratce', text: fmtInt(b.max), value: b.max, tag: 'dzien-2' },
      { label: 'skala kolorów', text: s.shared ? 'wspólna' : 'własna każdej mapy', strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const [a, b] = s.days;
    const r = b.max / a.max;
    return [
      {
        result: { label: 'kolor najgorętszej kratki dnia 2 przy wspólnej skali', value: r, text: fmtPct(r), tag: 'dzien-2' },
        expr: [{ label: 'najwięcej próbek w kratce w dniu 2', value: b.max, text: fmtInt(b.max), tag: 'dzien-2' }, '/', { label: 'najwięcej próbek w kratce w dniu 1', value: a.max, text: fmtInt(a.max), tag: 'dzien-1' }],
        note: 'Przy skali własnej ta kratka ma pełny kolor (100%), tak jak najgorętsza kratka dnia 1.',
      },
    ];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

export const traps: Trap[] = [
  {
    id: 'probki-to-nie-gracze',
    title: 'Więcej próbek to nie więcej graczy',
    claim: '„W tym wokselu jest najwięcej próbek, więc tam stoi najwięcej graczy.”',
    body: `Kusi, bo mapa ciepła wygląda jak mapa tłumu. Ale próbka to chwila, a nie człowiek: zapis pozycji co stały odstęp czasu. Woksel liczy więc czas spędzony w danym miejscu przez wszystkich razem. Jeden gracz, który stał w miejscu przez całe popołudnie, daje tyle próbek co setka przechodniów.\n\nW pokazie ${probek(AFK.n)} jednej sesji AFK przejmuje najgorętszy woksel, choć to jedna osoba. Żeby mówić o ludziach, licz różne sesje w wokselu (w SQL \`COUNT(DISTINCT sesja)\`), a nie wiersze.`,
    watch: 'Włącz sesję AFK. Pomarańczowy klocek przeskakuje do rogu balkonu, a reszta mapy blednie, bo skala kolorów idzie od zera do nowego maksimum. Porównaj w odczytach liczbę próbek i liczbę różnych sesji w najgorętszym wokselu.',
    demo: afkDemo,
    fix: { lessonId: '12.2', text: 'mapy ciepła znormalizowane przez sesje i czas' },
  },
  {
    id: 'wlasna-skala',
    title: 'Każda mapa ma własną skalę kolorów',
    claim: '„Mapy z dwóch dni wyglądają tak samo, więc ruch w Arenie się nie zmienił.”',
    body: `Kusi, bo obie mapy wyglądają prawie tak samo: ta sama plama w tym samym miejscu i ten sam pełny kolor w środku. Ale pulpit zwykle maluje każdą mapę od zera do jej własnego maksimum. Najgorętsza kratka ma pełny kolor zawsze, czy leży w niej sto próbek, czy pięć. Taka mapa pokazuje kształt rozkładu, a nie liczbę próbek.\n\nW pokazie dzień 2 ma ${krotnie(DAYS[0] / DAYS[1])} mniej próbek niż dzień 1, a przy skali własnej obie mapy mają tę samą plamę przy wejściu i ten sam pełny kolor w środku. Porównując mapy, ustal jedną skalę dla obu albo pokazuj udziały (odsetek próbek w kratce) i dopisz liczbę próbek.`,
    watch: 'Włącz wspólną skalę: mapa dnia 2 blednie, bo jej najgorętsza kratka ma kilka razy mniej próbek niż najgorętsza kratka dnia 1. Odczyty i wzór pokazują maksimum każdej mapy.',
    demo: scaleDemo,
    fix: { lessonId: '12.4', text: 'porównywanie map ciepła z dwóch okresów' },
  },
];

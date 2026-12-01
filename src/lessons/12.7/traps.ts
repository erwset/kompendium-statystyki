/** Lekcja 12.7 — pułapki: gęstość zamiast tempa, koperta z rozsiania równomiernego, woksele bez poprawki. */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, krotnie } from '../../engine/format';
import type { Demo, Env, Trap } from '../../engine/types';
import { ZONES, boxVolume, exposureEvents, tunnelScenario, zoneBox } from '../../world';
import { BASE, CLUSTER_N, STREAM_WEEK, TUNNEL_K, makeWorld, voxelOnStairs, type Correction, type World, type ZoneRow } from './model';
import { CAM_FLAT_ARENA, CAM_FLAT_CHART, radiiText, sceneOf, wokseli } from './scene';

const CAM_FLAT_STATION = { mode: 'ortho' as const, position: [3, 22, 26] as [number, number, number], target: [1, 3, 0] as [number, number, number], viewHeight: 21, viewWidth: 27 };

/** Wartości oczekiwane (bez losowania liczby błędów) w świecie „bardziej awaryjny” albo „bardziej zatłoczony”. */
export function expectedRows(env: Env, variant: 'riskier' | 'busier'): ZoneRow[] {
  const d = exposureEvents(tunnelScenario(variant, TUNNEL_K), env.rng(STREAM_WEEK));
  return ZONES.map((z) => {
    const events = d.truth.expectedByZone[z.id], hours = d.truth.exposureSeconds[z.id] / 3600, rate = d.truth.ratePerHour[z.id], volume = boxVolume(zoneBox(z.id));
    return { id: z.id, name: z.name, volume, events, hours, perVolume: events / volume, rate, lo: rate, hi: rate, rateShown: rate, rr: NaN };
  });
}

const gestosc: Demo<{ rows: ZoneRow[] }> = {
  params: [{ id: 'swiat', label: 'Świat', kind: 'choice', default: 'busier', options: [{ value: 'busier', label: 'Tunel bardziej zatłoczony' }, { value: 'riskier', label: 'Tunel bardziej awaryjny' }] }],
  init: (env) => ({ rows: expectedRows(env, env.params.swiat === 'riskier' ? 'riskier' : 'busier') }),
  view: (s, env) => sceneOf({ w: makeWorld(env), mode: 'station', rows: s.rows, overall: 0, vol: 1, rate: 1, camera: CAM_FLAT_STATION, caption: 'Wartości oczekiwane. Lewy słupek: błędy na m³; prawy: błędy na godzinę obecności.' }),
  readouts: (s) => {
    const t = s.rows.find((r) => r.id === 'tunel')!;
    return [
      { label: 'Tunel: oczekiwane błędy w tygodniu', text: fmtFixed(t.events, 1), value: t.events },
      { label: 'Tunel: na m³', text: fmtFixed(t.perVolume, 3), value: t.perVolume },
      { label: 'Tunel: na godzinę obecności', text: fmtFixed(t.rate, 2), value: t.rate, strong: true },
    ];
  },
};

interface KState { w: World; done: number; uni: number; mot: number }
const WORLDS = 20;
const skupienie: Demo<KState> = {
  params: [{ id: 'skupisko', label: 'Skupisko na schodach', kind: 'toggle', default: false }],
  init: (env) => ({ w: makeWorld(env, { ...BASE, clusterN: env.params.skupisko ? CLUSTER_N : 0 }), done: 0, uni: 0, mot: 0 }),
  view: (s) => sceneOf({ w: s.w, mode: 'arena', chart: { r: -1, uni: true, mot: true }, chartOnly: true, camera: CAM_FLAT_CHART, caption: 'Linia wyniku = błędy; przerywane = koperta równomierna; ciągłe niebieskie = koperta z ruchu.' }),
  readouts: (s) => {
    const out = [{ label: 'Ponad kopertą równomierną', text: radiiText(s.w.ripley.aboveUni) }, { label: 'Ponad kopertą z ruchu', text: radiiText(s.w.ripley.aboveMot), strong: true }];
    if (s.done > 0) out.push(
      { label: 'Światy ponad kopertą równomierną przy choć jednym r', text: `${fmtInt(s.uni)} z ${fmtInt(s.done)}` },
      { label: 'Światy ponad kopertą z ruchu przy choć jednym r', text: `${fmtInt(s.mot)} z ${fmtInt(s.done)}`, strong: true },
    );
    return out;
  },
  actions: [{
    id: 'swiaty', label: `Powtórz w ${fmtInt(WORLDS)} światach`,
    *run(s, env) {
      let cur = { ...s, done: 0, uni: 0, mot: 0 };
      for (let i = 1; i <= WORLDS; i++) {
        const w = makeWorld(makeEnv(env.seed * 100 + i, {}), { ...BASE, clusterN: env.params.skupisko ? CLUSTER_N : 0 });
        cur = { ...cur, done: i, uni: cur.uni + (w.ripley.aboveUni.length > 0 ? 1 : 0), mot: cur.mot + (w.ripley.aboveMot.length > 0 ? 1 : 0) };
        if (i < WORLDS) yield cur;
      }
      return cur;
    },
    progress: (s) => s.done / WORLDS,
  }],
};

const woksele: Demo<{ w: World }> = {
  params: [{ id: 'poprawka', label: 'Poprawka', kind: 'choice', default: 'none', options: [{ value: 'none', label: 'brak' }, { value: 'bonferroni', label: 'Bonferroni' }, { value: 'bh', label: 'Benjamini–Hochberg' }] }],
  init: (env) => ({ w: makeWorld(env) }),
  view: (s, env) => sceneOf({ w: s.w, mode: 'arena', controls: 1, voxels: String(env.params.poprawka) as Correction, camera: CAM_FLAT_ARENA, caption: 'Arena z góry. Jasne sześciany: p < 0,05 bez poprawki; obwódka: zostają po wybranej poprawce.' }),
  readouts: (s, env) => {
    const v = s.w.vox, hot = v.hot[String(env.params.poprawka) as Correction];
    return [
      { label: 'Testowane woksele', text: fmtInt(v.cells.length) },
      { label: 'Gorące po wybranej poprawce', text: wokseli(hot.length), value: hot.length, strong: true },
      { label: 'Z nich na schodach', text: fmtInt(hot.filter((c) => voxelOnStairs(v.grid, c)).length) },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'gestosc', title: 'Gęsto to nie to samo co ryzykownie',
    claim: '„Najwięcej błędów na metr sześcienny = najgorsze miejsce.”',
    body: 'Myśl: gęstość zdarzeń mówi, gdzie jest problem. Błąd: błędy na m³ = tempo na godzinę × godziny obecności na m³. Mała, zatłoczona strefa świeci na mapie zawsze, nawet gdy fizyka działa w niej tak samo jak gdzie indziej. Dwa światy z tej samej Stacji dają w Tunelu tyle samo błędów: w jednym fizyka psuje się częściej, w drugim gracze stoją tam dłużej.',
    watch: `Przełączaj świat: słupek na m³ nad Tunelem stoi w miejscu, a słupek na godzinę jest w świecie „bardziej awaryjnym” ${krotnie(TUNNEL_K)} wyższy.`,
    demo: gestosc,
    fix: { lessonId: '12.2', text: 'Mapa tempa i próg obecności' },
  },
  {
    id: 'koperta', title: 'Koperta, która nie wie o tłumie',
    claim: '„K Ripleya wychodzi ponad kopertę — błędy się skupiają.”',
    body: 'Myśl: koperta to świat bez skupiania. Błąd: koperta z równomiernego rozsiania zakłada, że gracze są wszędzie po równo. Każdy tłum — przy tablicy, przy wejściu, w kolejce — „skupia” zdarzenia względem pustej przestrzeni. Świat bez skupiania w telemetrii to błędy tam, gdzie są ludzie: koperta z punktów kontrolnych.',
    watch: `Wyłącz skupisko na schodach i kliknij „Powtórz w ${fmtInt(WORLDS)} światach”: przeciw kopercie równomiernej „skupienie” wychodzi w większości światów, przeciw kopercie z ruchu — rzadko, mniej więcej tyle, ile fałszywych alarmów dopuszcza koperta przy kilku promieniach naraz.`,
    demo: skupienie,
    fix: { lessonId: '3.6', text: 'Proces Poissona i skupianie' },
  },
  {
    id: 'woksele', title: 'Gorące woksele bez poprawki',
    claim: '„Gorące woksele bez poprawki: kilka, więc kilka miejsc do naprawy.”',
    body: 'Myśl: p < 0,05 w wokselu = problem w wokselu. Błąd: w Arenie testujemy setki wokseli naraz; przy tylu testach kilka „gorących” wychodzi z samego przypadku. Poprawka Bonferroniego albo procedura Benjaminiego–Hochberga zostawia tylko te, których przypadek nie tłumaczy.',
    watch: 'Przełączaj poprawkę: brak, Bonferroni, Benjamini–Hochberg. Patrz, które woksele zostają i gdzie leżą.',
    demo: woksele,
    fix: { lessonId: '7.8', text: 'Wiele porównań i procedura Benjaminiego–Hochberga' },
  },
];

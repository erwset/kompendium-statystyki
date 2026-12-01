/**
 * Lekcja 8.B7 — pułapki: (1) „Mood nic nie wykazał, więc mediana się nie zmieniła” (moc), (2) „remisy na medianie to szczegół techniczny”.
 * Każdy pokaz losuje własne światy (strumienie 21–23).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { dotRows, flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout, Trap } from '../../engine/types';
import { median } from '../../stats/describe';
import type { Rng } from '../../stats/rng';
import { ALPHA, HOL_ROUNDS, POWER_DROP, POWER_N, POWER_WORLDS, holData, moodFastP, moodP, moodTable, mwFastP, powerWorld, TIES_LABEL, type Data, type Ties } from './model';
import { holActors } from './scene';

const CAM = flatCamera(22, 12, [0, 0.5, 0]);
const BAND = { x0: -10, x1: 10, y0: -1.6, y1: 6.2 };
const CHUNK = 50;
const share = (part: number, total: number): number => part / Math.max(1, total);

// ───────────────────────────── pułapka 1: brak istotności to brak dowodu ─────────────────────────────

const T1_DOMAIN: [number, number] = [0, 16];
const clampTo = (xs: ArrayLike<number>, hi: number): number[] => Array.from(xs, (x) => Math.min(x, hi));

interface PowerState {
  n: number;
  before: number[];
  after: number[];
  worlds: { done: number; mood: number; mw: number } | null;
}

const powerDemo: Demo<PowerState> = {
  intro: `Naprawdę mediana ładowania spadła o ${fmtPct(1 - POWER_DROP)}, więc „alarm” jest tu trafną odpowiedzią. Ustaw liczebność obu grup i puść ${fmtInt(POWER_WORLDS)} światów: zobaczysz, w ilu z nich każdy test ten spadek zauważa.`,
  params: [{ id: 'n', label: 'sesji w każdej grupie', kind: 'slider', default: POWER_N[0], values: [...POWER_N], format: (v) => fmtInt(v) }],
  init: (env: Env) => {
    const n = Number(env.params.n);
    const w = powerWorld(env.rng(21), n);
    return { n, before: Array.from(w.x), after: Array.from(w.y), worlds: null };
  },
  view: (s) => {
    const rows = dotRows({ id: 'p1', groups: [{ values: clampTo(s.before, T1_DOMAIN[1]), color: 'blue', name: 'przed' }, { values: clampTo(s.after, T1_DOMAIN[1]), color: 'orange', name: 'po' }], domain: T1_DOMAIN, band: BAND, axisTitle: 'czas ładowania (s)', block: 0.2 });
    const labels: LabelItem[] = s.worlds
      ? [{ key: 'w', pos: [BAND.x0, BAND.y0 - 1.3, 0], text: `${fmtInt(s.worlds.done)} światów: Mood wykrywa spadek w ${fmtPct(share(s.worlds.mood, s.worlds.done), 1)}, Mann–Whitney w ${fmtPct(share(s.worlds.mw, s.worlds.done), 1)}`, style: 'value', anchor: 'left' }]
      : [];
    return { camera: CAM, actors: [...rows.actors, { kind: 'labels', id: 'p1-swiaty', items: labels }], caption: 'Jeden świat, w którym mediana naprawdę spadła; sesje „po” leżą nieco bliżej zera.' };
  },
  readouts: (s) => {
    const out: Readout[] = [
      { label: 'mediana przed (ten świat)', text: `${fmtFixed(median(s.before), 2)} s` },
      { label: 'mediana po (ten świat)', text: `${fmtFixed(median(s.after), 2)} s` },
      { label: 'p testu Mooda (ten świat)', text: fmtP(moodFastP(s.before, s.after)) },
      { label: 'p Manna–Whitneya (ten świat)', text: fmtP(mwFastP(s.before, s.after)) },
    ];
    if (s.worlds) {
      out.push({ label: 'spadek wykryty przez test Mooda', text: fmtPct(share(s.worlds.mood, s.worlds.done), 1), value: share(s.worlds.mood, s.worlds.done), strong: true });
      out.push({ label: 'spadek wykryty przez Manna–Whitneya', text: fmtPct(share(s.worlds.mw, s.worlds.done), 1), value: share(s.worlds.mw, s.worlds.done) });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(POWER_WORLDS)} światów`,
      run: function* (s, env) {
        const rng: Rng = env.rng(22);
        let w = { done: 0, mood: 0, mw: 0 };
        for (let i = 0; i < POWER_WORLDS; i++) {
          const d = powerWorld(rng, s.n);
          w = { done: w.done + 1, mood: w.mood + (moodFastP(d.x, d.y) < ALPHA ? 1 : 0), mw: w.mw + (mwFastP(d.x, d.y) < ALPHA ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < POWER_WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / POWER_WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: remisy na medianie ─────────────────────────────

interface TiesState {
  round: number;
  ties: Ties;
  data: Data;
}

const tiesDemo: Demo<TiesState> = {
  intro: 'Te same czasy klatki Holu, zapisane z różną dokładnością. Przy drobnym zapisie żadna sesja nie leży na wspólnej medianie; przy grubym wiele ich ląduje dokładnie na niej. Zmieniaj zaokrąglenie i regułę remisów i patrz na wartość p.',
  params: [
    { id: 'round', label: 'zaokrąglenie zapisu', kind: 'slider', default: HOL_ROUNDS[2], values: HOL_ROUNDS, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'ties', label: 'reguła remisów', kind: 'choice', default: 'below', options: (['below', 'above', 'ignore'] as Ties[]).map((t) => ({ value: t, label: TIES_LABEL[t] })) },
  ],
  init: (env: Env) => {
    const r = Number(env.params.round);
    const round = HOL_ROUNDS.includes(r) ? r : HOL_ROUNDS[0];
    const ties = env.params.ties === 'above' || env.params.ties === 'ignore' ? env.params.ties : 'below';
    return { round, ties, data: holData(round) };
  },
  view: (s) => ({ camera: CAM, actors: holActors(s.data, s.ties, 'p2'), caption: 'Pełne klocki leżą powyżej wspólnej mediany, blade nie powyżej; szare to remisy pominięte.' }),
  readouts: (s) => {
    const t = moodTable(s.data.before, s.data.after, s.ties);
    return [
      { label: 'wspólna mediana', text: `${fmtNum(t.grand, 2)} ms`, value: t.grand },
      { label: 'sesje dokładnie na medianie', text: fmtInt(t.tied), value: t.tied },
      { label: 'tabela przed (powyżej / nie powyżej)', text: `${fmtInt(t.up1)} / ${fmtInt(t.down1)}`, value: t.up1 },
      { label: 'tabela po (powyżej / nie powyżej)', text: `${fmtInt(t.up2)} / ${fmtInt(t.down2)}`, value: t.up2 },
      { label: 'wartość p testu Mooda', text: fmtP(moodP(t)), value: moodP(t), strong: true },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'mood-nic-nie-wykazal',
    title: 'Brak istotności to brak dowodu',
    claim: '„Mood nic nie wykazał, więc mediana się nie zmieniła.”',
    body: 'Kusi, bo test „od median” powinien znać się na medianach, więc jego milczenie brzmi jak wyrok. Ale Mood widzi z każdej sesji tylko „powyżej” albo „nie powyżej”, więc jest słaby: przy małej liczbie sesji przeocza nawet prawdziwy, wyraźny spadek. Brak istotności to brak dowodu, a nie dowód braku (zob. 7.12).',
    watch: `Zostaw ${fmtInt(POWER_N[0])} sesji w każdej grupie i puść ${fmtInt(POWER_WORLDS)} światów: spadek jest prawdziwy, a oba testy przeoczają go w większości światów, Mood częściej niż Mann–Whitney. Potem ustaw ${fmtInt(POWER_N[2])} i ${fmtInt(POWER_N[3])} sesji i puść światy jeszcze raz.`,
    demo: powerDemo,
    fix: { lessonId: '7.3', text: 'Moc testu: ile sesji trzeba, żeby wykryć taką zmianę.' },
  },
  {
    id: 'remisy-na-medianie',
    title: 'Remisy na medianie to nie szczegół',
    claim: '„Remisy na medianie to szczegół techniczny.”',
    body: 'Kusi, bo przy dokładnych pomiarach remisów nie ma. Ale przy zaokrąglonym zapisie wiele sesji ląduje dokładnie na wspólnej medianie, a reguła ich przydziału może przestawić wynik z „nic” na „bardzo istotne”. Regułę trzeba ustalić przed obejrzeniem danych; wybór po fakcie to jedna z rozwidlających się ścieżek (zob. 7.9).',
    watch: `Ustaw zaokrąglenie ${fmtNum(HOL_ROUNDS[2], 1)} ms i przełączaj regułę remisów: ta sama próba daje p poniżej ${fmtPct(ALPHA)} albo bardzo wysokie. Przy ${fmtNum(HOL_ROUNDS[0], 1)} ms reguła nie ma znaczenia.`,
    demo: tiesDemo,
    fix: { lessonId: '7.9', text: 'Ogród rozwidlających się ścieżek: reguły ustalamy przed obejrzeniem danych.' },
  },
];

/** Lekcja 5.9 — pułapki: liczenie wierszy po filtrze, waga wpisana na sztywno, jedna wielka waga. */
import { fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, CameraSpec, Demo, SceneSpec, Trap } from '../../engine/types';
import { ZONES } from '../../world';
import {
  CHANGE_DAY, ERROR_COUNT, HEAVY_P_RARE, HEAVY_P_REGULAR, HEAVY_REGULAR, HEAVY_WORLDS, MEAN_NORMAL, MS_DIGITS, NORMAL_COUNT, P_AFTER, P_NORMAL,
  STREAM_TRAP_DAYS, STREAM_TRAP_HEAVY, TRAP_DAYS, ZONE_EVENTS, type HeavyWorld, type PeriodDay, drawHeavyWorlds, drawPeriod, heavyKish, meanOf, spreadOf, zoneRows, zoneTotal,
} from './model';

const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 9, viewWidth: 13 };
const AX = -4.6, Y0 = -3, H = 6;
const zoneName = (id: string): string => ZONES.find((z) => z.id === id)?.name ?? id;

// ─────────────── 1. COUNT(*) po filtrze ───────────────

const Z_MAX = 200_000;
const arena = ZONE_EVENTS.find((z) => z.zone === 'arena')!, tunel = ZONE_EVENTS.find((z) => z.zone === 'tunel')!;
const factor = (z: { normal: number; errors: number }): number => zoneTotal(z) / zoneRows(z);

const zonesDemo: Demo<{ rows: boolean }> = {
  params: [{ id: 'rows', label: 'Licz wiersze zamiast sumować wagi', kind: 'toggle', default: false }],
  init: (env) => ({ rows: env.params.rows === true }),
  view: (s): SceneSpec => {
    const yOf = (v: number): number => (v / Z_MAX) * H;
    const actors: ActorSpec[] = [
      { kind: 'axis', id: 'os', from: [AX, Y0, 0], to: [AX, Y0 + H, 0], ticks: axisTicks([0, Z_MAX], 4, fmtInt), tickDir: [-1, 0, 0], title: s.rows ? 'wierszy' : 'zdarzeń (suma wag)' },
      { kind: 'blocks', id: 'slupki', shape: 'box', items: ZONE_EVENTS.map((z, i) => {
        const v = s.rows ? zoneRows(z) : zoneTotal(z), h = Math.max(0.001, yOf(v));
        return { key: z.zone, pos: [-3.6 + i * 1.6, Y0 + h / 2, 0], size: [0.9, h, 0.2], color: s.rows ? 'orangeSoft' : 'orange', tags: [z.zone], info: `${zoneName(z.zone)}: ${fmtInt(z.normal)} zwykłych, ${fmtInt(z.errors)} błędów` };
      }) },
      { kind: 'labels', id: 'podpisy', items: ZONE_EVENTS.flatMap((z, i) => {
        const v = s.rows ? zoneRows(z) : zoneTotal(z);
        return [
          { key: `v-${z.zone}`, pos: [-3.6 + i * 1.6, Y0 + yOf(v) + 0.3, 0.2] as [number, number, number], text: fmtInt(v), style: 'value' as const, anchor: 'bottom' as const },
          { key: `n-${z.zone}`, pos: [-3.6 + i * 1.6, Y0 - 0.35, 0.2] as [number, number, number], text: zoneName(z.zone), style: 'normal' as const, anchor: 'top' as const },
        ];
      }) },
    ];
    return { camera: CAM, actors, caption: s.rows ? 'Liczone wiersze: każda strefa zaniżona, ale nierówno.' : 'Suma wag: tyle zdarzeń było w każdej strefie.' };
  },
};

// ─────────────── 2. waga na sztywno ───────────────

const P_MAX = 800_000, DX = 0.72, DAY_X = (d: number): number => -3.9 + (d - 1) * DX;
const periodCache = new Map<number, PeriodDay[]>();
const periodOf = (seed: number, make: () => PeriodDay[]): PeriodDay[] => {
  let p = periodCache.get(seed);
  if (!p) { p = make(); periodCache.set(seed, p); }
  return p;
};
const TRUE_DAY = NORMAL_COUNT + ERROR_COUNT;

const periodDemo: Demo<{ days: PeriodDay[]; stored: boolean }> = {
  params: [{ id: 'stored', label: 'Waga z kolumny szansa', kind: 'toggle', default: false }],
  init: (env) => ({ days: periodOf(env.seed, () => drawPeriod(env.rng(STREAM_TRAP_DAYS))), stored: env.params.stored === true }),
  view: (s): SceneSpec => {
    const yOf = (v: number): number => Y0 + (v / P_MAX) * H, xEnd = DAY_X(TRAP_DAYS) + 0.5, xc = (DAY_X(CHANGE_DAY - 1) + DAY_X(CHANGE_DAY)) / 2;
    const actors: ActorSpec[] = [
      { kind: 'axis', id: 'os', from: [AX, Y0, 0], to: [AX, Y0 + H, 0], ticks: axisTicks([0, P_MAX], 4, fmtInt), tickDir: [-1, 0, 0], title: 'zdarzeń dnia z wag' },
      { kind: 'blocks', id: 'slupki', shape: 'box', items: s.days.map((d) => {
        const v = s.stored ? d.stored : d.fixed, h = Math.max(0.001, yOf(v) - Y0);
        return { key: d.day, pos: [DAY_X(d.day), Y0 + h / 2, 0], size: [0.5, h, 0.2], color: 'orange', tags: ['dzien'], info: `dzień ${d.day}: szansa ${fmtPct(d.p)}, ${fmtInt(v)} zdarzeń z wag` };
      }) },
      { kind: 'lines', id: 'linie', series: [
        { key: 'prawda', points: [[AX, yOf(TRUE_DAY), 0.3], [xEnd, yOf(TRUE_DAY), 0.3]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] },
        { key: 'zmiana', points: [[xc, Y0, 0.3], [xc, Y0 + H, 0.3]], color: 'accent', width: 2, tags: ['zmiana'] },
      ] },
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'z', pos: [xc + 0.1, Y0 + H - 0.2, 0.3], text: `od dnia ${fmtInt(CHANGE_DAY)}: szansa ${fmtPct(P_AFTER)}`, style: 'muted', anchor: 'left' },
        { key: 'p', pos: [xEnd, yOf(TRUE_DAY) + 0.35, 0.3], text: `prawda: ${fmtInt(TRUE_DAY)}`, style: 'muted', anchor: 'right' },
        { key: 'd1', pos: [DAY_X(1), Y0 - 0.35, 0.2], text: 'dzień 1', style: 'muted', anchor: 'top' },
        { key: 'dn', pos: [DAY_X(TRAP_DAYS), Y0 - 0.35, 0.2], text: `dzień ${fmtInt(TRAP_DAYS)}`, style: 'muted', anchor: 'top' },
      ] },
    ];
    return { camera: CAM, actors, caption: s.stored ? 'Waga = 1 / szansa z kolumny: każdy dzień wraca do prawdy.' : `Waga ${fmtInt(1 / P_NORMAL)} na sztywno: od zmiany konfiguracji połowa dni wygląda na spadek ruchu.` };
  },
  readouts: (s) => {
    const fixed = s.days.reduce((a, d) => a + d.fixed, 0), stored = s.days.reduce((a, d) => a + d.stored, 0);
    return [
      { label: `zdarzeń w ${fmtInt(TRAP_DAYS)} dniach: waga na sztywno`, text: fmtInt(fixed), value: Math.round(fixed) },
      { label: 'waga z kolumny szansa', text: fmtInt(stored), value: Math.round(stored), strong: true },
      { label: 'prawda', text: fmtInt(TRAP_DAYS * TRUE_DAY), value: TRAP_DAYS * TRUE_DAY },
    ];
  },
};

// ─────────────── 3. jedna wielka waga ───────────────

const M_LO = 14, M_HI = 26, MX = (m: number): number => AX + 0.4 + ((Math.min(Math.max(m, M_LO), M_HI) - M_LO) / (M_HI - M_LO)) * 10;
const heavyCache = new Map<number, HeavyWorld[]>();

const heavyDemo: Demo<{ worlds: HeavyWorld[]; heavy: boolean }> = {
  params: [{ id: 'heavy', label: `Sesja z wagą ${fmtInt(1 / HEAVY_P_RARE)} w próbie`, kind: 'toggle', default: true }],
  init: (env) => {
    let worlds = heavyCache.get(env.seed);
    if (!worlds) { worlds = drawHeavyWorlds(env.rng(STREAM_TRAP_HEAVY)); heavyCache.set(env.seed, worlds); }
    return { worlds, heavy: env.params.heavy !== false };
  },
  view: (s): SceneSpec => {
    const yOf = (i: number): number => Y0 + 0.3 + (i / (HEAVY_WORLDS - 1)) * (H - 0.9);
    const actors: ActorSpec[] = [
      { kind: 'axis', id: 'os', from: [MX(M_LO), Y0, 0], to: [MX(M_HI), Y0, 0], ticks: axisTicks([M_LO, M_HI], 6, fmtInt), tickDir: [0, -1, 0], title: 'średnia ważona czasu klatki w próbie [ms]' },
      { kind: 'blocks', id: 'swiaty', shape: 'sphere', items: s.worlds.map((w, i) => ({ key: i, pos: [MX(s.heavy ? w.withHeavy : w.without), yOf(i), 0], size: 0.26, color: 'orange', tags: ['proba'], info: `próba ${i + 1}: ${fmtFixed(s.heavy ? w.withHeavy : w.without, MS_DIGITS)} ms` })) },
      { kind: 'lines', id: 'prawda', series: [{ key: 'p', points: [[MX(MEAN_NORMAL), Y0, 0.3], [MX(MEAN_NORMAL), Y0 + H - 0.4, 0.3]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] }] },
      { kind: 'labels', id: 'podpisy', items: [{ key: 'p', pos: [MX(MEAN_NORMAL), Y0 + H - 0.3, 0.3], text: `prawda: ${fmtFixed(MEAN_NORMAL, MS_DIGITS)} ms`, style: 'muted', anchor: 'bottom' }] },
    ];
    return { camera: CAM, actors, caption: `Każda kropka to jedna z ${fmtInt(HEAVY_WORLDS)} prób.` };
  },
  readouts: (s) => {
    const xs = s.worlds.map((w) => (s.heavy ? w.withHeavy : w.without)), k = heavyKish(s.heavy);
    return [
      { label: `rozrzut średniej między ${fmtInt(HEAVY_WORLDS)} próbami`, text: `${fmtFixed(spreadOf(xs), MS_DIGITS)} ms`, value: spreadOf(xs), strong: true },
      { label: 'średnia ze wszystkich prób', text: `${fmtFixed(meanOf(xs), MS_DIGITS)} ms`, value: meanOf(xs) },
      { label: 'efektywna liczebność Kisha', text: fmtFixed(k, 1), value: k, tag: 'kish' },
    ];
  },
};

const heavyShare = (1 / HEAVY_P_RARE) / (HEAVY_REGULAR / HEAVY_P_REGULAR + 1 / HEAVY_P_RARE);

export const traps: Trap[] = [
  {
    id: 'count-po-filtrze', title: 'COUNT(*) po filtrze',
    claim: '„Wagi dodałem w raporcie dziennym, ale w raporcie dla Areny filtruję i liczę wiersze.”',
    body: `Filtr nie zdejmuje wag. Po \`WHERE strefa = 'arena'\` zwykły wiersz nadal zastępuje ${fmtInt(1 / P_NORMAL)} zdarzeń, a wiersz błędu jedno. Liczenie wierszy zaniża każdą strefę, ale nierówno: Arenę ${krotnie(factor(arena))}, a Tunel, w którym dużo wierszy to błędy, tylko ${krotnie(factor(tunel))}. Porównanie stref po wierszach mówi więcej o samplerze niż o ruchu. (Podział zdarzeń dnia między strefy jest przyjęty na potrzeby tego pokazu.)`,
    watch: 'Przełącz „Licz wiersze zamiast sumować wagi” i porównaj, ile razy skurczył się słupek Areny, a ile Tunelu.',
    demo: zonesDemo,
    fix: { lessonId: '5.22', text: 'Skalowanie z próby do całości' },
  },
  {
    id: 'waga-na-sztywno', title: 'Waga wpisana na sztywno',
    claim: `„Szansa zwykłych to ${fmtPct(P_NORMAL)}, wpiszę wagę ${fmtInt(1 / P_NORMAL)} na sztywno w zapytaniu.”`,
    body: `Od dnia ${fmtInt(CHANGE_DAY)} sampler zapisuje ${fmtPct(P_AFTER)} zwykłych zdarzeń (zmiana konfiguracji). Zapytanie dalej mnoży przez ${fmtInt(1 / P_NORMAL)}, choć waga = 1 / ${fmtFixed(P_AFTER, 2)} = ${fmtInt(1 / P_AFTER)}. Od tego dnia suma z wag pokazuje ok. ${fmtPct((NORMAL_COUNT * P_AFTER / P_NORMAL + ERROR_COUNT) / TRUE_DAY)} prawdziwej liczby zdarzeń (kotwica bez losowania) i wygląda jak spadek ruchu, którego nie było. Lekarstwo: szansa zapisana przy każdym wierszu i waga liczona z kolumny \`szansa\`.`,
    watch: `Włącz „Waga z kolumny szansa” i sprawdź, czy słupki od dnia ${fmtInt(CHANGE_DAY)} wracają do kreski prawdy.`,
    demo: periodDemo,
    fix: { lessonId: '5.11', text: 'Próbkowanie adaptacyjne' },
  },
  {
    id: 'jedna-waga', title: 'Jedna waga rządzi wynikiem',
    claim: '„Im większa waga, tym lepiej: taki wiersz liczy się za wielu.”',
    body: `Do próby ${fmtInt(HEAVY_REGULAR)} sesji z wagą ${fmtInt(1 / HEAVY_P_REGULAR)} trafia jedna sesja wylosowana z szansą ${fmtFixed(HEAVY_P_RARE, 3)}, czyli z wagą ${fmtInt(1 / HEAVY_P_RARE)}. Ta jedna sesja to ${fmtPct(heavyShare)} sumy wag, więc średnia ważona skacze z próby na próbę razem z jej wartością. Efektywna liczebność Kisha spada z ${fmtInt(heavyKish(false))} do ${fmtFixed(heavyKish(true), 1)}. Duża waga nie dodaje informacji, tylko wzmacnia jeden przypadek.`,
    watch: `Wyłącz i włącz „Sesja z wagą ${fmtInt(1 / HEAVY_P_RARE)} w próbie”: porównaj rozrzut kropek i odczyt rozrzutu.`,
    demo: heavyDemo,
    fix: { lessonId: '5.10', text: 'Próbkowanie rzadkich zdarzeń' },
  },
];

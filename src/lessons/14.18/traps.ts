/**
 * Pułapki 14.18: „istotne = wdrażamy", „mała nierównowaga grup", „zajrzyjmy wcześniej".
 * Pokazy 1–2 to ten sam świat co piaskownica przy ustawieniach domyślnych; pokaz 3 — symulacja podglądania w świecie bez efektu.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { Demo, Env, Readout, SceneSpec, Trap, Vec3 } from '../../engine/types';
import { simulatePeeking, type PeekingResult } from '../../stats/htest-plan';
import { ALPHA, CRASH_MULT, DECISION_PL, MATURE_DAYS, PLAN0, PEEK_SIMS, PLAN_DEFAULT, SRM_TRAP, STATUS_PL, peekingFalseAlarm, runWorld, type WorldRun } from './model';
import { CAM_TRAP, pText, ppCrash, ppMain, type Box } from './scene';
import { STREAM_WORLD, resultScene } from './sandbox';

const TOP: Box = { x0: -6.3, x1: 6.4, y0: 0.1, y1: 4.4 }, BOTTOM: Box = { x0: -6.3, x1: 6.4, y0: -4.4, y1: -0.1 };
const worldOf = (env: Env, srmBug: boolean, crash: boolean): WorldRun => runWorld({ ...PLAN0, srmBug, crash }, env.rng(STREAM_WORLD));
const sceneOf = (r: WorldRun, caption: string): SceneSpec => ({ camera: CAM_TRAP, actors: resultScene(r, TOP, BOTTOM), caption });
const sig = (r: WorldRun): string => (r.lower > 0 ? `istotna, ${pText(r.p)}` : `nieistotna, ${pText(r.p)}`);

// ───────────── 1. istotne, więc wdrażamy ─────────────
const demoShip: Demo<{ run: WorldRun }> = {
  params: [{ id: 'crash', label: 'Zmiana psuje stabilność', help: `Szansa awarii w wersji B × ${fmtNum(CRASH_MULT, 1)}.`, kind: 'toggle', default: false }],
  init: (env) => ({ run: worldOf(env, false, Boolean(env.params.crash)) }),
  view: (s) => sceneOf(s.run, 'Ten sam test: metryka główna u góry, awarie pod nią.'),
  readouts: (s): Readout[] => [
    { label: 'metryka główna', text: `${ppMain(s.run.diff * 100)}, ${sig(s.run)}`, tag: 'glowna' },
    { label: 'awarie', text: `${ppCrash(s.run.guards[0].diff)} → ${STATUS_PL[s.run.guards[0].status]}` },
    { label: 'decyzja', text: DECISION_PL[s.run.decision], strong: true },
  ],
};

// ───────────── 2. mała nierównowaga grup ─────────────
const BAD_TOTAL = SRM_TRAP[0] + SRM_TRAP[1], BAD_SD = Math.sqrt(BAD_TOTAL * 0.25), BAD_DEV = SRM_TRAP[0] - BAD_TOTAL / 2;
const demoSrm: Demo<{ run: WorldRun }> = {
  params: [{ id: 'srm', label: 'Błąd w zbieraniu', help: 'Wersja B gubi część logów graczy, którzy nie wrócili.', kind: 'toggle', default: false }],
  init: (env) => ({ run: worldOf(env, Boolean(env.params.srm), false) }),
  view: (s) => sceneOf(s.run, 'Dół: liczebności i kontrola proporcji. Góra: wynik.'),
  readouts: (s): Readout[] => [
    { label: 'gracze A : B', text: `${fmtInt(s.run.counts[0])} : ${fmtInt(s.run.counts[1])}` },
    { label: 'kontrola proporcji', text: `${pText(s.run.srmP)}${s.run.srmMismatch ? ' → alarm' : ' → w porządku'}` },
    { label: 'różnica w powrotach', text: ppMain(s.run.diff * 100), tag: 'glowna', strong: true },
    { label: 'prawdziwy efekt', text: ppMain(s.run.truthDiff * 100) },
  ],
};

// ───────────── 3. zajrzyjmy wcześniej ─────────────
const LOOKS = PLAN_DEFAULT.signupDays, FIRST_LOOK = MATURE_DAYS + 1, STREAM_PEEK = 9, Y_MAX = 0.4;
const TRUE_PEEK = peekingFalseAlarm(LOOKS);
interface PeekState { sim: PeekingResult; peek: boolean }
function peekView(s: PeekState): SceneSpec {
  const ax = -4.3, ay = -3.0, right = 5.9, top = 3.4;
  const sx = linearScale([1, LOOKS], [ax + 0.3, right]), sy = linearScale([0, Y_MAX], [ay, top]);
  const pts: Vec3[] = s.sim.cumulativeRejection.map((v, k) => [sx(k + 1), sy(s.peek ? v : 0), 0.05]);
  const last = s.peek ? s.sim.cumulativeRejection[LOOKS - 1] : s.sim.fixedDesignRejection;
  return {
    camera: CAM_TRAP, caption: s.peek ? 'Linia: fałszywe alarmy, gdy kończymy przy pierwszym p < 0,05.' : 'Jedno spojrzenie w dniu analizy.',
    actors: [
      { kind: 'axis', id: 'os-y', from: [ax, ay, 0], to: [ax, top, 0], ticks: axisTicks([0, Y_MAX], 4, (v) => fmtPct(v)), tickDir: [-1, 0, 0], title: 'fałszywe alarmy' },
      { kind: 'axis', id: 'os-x', from: [ax, ay, 0], to: [right, ay, 0], ticks: [1, 7, LOOKS].map((k) => ({ t: (sx(k) - ax) / (right - ax), label: `dzień ${fmtInt(k + FIRST_LOOK - 1)}` })), title: 'dzień zajrzenia' },
      { kind: 'lines', id: 'linie', series: [
        { key: 'poziom', points: [[ax, sy(ALPHA), 0], [right, sy(ALPHA), 0]], color: 'muted', width: 2, dashed: true },
        { key: 'zagladanie', points: pts, color: 'orange', width: 3, opacity: s.peek ? 1 : 0 },
      ] },
      { kind: 'blocks', id: 'koniec', shape: 'sphere', items: [{ key: 'k', pos: [sx(LOOKS), sy(last), 0.1], size: 0.3, color: s.peek ? 'orange' : 'blue', info: `dzień analizy: ${fmtPct(last, 1)}` }] },
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'poziom', pos: [ax + 0.3, sy(ALPHA) + 0.3, 0], text: `poziom ${fmtPct(ALPHA)}`, style: 'muted', anchor: 'left' },
        { key: 'k', pos: [sx(LOOKS) - 0.25, sy(last) + 0.4, 0.1], text: fmtPct(last, 1), style: 'value', anchor: 'right', color: s.peek ? 'orange' : 'blue' },
      ] },
    ],
  };
}
const demoPeek: Demo<PeekState> = {
  params: [{ id: 'peek', label: 'Podglądanie codzienne', kind: 'toggle', default: false }],
  init: (env) => ({ sim: simulatePeeking({ rng: env.rng(STREAM_PEEK), looks: LOOKS, perLook: 5, simulations: PEEK_SIMS, alpha: ALPHA }), peek: Boolean(env.params.peek) }),
  view: peekView,
  readouts: (s) => [
    { label: 'jedno spojrzenie w dniu analizy', text: fmtPct(s.sim.fixedDesignRejection, 1) },
    ...(s.peek ? [{ label: 'zaglądanie codziennie', text: fmtPct(s.sim.cumulativeRejection[LOOKS - 1], 1), strong: true }] : []),
    { label: 'naprawdę (rachunek bez losowania)', text: `${fmtPct(ALPHA)} i ${fmtPct(TRUE_PEEK, 1)}` },
  ],
};

export const traps: Trap[] = [
  {
    id: 'istotne-wdrazamy', title: 'Istotne, więc wdrażamy',
    claim: '„p < 0,05, więc sprawa zamknięta: wdrażamy.”',
    body: 'Wartość p mówi tylko o metryce głównej i tylko o tym, czy różnica odstaje od przypadku. Nic nie mówi o metrykach zabezpieczających: awarie mogą mieć wynik niejasny albo zły. Nie mówi też, czy efekt jest dość duży, żeby się opłacić (lekcja 7.5). Decyzja wymaga trzech odpowiedzi: zysk w metryce głównej, brak szkody ponad tolerancję i opłacalny rozmiar zysku.',
    watch: 'Włącz „Zmiana psuje stabilność” i porównaj odczyt metryki głównej z decyzją. Zabezpieczenie ze statusem „szkoda” zmienia decyzję na „nie wdrażamy”, choćby metryka główna była istotna.',
    demo: demoShip, fix: { lessonId: '11.15', text: 'Metryka główna i zabezpieczające' },
  },
  {
    id: 'mala-nierownowaga', title: 'Mała nierównowaga grup',
    claim: `„Grupy mają ${fmtInt(SRM_TRAP[0])} i ${fmtInt(SRM_TRAP[1])} graczy. Różnica mała, liczymy dalej.”`,
    body: `Przy ${fmtInt(BAD_TOTAL)} graczach losowy podział 50/50 odchyla się typowo o pierwiastek z (${fmtInt(BAD_TOTAL)} × 0,25) = ${fmtInt(BAD_SD)} graczy. Odchylenie o ${fmtInt(BAD_DEV)} to ${fmtFixed(BAD_DEV / BAD_SD, 1)} takich odchyleń. To już nie przypadek: coś usuwa graczy z jednej grupy, na przykład wersja B gubi logi graczy, którzy zamknęli grę i nie wrócili. Usunięci nie są przypadkowi, więc grupy przestają być porównywalne, a wynik — wiarygodny.`,
    watch: 'Włącz „Błąd w zbieraniu”. Kontrola proporcji włącza alarm, a różnica w powrotach rośnie, choć prawdziwy efekt w świecie się nie zmienił.',
    demo: demoSrm, fix: { lessonId: '5.23', text: 'Niezgodność proporcji próby' },
  },
  {
    id: 'zajrzyjmy', title: 'Zajrzyjmy po trzech dniach',
    claim: '„Zajrzyjmy po 3 dniach. Jak będzie istotne, skończymy wcześniej.”',
    body: `Każde zajrzenie to dodatkowa szansa na fałszywy alarm. Przy ${fmtInt(LOOKS)} zajrzeniach i progu 0,05 przy każdym szansa, że któreś da „istotny” wynik w świecie bez żadnego efektu, wynosi ${fmtPct(TRUE_PEEK, 1)}, a nie ${fmtPct(ALPHA)}. Przy samouczku dochodzi efekt nowości: pierwsze dni mogą wyglądać lepiej niż reszta (lekcja 14.19).`,
    watch: `Pokaz to ${fmtInt(PEEK_SIMS)} testów w świecie bez efektu. Włącz „Podglądanie codzienne”: linia pokazuje, jaka część testów zakończyła się fałszywym alarmem do danego dnia.`,
    demo: demoPeek, fix: { lessonId: '7.10', text: 'Podglądanie wyników' },
  },
];

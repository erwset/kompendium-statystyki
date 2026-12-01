/**
 * Lekcja 7.9 — pułapki. Pokaz 1: te same 200 tygodni co krok 5, dwa tryby wyboru ścieżki.
 * Pokaz 2: ścieżka „p95 / słaby / weekend” w kolejnych nowych tygodniach bez efektu.
 */
import { fmtCountCase, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { ALPHA, MAIN, PATHS, TARGET, lessonSim, newWeek, pathIndex, pathName, stagePaths, weekHasFind, weeksWithFind, type SimResult } from './model';
import { CAM_TRAP, pDotsScene, weeksActors } from './scene';

const ALL = stagePaths(4);

const planDemo: Demo<{ sim: SimResult }> = {
  params: [{ id: 'tryb', label: 'Która ścieżka trafia do raportu', kind: 'choice', default: 'plan', options: [
    { value: 'plan', label: 'ścieżka z planu' },
    { value: 'po', label: 'wybrana po obejrzeniu' },
  ] }],
  init: (env) => ({ sim: lessonSim(env) }),
  view: (s, env) => {
    const paths = env.params.tryb === 'po' ? ALL : [MAIN];
    const hits = weeksWithFind(s.sim, paths);
    return {
      camera: CAM_TRAP,
      actors: weeksActors({ sim: s.sim, find: (j) => weekHasFind(s.sim, j, paths), shown: s.sim.weeks, center: [0, 0.3], pitch: 0.5,
        title: env.params.tryb === 'po' ? `raport: najlepsza z ${fmtInt(PATHS)} ścieżek` : `raport: ${pathName(MAIN)}`,
        counter: `„odkrycie” w ${fmtInt(hits)} z ${fmtCountCase(s.sim.weeks, 'tygodnia', 'tygodni')}` }),
      caption: 'Te same tygodnie bez efektu w obu trybach. Zmienia się tylko to, kiedy wybieramy ścieżkę: przed danymi czy po nich.',
    };
  },
  readouts: (s, env) => {
    const paths = env.params.tryb === 'po' ? ALL : [MAIN], hits = weeksWithFind(s.sim, paths);
    return [{ label: 'tygodnie z „odkryciem”', text: fmtPct(hits / s.sim.weeks, 1), value: hits / s.sim.weeks, tag: 'odkrycie', strong: true }];
  },
};

const newWeeksCache = new Map<number, number[]>();
const MAX_NEW = 40;
function newWeeksP(seed: number, env: Parameters<typeof newWeek>[0]): number[] {
  const hit = newWeeksCache.get(seed);
  if (hit) return hit;
  const ps = Array.from({ length: MAX_NEW }, (_, j) => newWeek(env, j + 1).p[TARGET]);
  if (newWeeksCache.size > 16) newWeeksCache.delete(newWeeksCache.keys().next().value as number);
  newWeeksCache.set(seed, ps);
  return ps;
}

const repeatDemo: Demo<{ ps: number[] }> = {
  params: [{ id: 'ile', label: 'Nowe tygodnie', kind: 'slider', default: 20, min: 1, max: MAX_NEW, step: 1, format: (v) => fmtInt(v) }],
  init: (env) => ({ ps: newWeeksP(env.seed, env).slice(0, Math.round(Number(env.params.ile ?? 20))) }),
  view: (s) => {
    const hits = s.ps.filter((p) => p < ALPHA).length;
    return pDotsScene(s.ps, pathName(TARGET), `p < ${fmtNum(ALPHA)}: ${fmtInt(hits)} z ${fmtInt(s.ps.length)}`);
  },
  readouts: (s) => {
    const hits = s.ps.filter((p) => p < ALPHA).length;
    return [
      { label: `tygodnie z p < ${fmtNum(ALPHA)}`, text: `${fmtInt(hits)} z ${fmtInt(s.ps.length)}`, value: hits, tag: 'alarm', strong: true },
      { label: 'tyle oczekujemy przy braku efektu', text: `ok. ${fmtPct(ALPHA)} tygodni` },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'jeden-test',
    title: 'Jeden test w kodzie',
    claim: '„Zrobiłem tylko jeden test — ten, który wpisałem do raportu.”',
    body: `Kusi, bo w kodzie jest jedno wywołanie testu. Ale liczą się analizy, które *zrobiłbyś*, gdyby dane wyglądały inaczej: w innym tygodniu raport mówiłby o medianie, o mocnym sprzęcie albo o dniach roboczych. Wybór ścieżki zależał od danych, więc za jedną liczbą stoi całe drzewo — jak ${fmtInt(PATHS)} testów naraz.`,
    watch: `Przełączaj „Która ścieżka trafia do raportu”. Ścieżka z planu daje „odkrycie” w ok. ${fmtPct(ALPHA)} tygodni, ścieżka wybrana po obejrzeniu — w większości.`,
    demo: planDemo,
    fix: { lessonId: '13.2', text: 'Plan analizy przed spojrzeniem w dane' },
  },
  {
    id: 'sensowna-historia',
    title: 'Sensowne wytłumaczenie',
    claim: '„Wyszło w podgrupie i ma sensowne wytłumaczenie — słaby sprzęt najbardziej korzysta z optymalizacji.”',
    body: `Kusi, bo historia jest wiarygodna. Ale dla prawie każdej podgrupy da się po fakcie wymyślić historię: „mocny sprzęt ma zapas”, „w dni robocze gra mniej osób”. Wiarygodność opowieści nie zmienia rachunku fałszywych alarmów. Jeśli podgrupa ma znaczenie, zapisz ją w planie przed danymi (interakcje: lekcja 9.6) i sprawdź na nowym tygodniu.`,
    watch: `Zwiększaj „Nowe tygodnie”. Ta sama ścieżka (${pathName(pathIndex(2, 1, 2))}) w świecie bez efektu: wartości p rozkładają się płasko od 0 do 1 (lekcja 7.2), a p < ${fmtNum(ALPHA)} wypada rzadko — znalezisko się nie powtarza.`,
    demo: repeatDemo,
    fix: { lessonId: '11.17', text: 'Jak pisać wniosek' },
  },
];

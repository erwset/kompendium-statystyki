/**
 * Lekcja 7.14 — piaskownica: interaktywne drzewo. Pięć list wyboru; poziom liczy się dopiero, gdy wszystkie
 * wcześniejsze aktywne mają wartość, a poziomy nieistotne dla gałęzi są wyszarzone („nie dotyczy”).
 * Scenariusz do przejścia wynika z ziarna (jeden z dwunastu, w innym przebraniu liczbowym); akcja sprawdza ścieżkę.
 */
import type { Demo, Readout } from '../../engine/types';
import { EMPTY_PATH, LEVEL_IDS, LEVELS, SCENARIOS, cardLabel, cardQuestion, leafFor, relevant, type Path, type Scenario } from './model';
import { stepScene, treeOverlay } from './scene';

export const STREAM_SCENARIO = 5;
/** Wartość listy „— wybierz —”. */
export const NONE = 'brak';
export interface SandboxState {
  path: Path;
  scenario: Scenario;
  numbers: number[];
  checked: boolean;
}

/** Ścieżka z list: poziom bez wartości ucina dalsze, nieistotne poziomy są puste. */
export function effectivePath(raw: Partial<Record<string, unknown>>): Path {
  const p: Path = { ...EMPTY_PATH };
  for (const l of LEVEL_IDS) {
    if (!relevant(l, p)) continue;
    const v = String(raw[l] ?? NONE);
    if (!v || v === NONE) break;
    p[l] = v;
  }
  for (const l of LEVEL_IDS) if (!relevant(l, p)) p[l] = '';
  return p;
}

/** Werdykt dla sprawdzenia: zgodna karta albo pierwszy poziom, na którym ścieżka odbiega od scenariusza. */
export function checkPath(p: Path, sc: Scenario): { ok: boolean; text: string } {
  const leaf = leafFor(p);
  if (leaf.card === sc.card) return { ok: true, text: `Dobrze: ${cardLabel(sc.card)}. ${sc.why}` };
  const bad = LEVEL_IDS.find((l) => relevant(l, sc.path) && p[l] !== sc.path[l]);
  return { ok: false, text: bad ? `Pierwsza rozbieżność: „${LEVELS[bad].title}”. Popraw i sprawdź jeszcze raz.` : 'Ścieżka prowadzi do innej karty. Sprawdź jeszcze raz.' };
}

export const sandbox: Demo<SandboxState> = {
  params: LEVEL_IDS.map((l) => ({
    id: l, label: LEVELS[l].title, kind: 'choice' as const, default: NONE,
    help: l === LEVEL_IDS[0] ? 'Zacznij tutaj: co jest w kolumnie?' : 'Lista działa, gdy wcześniejsze mają wartość.',
    options: [{ value: NONE, label: '— wybierz —' }, ...LEVELS[l].options.map((o) => ({ value: o.id, label: o.label }))],
  })),
  init: (env) => {
    const r = env.rng(STREAM_SCENARIO);
    const scenario = SCENARIOS[r.int(0, SCENARIOS.length - 1)];
    return { path: effectivePath(env.params), scenario, numbers: scenario.vary(r), checked: false };
  },
  view: (d) =>
    stepScene('pusty', null, [treeOverlay(d.path, { placement: 'full', lit: LEVEL_IDS.length, leaf: true, title: 'Twoja ścieżka' })], 'Wybieraj odpowiedzi na listach pod sceną.'),
  readouts: (d) => {
    const leaf = leafFor(d.path);
    const out: Readout[] = [
      { label: 'scenariusz', text: d.scenario.text(d.numbers) },
      { label: 'karta', text: leaf.card ? cardLabel(leaf.card) : leaf.reason, strong: true },
    ];
    if (leaf.card) out.push({ label: 'pytanie karty', text: cardQuestion(leaf.card) });
    if (leaf.notes.length) out.push({ label: 'uwagi', text: leaf.notes.join(' ') });
    out.push({ label: 'sprawdzenie', text: d.checked ? checkPath(d.path, d.scenario).text : 'naciśnij „Sprawdź moją ścieżkę”' });
    return out;
  },
  actions: [
    {
      id: 'sprawdz', label: 'Sprawdź moją ścieżkę',
      // eslint-disable-next-line require-yield
      *run(d) {
        return { ...d, checked: true };
      },
    },
  ],
  intro: 'Przejdź drzewo dla scenariusza z odczytu. Inny scenariusz: przycisk „Nowe ziarno” pod sceną. Pytanie nieistotne dla wybranej gałęzi drzewo oznacza „nie dotyczy”.',
};

/**
 * Pułapki 5.21: „wszystko razy 100” (panel z przełącznikiem przeskalowania) i „wynik się zmienia — błąd w danych?”
 * (pięć uruchomień RAND() wobec pięciu uruchomień skrótu). Podpróbka RAND() z ziarna lekcji = ta z kroków.
 */
import { fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import {
  DEFAULT_CONFIG, ERROR_SHARE, LESSON_SEED, N_ERRORS, N_TELEPORT, N_USERS, RATE, drawSubsample, expectedUsers, methodRng,
  shareSpread, teleportVanish, type Draw,
} from './model';
import { type PanelRow, fmtRatio, metricRow, panelOnlyScene, runsScene } from './scene';

// ───────────────────────────── 1. wszystko razy 100 ─────────────────────────────

const countRow = (id: string, title: string, full: number, raw: number, factor: number): PanelRow => {
  const sub = raw * factor;
  return { id, title: factor === 1 ? title : `${title} × ${fmtInt(factor)}`, full, sub, fullText: fmtInt(full), subText: fmtInt(sub), ratioText: `stosunek ${fmtRatio(sub / full)}` };
};

const scaleDemo: Demo<{ d: Draw }> = {
  params: [{ id: 'skaluj', label: `Przeskaluj × ${fmtInt(1 / RATE)}`, kind: 'toggle', default: false }],
  init: (env) => ({ d: drawSubsample({ ...DEFAULT_CONFIG, method: 'rand' }, methodRng(env.seed, 'rand')) }),
  view: (s, env) => {
    const f = env.params.skaluj ? 1 / RATE : 1;
    const rows: PanelRow[] = [
      metricRow('srednia', s.d),
      metricRow('odsetek', s.d),
      countRow('suma', 'liczba błędów', N_ERRORS, s.d.errors, f),
      countRow('unikalni', 'unikalni gracze', N_USERS, s.d.users, f),
      { ...metricRow('maksimum', s.d), title: 'najdłuższa sesja' },
      countRow('rzadka', 'nieudane teleporty', N_TELEPORT, s.d.teleports, f),
    ];
    return panelOnlyScene(rows, `podpróbka ${fmtPct(RATE)} zdarzeń i sesji (RAND())`,
      env.params.skaluj ? 'Liczby pomnożone przez 100. Stosunek 1 = zgodność z pełną tabelą.' : 'Liczby wprost z podpróbki. Stosunek 1 = zgodność z pełną tabelą.',
      env.params.skaluj ? ['m-suma', 'm-unikalni', 'm-rzadka'] : undefined);
  },
  readouts: (s, env) => {
    const f = env.params.skaluj ? 1 / RATE : 1;
    return [
      { label: 'unikalni gracze', text: fmtInt(s.d.users * f), value: s.d.users * f, strong: true },
      { label: 'naprawdę', text: fmtInt(N_USERS), value: N_USERS },
    ];
  },
  intro: 'Przełącz „Przeskaluj” i patrz na stosunki.',
};

// ───────────────────────────── 2. wynik się zmienia ─────────────────────────────

export const RUNS = 5;
const runDraws = (seed: number, hash: boolean): Draw[] => {
  if (hash) {
    const d = drawSubsample({ ...DEFAULT_CONFIG, method: 'hash', key: 'sesja' }, methodRng(seed, 'hash'));
    return Array.from({ length: RUNS }, () => d);
  }
  return Array.from({ length: RUNS }, (_, k) => drawSubsample({ ...DEFAULT_CONFIG, method: 'rand' }, methodRng(seed, 'rand', k)));
};
const shareOf = (d: Draw): number => d.errors / d.events;
const SAMPLE_RUNS = runDraws(LESSON_SEED, false);

const runsDemo: Demo<{ draws: Draw[] }> = {
  params: [
    { id: 'skrot', label: 'FARM_FINGERPRINT zamiast RAND()', kind: 'toggle', default: false },
    { id: 'uruchomienie', label: 'Uruchomienie', kind: 'slider', default: 1, min: 1, max: RUNS, step: 1, format: (v) => `${fmtInt(v)}.` },
  ],
  init: (env) => ({ draws: runDraws(env.seed, Boolean(env.params.skrot)) }),
  view: (s, env) => {
    const k = Number(env.params.uruchomienie) - 1;
    const rows: PanelRow[] = s.draws.map((d, i) => ({
      id: `u${i + 1}`, title: `${fmtInt(i + 1)}. uruchomienie`, full: ERROR_SHARE, sub: shareOf(d),
      fullText: fmtPct(ERROR_SHARE, 3), subText: fmtPct(shareOf(d), 3), ratioText: `stosunek ${fmtRatio(shareOf(d) / ERROR_SHARE)}`,
    }));
    return runsScene(s.draws[k], rows, 'odsetek zdarzeń typu błąd',
      env.params.skrot ? 'Skrót: to samo zapytanie bierze te same wiersze przy każdym uruchomieniu.' : 'RAND(): każde uruchomienie bierze inne wiersze.',
      [`m-u${k + 1}`, 'proba']);
  },
  readouts: (s, env) => {
    const d = s.draws[Number(env.params.uruchomienie) - 1];
    return [
      { label: 'odsetek w tym uruchomieniu', text: fmtPct(shareOf(d), 3), value: shareOf(d), strong: true },
      { label: 'zdarzeń w podpróbce', text: fmtInt(d.events), value: d.events },
    ];
  },
  intro: 'Przesuwaj „Uruchomienie”, potem włącz skrót.',
};

export const traps: Trap[] = [
  {
    id: 'razy-100',
    title: 'Wszystko razy 100',
    claim: `„${fmtPct(RATE)} to ${fmtPct(RATE)} — każdą liczbę z podpróbki pomnożę przez ${fmtInt(1 / RATE)}.”`,
    body: `Mnożnik ${fmtInt(1 / RATE)} działa tylko dla sum: liczby zdarzeń, liczby błędów, sumy czasu. Średniej i odsetka nie mnożymy wcale — to miary „na wiersz”. ` +
      `Reszty nie uratuje żaden mnożnik. Unikalnych graczy jest w podpróbce dużo więcej niż ${fmtPct(RATE)}, bo prawie każdy aktywny gracz zostawia choć jedno zdarzenie — po pomnożeniu wychodzi ok. ${krotnie(expectedUsers() / RATE / N_USERS, 0)} za dużo. ` +
      `Najdłuższa sesja zwykle nie trafia do podpróbki, więc maksimum jest za małe. Rzadka kategoria znika: nieudanych teleportów nie ma wcale w ${fmtPct(teleportVanish())} podpróbek.`,
    watch: 'Włącz „Przeskaluj”: liczba błędów wraca do pełnej tabeli, unikalni gracze wyskakują daleko ponad nią, a najdłuższa sesja i teleporty się nie poprawiają.',
    demo: scaleDemo,
    fix: { lessonId: '5.22', text: 'Co skalować i jak liczyć niepewność' },
  },
  {
    id: 'wynik-sie-zmienia',
    title: 'Wynik się zmienia — błąd w danych?',
    claim: `„Wczoraj ta sama analiza dała ${fmtPct(shareOf(SAMPLE_RUNS[0]), 3)} błędów, dziś ${fmtPct(shareOf(SAMPLE_RUNS[1]), 3)}. Ktoś zmienia tabelę.”`,
    body: `\`RAND()\` losuje od nowa przy każdym uruchomieniu (lekcja 4.20), więc ta sama analiza bierze za każdym razem inne wiersze i daje inny wynik. ` +
      `Typowy rozrzut odsetka błędów w podpróbce ${fmtPct(RATE)} to ${fmtFixed(shareSpread() * 100, 3)} punktu procentowego — tyle się różnią zwykłe uruchomienia. ` +
      'Zapytanie ze skrótem `FARM_FINGERPRINT` bierze te same wiersze przy każdym uruchomieniu, więc zmiana wyniku oznacza wtedy zmianę danych. Nową próbę daje nowa sól.',
    watch: 'Przesuwaj „Uruchomienie” przy RAND(): odsetek skacze wokół pełnej tabeli. Włącz skrót: wszystkie uruchomienia są identyczne.',
    demo: runsDemo,
    fix: { lessonId: '4.12', text: 'Skrót zamiast losowania' },
  },
];

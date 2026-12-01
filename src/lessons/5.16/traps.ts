/**
 * Lekcja 5.16 — pułapki: liczenie wierszy zamiast czasu przy zapisie przy zmianie; cisza w danych odczytana jako brak gracza.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Env, ParamDef, Readout, Trap } from '../../engine/types';
import { ZONE_IDS } from '../../world';
import {
  ANCHOR, ANCHOR_SESSIONS, BEAT_S, GAP_LIMIT_BEATS, STEP_S, cfgOf, gapsOf, heartbeatFlags, rowsFor, sessionEndAfterStand, statsOf, trackUntil, trajectoryFor,
  weightedShare, type Stats,
} from './model';
import { methodTable, sessionScene, signedDiff, zoneName } from './scene';

const r2 = (x: number): number => Math.round(x * 100) / 100;
const num = (env: Env, id: string, fallback: number): number => {
  const v = Number(env.params[id]);
  return Number.isFinite(v) ? v : fallback;
};

// ───────────────────────────── pułapka 1: liczenie wierszy ─────────────────────────────

export const WAZONE = 'wazone', OKRESOWO = 'okresowo-zamiast';
export const LABEL_WAZONE = 'Licz ważone czasem', LABEL_OKRES = `Zapis co ${fmtNum(STEP_S)} s zamiast przy ruchu`;
const p1params: ParamDef[] = [
  { id: WAZONE, label: LABEL_WAZONE, kind: 'toggle', default: false, help: 'Wyłączone: udział = wiersze w strefie / wszystkie wiersze.' },
  { id: OKRESOWO, label: LABEL_OKRES, kind: 'toggle', default: false, help: 'Zmienia sposób zapisu pozycji.' },
];
interface D1 { seed: number; weighted: boolean; periodic: boolean }

/** Różnica „wynik metody − prawda” w każdej strefie (ułamek). */
function diffs(st: Stats, weighted: boolean): Array<{ id: (typeof ZONE_IDS)[number]; d: number; text: string }> {
  return ZONE_IDS.map((id) => {
    const v = weighted ? weightedShare(st, id) : st.byRows[id];
    return { id, d: v - st.truth[id], text: `${signedDiff(v, st.truth[id])} punktu procentowego` };   // jak w tabeli: z udziałów pokazanych
  });
}
const p1demo: Demo<D1> = {
  params: p1params,
  init: (env) => ({ seed: env.seed, weighted: env.params[WAZONE] === true, periodic: env.params[OKRESOWO] === true }),
  view: (d) => {
    const track = rowsFor(d.seed, cfgOf(d.periodic ? 'okresowo' : 'ruch')), st = statsOf(d.seed, track);
    return sessionScene({ seed: d.seed, track, rows: st.rows, compact: true, table: methodTable(st, d.weighted),
      caption: d.weighted ? 'Czas ważony odstępami: różnice do prawdy są małe.'
        : d.periodic ? `Zapis co ${fmtNum(STEP_S)} s: każdy wiersz to ten sam kawałek czasu, więc udział z liczby wierszy zgadza się z prawdą.`
          : 'Udział z liczby wierszy: strefy z postojami tracą, strefy, które gracz mija, zyskują.' });
  },
  readouts: (d): Readout[] => {
    const track = rowsFor(d.seed, cfgOf(d.periodic ? 'okresowo' : 'ruch')), st = statsOf(d.seed, track), df = diffs(st, d.weighted);
    let lo = df[0], hi = df[0];
    for (const x of df) { if (x.d < lo.d) lo = x; if (x.d > hi.d) hi = x; }
    return [
      { label: 'wierszy', text: fmtInt(st.rows), value: st.rows },
      { label: 'błąd udziałów', text: `${fmtFixed(d.weighted ? st.errTime : st.errRows, 1)} punktu procentowego`, value: d.weighted ? st.errTime : st.errRows, strong: true },
      { label: 'najwięcej traci', text: `strefa ${zoneName(lo.id)}: ${lo.text}` },
      { label: 'najwięcej zyskuje', text: `strefa ${zoneName(hi.id)}: ${hi.text}` },
    ];
  },
  intro: `Przełącznik „${LABEL_WAZONE}” zmienia metodę liczenia udziałów czasu; „${LABEL_OKRES}” zmienia sposób zapisu. Patrz na kolumnę „różnica”. Ziarno zmienisz w polu „Ziarno” pod sceną.`,
};

// ───────────────────────────── pułapka 2: cisza ─────────────────────────────

export const PULS = 'puls-w-pulapce', STOI = 'stoi-przed-koncem';
export const LABEL_PULS = `Bicie serca co ${fmtNum(BEAT_S)} s`, LABEL_STOI = 'Gracz stoi przed końcem sesji';
const p2params: ParamDef[] = [
  { id: PULS, label: LABEL_PULS, kind: 'toggle', default: false, help: 'Dodatkowy wiersz także na postoju.' },
  { id: STOI, label: LABEL_STOI, kind: 'slider', default: 20, values: [0, 5, 10, 20, 40], format: (v) => `${fmtInt(v)} s`, help: 'Sesja urywa się po tylu sekundach postoju (nie dłużej niż trwa najdłuższy postój).' },
];
interface D2 { seed: number; puls: boolean; stoi: number }
const p2track = (d: D2) => {
  const traj = trajectoryFor(d.seed), end = sessionEndAfterStand(traj, d.stoi);
  return { end, track: trackUntil(rowsFor(d.seed, cfgOf(d.puls ? 'puls' : 'ruch')), end) };
};
const p2demo: Demo<D2> = {
  params: p2params,
  init: (env) => ({ seed: env.seed, puls: env.params[PULS] === true, stoi: num(env, STOI, 20) }),
  view: (d) => {
    const { end, track } = p2track(d), last = track.times[track.times.length - 1];
    return sessionScene({ seed: d.seed, track, rows: track.times.length, compact: true, silence: { from: last, to: end }, flags: d.puls ? heartbeatFlags(track, cfgOf('puls').move) : undefined, legendBeat: d.puls,
      caption: d.puls ? 'Fioletowe wiersze to bicie serca: ostatni wiersz leży tuż przed końcem sesji.' : 'Fioletowe tło: czas po ostatnim wierszu. Sesja już się skończyła, ale w danych tego nie widać.' });
  },
  readouts: (d): Readout[] => {
    const { end, track } = p2track(d), last = track.times[track.times.length - 1], gaps = gapsOf(track);
    const long = gaps.filter((g) => g > GAP_LIMIT_BEATS * BEAT_S).length;
    return [
      { label: 'prawdziwy koniec sesji', text: `${fmtFixed(end, 2)} s`, value: end },
      { label: 'koniec liczony do ostatniego wiersza', text: `${fmtFixed(last, 2)} s`, value: last },
      { label: 'zaniżenie długości sesji', text: `${fmtFixed(r2(end) - r2(last), 2)} s`, value: r2(end) - r2(last), strong: true },   // z czasów pokazanych
      { label: `przerwy dłuższe niż ${fmtInt(GAP_LIMIT_BEATS * BEAT_S)} s`, text: fmtInt(long), value: long },
    ];
  },
  intro: `Sesja urywa się po tym, jak gracz postał w najdłuższym postoju: wylogował się albo klient padł. Zmieniaj „${LABEL_STOI}” i włączaj „${LABEL_PULS}”. Ziarno zmienisz w polu „Ziarno” pod sceną.`,
};

export const traps: Trap[] = [
  {
    id: 'liczenie-wierszy', title: 'Liczenie wierszy przy zapisie przy zmianie',
    claim: '„`COUNT(*)` po strefach to rozkład czasu.”',
    body: `Przy zapisie okresowym tak jest: każdy wiersz to ten sam kawałek czasu. Przy zapisie przy zmianie wiersze powstają tylko w marszu, więc liczba wierszy w strefie mierzy czas marszu. Strefy z postojami tracą, strefy, które gracz tylko mija, zyskują. Średnio w ${fmtInt(ANCHOR_SESSIONS)} sesjach Warsztat (tam wykonuje się zadanie) traci ${fmtFixed(-ANCHOR.diffWarsztat, 1)} punktu procentowego, a Arena zyskuje ${fmtFixed(ANCHOR.diffArena, 1)}; łączny błąd udziałów to ${fmtFixed(ANCHOR.errRows.ruch, 1)} punktu procentowego. Czas liczymy ważony odstępami: wiersz trwa do następnego wiersza.`,
    watch: `Przełącz „${LABEL_WAZONE}” i patrz na kolumnę „różnica” oraz na wiersz „błąd”. Włącz „${LABEL_OKRES}”: przy stałym kroku oba sposoby liczenia się zgadzają.`,
    demo: p1demo,
    fix: { lessonId: '5.15', text: 'Średnia ważona czasem' },
  },
  {
    id: 'cisza', title: 'Cisza w danych to nie brak gracza',
    claim: '„Kilka minut bez wierszy pozycji: gracz wyszedł, skracam sesję.”',
    body: `Przy zapisie przy ruchu postój nie zostawia wierszy, więc długa cisza wygląda tak samo jak wylogowanie albo klient, który padł. Jeśli długość sesji liczysz „do ostatniego wiersza”, każda sesja kończąca się postojem wychodzi za krótka o długość tego postoju. Z bijącym sercem ostatni wiersz leży najwyżej jeden puls przed końcem, a brak wiersza dłuższy niż ${fmtInt(GAP_LIMIT_BEATS)} pulsy (${fmtInt(GAP_LIMIT_BEATS * BEAT_S)} s) znaczy „koniec albo utrata logów”, a krótszy „gracz stoi”.`,
    watch: `Ustaw „${LABEL_STOI}” na największą wartość i patrz na wiersz „zaniżenie długości sesji”, potem włącz „${LABEL_PULS}”.`,
    demo: p2demo,
    fix: { lessonId: '5.12', text: 'Utrata logów przy awarii i cenzurowanie' },
  },
];

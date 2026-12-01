import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { utilFormula } from './formulas';
import { ARRIVAL, CLOCK_S, FEW, LIMIT_S, LOAD, SERVICE_RATE, SHARE, WALL_U, qcalc, wallWaitS } from './model';
import { BOX_SMALL, CAM, curveActors, fmtSec, fmtShare, queueGaugeActors, servers, serversAt, vb } from './scene';

const C4 = FEW + 1, C5 = FEW + 2;
/** „Zapas” = liczba serwerów / obciążenie − 1. */
const reserve = (c: number, lam: number): number => c / (lam / SERVICE_RATE) - 1;
/** Napływy pokazu: ćwierć, połowa, pełny szczyt i dwa szczyty; przy każdym tyle serwerów, żeby zapas wynosił jak w pytaniu (czwórka przy obciążeniu 3). */
const LAMS = [ARRIVAL / 4, ARRIVAL / 2, ARRIVAL, ARRIVAL * 2];
const sameReserve = (lam: number): number => Math.round((lam / SERVICE_RATE) * (C4 / LOAD));
const R = reserve(C4, ARRIVAL);

// ───────────── pułapka 1: zapas w procentach ─────────────
interface ClockState { clock: number }
const t1Demo: Demo<ClockState> = {
  params: [
    { id: 'naplyw', label: 'Napływ', help: 'Średnie tempo przychodzenia graczy.', kind: 'slider', default: ARRIVAL, values: LAMS, format: (v) => `${fmtNum(v, 1)} na minutę` },
    { id: 'serwery', label: 'Liczba serwerów', kind: 'slider', default: C4, min: 1, max: 10, step: 1, format: (v) => fmtInt(v) },
  ],
  init: () => ({ clock: CLOCK_S }),
  view: (d, env) => ({
    camera: CAM, caption: `Kolejka po ${fmtInt(d.clock / 60)} minutach przy wybranym napływie, pod nią szansa długiego czekania i cel.`,
    actors: queueGaugeActors(env, { lam: Number(env.params.naplyw), c: Math.round(Number(env.params.serwery)), tS: d.clock }),
  }),
  formulas: (_d, env) => [utilFormula(Number(env.params.naplyw), Math.round(Number(env.params.serwery)), SERVICE_RATE, true)],
  readouts: (_d, env) => {
    const lam = Number(env.params.naplyw), c = Math.round(Number(env.params.serwery)), a = qcalc(lam, c);
    return [
      { label: 'obciążenie', text: fmtFixed(a.load, 2), value: a.load },
      { label: 'zapas serwerów nad obciążeniem', text: fmtPct(reserve(c, lam)), value: reserve(c, lam) },
      { label: 'wykorzystanie', text: fmtPct(a.util), value: a.util },
      { label: `czeka dłużej niż ${fmtInt(LIMIT_S)} s`, text: fmtShare(a.pLong), value: a.pLong, strong: true, tag: 'ponad-cel' },
      { label: `cel (najwyżej ${fmtPct(SHARE)})`, text: a.pLong > SHARE ? 'złamany' : 'spełniony' },
    ];
  },
  actions: [{ id: 'puszczaj', label: `puść ${fmtInt(CLOCK_S / 60)} minut`, run: function* (d) { for (let k = 0; k <= 60; k++) yield { clock: (CLOCK_S * k) / 60 }; return d; }, progress: (d) => d.clock / CLOCK_S }],
  intro: `Ustaw napływ ${fmtNum(ARRIVAL)} na minutę i przesuwaj „Liczbę serwerów” od ${fmtInt(C4 - 1)} do ${fmtInt(C5)}.`,
};

const lamText = (lam: number): string => `${fmtNum(lam, 1)} na minutę (${servers(sameReserve(lam))})`;
const t1: Trap = {
  id: '14.24-zapas', title: 'Zapas w procentach',
  claim: `„Obciążenie wynosi ${fmtNum(LOAD)}, dajmy ${fmtCount(C4, 'serwer', 'serwery', 'serwerów')}: ${fmtPct(R)} zapasu wystarczy.”`,
  body: `Zapas w procentach brzmi rozsądnie, ale potrzebny zapas zależy od celu czekania i od wielkości systemu, a nie od stałego procentu. Przy ${serversAt(C4)} (${fmtPct(R)} nad obciążeniem ${fmtNum(LOAD)}) dłużej niż ${fmtInt(LIMIT_S)} s czeka ${fmtShare(qcalc(ARRIVAL, C4).pLong)} graczy nawet w przeciętny wieczór, a cel to ${fmtPct(SHARE)}. Ten sam zapas ${fmtPct(R)} daje ${fmtShare(qcalc(LAMS[0], sameReserve(LAMS[0])).pLong)} przy napływie ${lamText(LAMS[0])}, ${fmtShare(qcalc(LAMS[1], sameReserve(LAMS[1])).pLong)} przy ${lamText(LAMS[1])}, ${fmtShare(qcalc(LAMS[2], sameReserve(LAMS[2])).pLong)} przy ${lamText(LAMS[2])} i ${fmtShare(qcalc(LAMS[3], sameReserve(LAMS[3])).pLong)} przy ${lamText(LAMS[3])}. Im mniejszy system, tym gorzej działa ten sam zapas w procentach, bo kilku serwerom trudniej wyrównać losowe serie przyjść. Przy napływie ${fmtNum(ARRIVAL)} na minutę dopiero ${servers(C5)} (${fmtPct(reserve(C5, ARRIVAL))} zapasu) ${vb(C5, 'mieści', 'mieszczą')} przeciętny wieczór w celu.`,
  watch: `Napływ ${fmtNum(ARRIVAL)} na minutę, serwery od ${fmtInt(C4 - 1)} do ${fmtInt(C5)}: pomarańczowe klocki prawie znikają dopiero przy ${serversAt(C5)}. Potem zmień napływ na ${fmtNum(LAMS[0], 1)}, ${fmtNum(LAMS[1])} i ${fmtNum(LAMS[3])}. Zapas ${fmtPct(R)} to wtedy odpowiednio ${fmtList([LAMS[0], LAMS[1], LAMS[3]].map((l) => fmtInt(sameReserve(l))))} serwerów: ustaw je i porównaj czekanie.`,
  demo: t1Demo,
  fix: { lessonId: '3.6', text: 'Losowe serie przyjść w procesie Poissona' },
};

// ───────────── pułapka 2: ruch +10% ─────────────
const G_MIN = 1, U0 = WALL_U[0], G = 0.1, W0 = wallWaitS(U0), W1 = wallWaitS(U0 * (1 + G)), W_MIN = wallWaitS(U0 * (1 + G_MIN / 100));
const t2Demo: Demo<Record<string, never>> = {
  params: [{ id: 'wzrost', label: 'Wzrost ruchu', help: 'O ile procent rośnie napływ.', kind: 'slider', default: 10, min: G_MIN, max: 15, step: 1, format: (v) => `+${fmtInt(v)}%` }],
  init: () => ({}),
  view: (_d, env) => {
    const u1 = U0 * (1 + Number(env.params.wzrost) / 100);
    return {
      camera: CAM, caption: 'Jeden serwer wejścia: kropki na krzywej to wykorzystanie przed wzrostem ruchu i po nim.',
      actors: curveActors(BOX_SMALL, { five: false, dots: [
        { key: 'przed', u: U0, below: true, text: `${fmtPct(U0, 1)}: ${fmtSec(wallWaitS(U0))} s` },
        { key: 'po', u: u1, text: `${fmtPct(u1, 1)}: ${fmtSec(wallWaitS(u1))} s` },
      ] }),
    };
  },
  readouts: (_d, env) => {
    const g = Number(env.params.wzrost) / 100, u1 = U0 * (1 + g), w0 = wallWaitS(U0), w1 = wallWaitS(u1);
    return [
      { label: 'wykorzystanie przed → po', text: `${fmtPct(U0, 1)} → ${fmtPct(u1, 1)}` },
      { label: 'średnie czekanie przed [s]', text: fmtSec(w0), value: w0 },
      { label: 'średnie czekanie po [s]', text: fmtSec(w1), value: w1 },
      { label: 'wzrost ruchu', text: fmtPct(g), value: g },
      { label: 'wzrost czekania', text: fmtPct(w1 / w0 - 1), value: w1 / w0 - 1, strong: true, tag: 'czekanie' },
    ];
  },
  intro: `Jeden serwer wejścia przy wykorzystaniu ${fmtPct(U0)}. Ustaw wzrost ruchu na ${fmtInt(G * 100)}% i porównaj wzrost czekania z wzrostem ruchu.`,
};
const t2: Trap = {
  id: '14.24-ruch-proporcjonalnie', title: 'Czekanie rośnie tak jak ruch',
  claim: `„Ruch wzrośnie o ${fmtPct(G)}, więc czekanie wzrośnie o ${fmtPct(G)}.”`,
  body: `Myślimy proporcjonalnie, a czekanie zależy od ilorazu wykorzystanie / (1 − wykorzystanie). Blisko 100% małe wzrosty ruchu dają wielokrotnie dłuższe czekanie. Jeden serwer wejścia przy ${fmtPct(U0)} czeka średnio ${fmtSec(W0)} s. Ruch większy o ${fmtPct(G)} podnosi wykorzystanie do ${fmtPct(U0 * (1 + G))}, a czekanie do ${fmtSec(W1)} s: ${fmtSec(W1)} / ${fmtSec(W0)} = ${fmtFixed(W1 / W0, 2)}, czyli o ${fmtPct(W1 / W0 - 1)} więcej. Przy ${fmtPct(0.5)} ten sam wzrost ruchu zmieniłby czekanie o ${fmtPct(wallWaitS(0.5 * (1 + G)) / wallWaitS(0.5) - 1)}.`,
  watch: `Ustaw wzrost ruchu na ${fmtInt(G * 100)}%: kropka podjeżdża pod ścianę, a odczyt „wzrost czekania” jest wielokrotnie większy niż wzrost ruchu. Zmniejsz wzrost do ${fmtInt(G_MIN)}%: czekanie rośnie o ${fmtPct(W_MIN / W0 - 1)}, czyli dalej ok. ${krotnie(1 / (1 - U0), 0)} szybciej niż ruch. Przy wykorzystaniu ${fmtPct(U0)} każdy procent ruchu dokłada ok. ${fmtPct(1 / (1 - U0) / 100)} czekania, bo 1 / (1 − ${fmtFixed(U0, 2)}) = ${fmtNum(1 / (1 - U0), 1)}.`,
  demo: t2Demo,
  fix: { lessonId: '14.22', text: 'Prognoza wzrostu ruchu' },
};

export const traps: Trap[] = [t1, t2];

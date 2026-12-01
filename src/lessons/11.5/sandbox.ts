import { fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Demo, OverlaySpec, Readout } from '../../engine/types';
import {
  CFG1, CFG2, CFG3, MEM_OLD, N2, N3, TASK_THR_FRAME, TASK_THR_LOAD, STREAM_W1, STREAM_W2, STREAM_W3, drawWorld1, drawWorld2, drawWorld3, r2, reportedOf, sliceCenter, stats1, stats2, stats3,
  type Cfg1, type Cfg2, type Cfg3, type Rule, type Stats1, type Stats2, type Stats3, type World1, type World2, type World3,
} from './model';
import { CAM_FRONT, CAM_OBLIQUE, Z_REP, diagram, worldScene, zMem, type Look } from './scene';

export interface SandboxState {
  world: 1 | 2 | 3; control: boolean; c1: Cfg1; c2: Cfg2; c3: Cfg3;
  w1: World1; s1: Stats1; w2: World2; s2: Stats2; w3: World3; rep: boolean[]; s3: Stats3;
}
const sms = (x: number): string => (Number.isFinite(x) ? `${fmtSigned(r2(x), 2)} ms` : '— (brak jednej z grup)');
const corrText = (x: number, n: number): string => (Number.isFinite(x) ? fmtFixed(x, 2) : `— (za mało zgłoszeń: ${fmtInt(n)})`);

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'swiat', label: 'Świat', kind: 'choice', default: '1', options: [{ value: '1', label: '1: sprzęt (zakłócająca)' }, { value: '2', label: '2: pamięć (pośrednik)' }, { value: '3', label: '3: zgłoszenie (zderzak)' }] },
    { id: 'kontrola', label: 'Kontroluj trzecią zmienną', help: 'Świat 1: warstwy sprzętu; świat 2: przekrój pamięci; świat 3: tylko zgłoszone.', kind: 'toggle', default: false },
    { id: 'wplyw', label: 'Świat 1: wpływ wysokich cieni', kind: 'slider', default: CFG1.effect, min: -3, max: 5, step: 0.5, format: (v) => `${fmtSigned(v, 1)} ms` },
    { id: 'roznica', label: 'Świat 1: różnica udziału wysokich cieni (mocny − słaby)', kind: 'slider', default: CFG1.gap, min: 0, max: 80, step: 10, format: (v) => `${fmtInt(v)} punktów procentowych` },
    { id: 'pamiec', label: 'Świat 2: o ile build zmniejsza pamięć', kind: 'slider', default: CFG2.move, min: 0, max: 2, step: 0.25, format: (v) => `${fmtFixed(v, 2)} GB` },
    { id: 'wplyw_pamieci', label: 'Świat 2: wpływ pamięci na klatkę', kind: 'slider', default: CFG2.memEffect, min: 0, max: 4, step: 0.5, format: (v) => `${fmtFixed(v, 1)} ms na GB` },
    { id: 'bezposredni', label: 'Świat 2: dodatkowy efekt bezpośredni buildu', kind: 'slider', default: CFG2.direct, min: -2, max: 2, step: 0.5, format: (v) => `${fmtSigned(v, 1)} ms` },
    { id: 'prog_ladowania', label: 'Świat 3: próg ładowania', kind: 'slider', default: CFG3.thrLoad, min: 6, max: 10, step: 0.5, format: (v) => `${fmtFixed(v, 1)} s` },
    { id: 'prog_klatki', label: 'Świat 3: próg klatki', kind: 'slider', default: CFG3.thrFrame, min: 20, max: 28, step: 1, format: (v) => `${fmtInt(v)} ms` },
    { id: 'regula', label: 'Świat 3: reguła zgłoszenia', kind: 'choice', default: 'lub', options: [{ value: 'lub', label: 'ładowanie lub klatka' }, { value: 'i', label: 'ładowanie i klatka' }] },
    { id: 'n', label: 'Liczba sesji', kind: 'slider', default: CFG1.n, min: 300, max: 3000, step: 100, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const p = env.params, n = Number(p.n);
    const c1: Cfg1 = { n, effect: Number(p.wplyw), gap: Number(p.roznica) };
    const c2: Cfg2 = { n, move: Number(p.pamiec), memEffect: Number(p.wplyw_pamieci), direct: Number(p.bezposredni) };
    const c3: Cfg3 = { n, thrLoad: Number(p.prog_ladowania), thrFrame: Number(p.prog_klatki), rule: p.regula as Rule };
    const w1 = drawWorld1(c1, env.rng(STREAM_W1)), w2 = drawWorld2(c2, env.rng(STREAM_W2)), w3 = drawWorld3(n, env.rng(STREAM_W3)), rep = reportedOf(w3, c3);
    return { world: Number(p.swiat) as 1 | 2 | 3, control: Boolean(p.kontrola), c1, c2, c3, w1, s1: stats1(w1), w2, s2: stats2(w2, sliceCenter(c2)), w3, rep, s3: stats3(w3, rep) };
  },
  view: (s) => {
    const on = s.control;
    let over: OverlaySpec;
    if (s.world === 1) over = diagram('Diagram: świat 1', s.c1.effect !== 0 ? [['sprzęt', 'cienie, klatka'], ['cienie', 'klatka']] : [['sprzęt', 'cienie, klatka']], on ? 'sprzęt' : undefined);
    else if (s.world === 2) over = diagram('Diagram: świat 2', [['build', s.c2.direct !== 0 ? 'pamięć GPU, klatka' : 'pamięć GPU'], ['pamięć GPU', 'klatka']], on ? 'pamięć GPU' : undefined);
    else over = diagram('Diagram: świat 3', [['ładowanie', 'zgłoszenie'], ['klatka', 'zgłoszenie']], on ? 'zgłoszenie' : undefined);
    const look: Look = {
      world: s.world, cam: on ? CAM_OBLIQUE : CAM_FRONT, fade: 1, overall: 1, layers: on ? 1 : 0, zAxis: on ? 1 : 0,
      slice: on && s.world !== 1 ? 1 : 0, sliceZ: s.world === 2 ? zMem(sliceCenter(s.c2)) : Z_REP, dim: on && s.world !== 1 ? 1 : 0, overlays: [over],
      caption: on ? 'Kontrola włączona: porównanie wewnątrz warstw, plastra albo samych zgłoszeń.' : 'Bez kontroli: widok z przodu, wszystkie sesje razem.',
    };
    return worldScene(s, look);
  },
  readouts: (s) => {
    const R = (label: string, text: string, value?: number, strong = false): Readout => ({ label, text, value: value !== undefined && Number.isFinite(value) ? value : undefined, strong });
    if (s.world === 1) return [
      R('różnica bez kontroli', sms(s.s1.naive), r2(s.s1.naive), !s.control),
      R('różnica po kontroli sprzętu', sms(s.s1.adjusted), r2(s.s1.adjusted), s.control),
      R('prawda z generatora (tylko w symulacji)', `${fmtSigned(s.c1.effect, 1)} ms`, s.c1.effect),
    ];
    if (s.world === 2) {
      const total = -s.c2.move * s.c2.memEffect + s.c2.direct;
      return [
        R('różnica bez kontroli', sms(s.s2.total), r2(s.s2.total), !s.control),
        R(`różnica w plastrze ${fmtNum(s.s2.slice.lo, 2)}–${fmtNum(s.s2.slice.hi, 2)} GB`, sms(s.s2.slice.diff), r2(s.s2.slice.diff), s.control),
        R('efekt buildu w modelu z pamięcią', sms(s.s2.direct), r2(s.s2.direct)),
        R('prawda: efekt całkowity (tylko w symulacji)', `${fmtSigned(r2(total), 2)} ms`, r2(total)),
        R('prawda: efekt bezpośredni (tylko w symulacji)', `${fmtSigned(s.c2.direct, 1)} ms`, s.c2.direct),
      ];
    }
    return [
      R('korelacja we wszystkich sesjach', corrText(s.s3.all.corr, s.w3.load.length), r2(s.s3.all.corr), !s.control),
      R('korelacja wśród zgłoszonych', corrText(s.s3.rep.corr, s.s3.rep_n), r2(s.s3.rep.corr), s.control),
      R('nachylenie wśród zgłoszonych [ms na s]', Number.isFinite(s.s3.rep.slope) ? fmtFixed(s.s3.rep.slope, 2) : '—', r2(s.s3.rep.slope)),
      R('liczba zgłoszonych sesji', fmtInt(s.s3.rep_n), s.s3.rep_n),
      R('prawda: korelacja (tylko w symulacji)', fmtFixed(0, 2), 0),
    ];
  },
  intro: `Wybierz świat i przełącz „Kontroluj trzecią zmienną”. Ustawienia domyślne świata 1 dają liczby z kroków; w krokach światy 2 i 3 miały ${fmtInt(N2)} i ${fmtInt(N3)} sesji, a pamięć starego buildu ${fmtNum(MEM_OLD)} GB. W świecie 3 ustaw regułę „i” i progi ${fmtNum(TASK_THR_LOAD)} s oraz ${fmtNum(TASK_THR_FRAME)} ms: korelacja wśród zgłoszonych spada w okolice zera. Zmień ziarno polem „Ziarno” pod sceną.`,
};

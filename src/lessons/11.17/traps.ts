import { fmtInt, fmtNum } from '../../engine/format';
import type { CameraSpec, Demo, Trap } from '../../engine/types';
import { B, PRIOR_WORK, REPEAT, TWIN, layoutOf, share, stages } from './model';
import { counterText, gridActors, ladderActors, pct1 } from './scene';

// ── pułapka 1: wartość p nie przesuwa znacznika ──
const CAM_LADDER: CameraSpec = { mode: 'ortho', position: [5.6, 6.4, 30], target: [5.6, 6.4, 0], viewHeight: 10, viewWidth: 14 };
const pDemo: Demo<{ strong: boolean }> = {
  params: [{ id: 'mocne', label: `p = ${fmtNum(B.p)} → p = ${fmtNum(B.pStrong, 4)}`, kind: 'toggle', default: false }],
  init: (env) => ({ strong: env.params.mocne === true }),
  view: (d) => ({
    camera: CAM_LADDER,
    actors: [
      ...ladderActors([{ key: 'B', text: 'B', rung: 'zgodne' }], 'zdanie B na skali pewności', 1),
      { kind: 'labels', id: 'p', items: [
        { key: 'p', pos: [1.0, 3.8, 0.2], text: `p = ${fmtNum(d.strong ? B.pStrong : B.p, 4)}`, style: 'value', color: 'orange', anchor: 'right' },
        { key: 'rodzaj', pos: [0.6, 2.0, 0.2], text: 'rodzaj dowodu: porównanie obserwacyjne', style: 'muted', anchor: 'left' },
      ] },
    ],
    caption: d.strong ? 'Wartość p jest dużo mniejsza, a znacznik stoi tam, gdzie stał: rodzaj dowodu się nie zmienił.' : 'Zdanie B: gracze sami wybrali cienie, więc szczebel „zgodne z”.',
  }),
};

// ── pułapka 2: dwa identyczne sprawdziany ──
const CAM_GRID: CameraSpec = { mode: 'ortho', position: [0, 0.7, 30], target: [0, 0.7, 0], viewHeight: 21, viewWidth: 20 };
const twinDemo: Demo<{ dep: boolean; slots: readonly number[] }> = {
  params: [{ id: 'zalezny', label: 'drugi powtarza pierwszy', kind: 'toggle', default: false }],
  init: (env) => ({ dep: env.params.zalezny === true, slots: layoutOf(env) }),
  view: (d) => {
    const st = stages(PRIOR_WORK, [TWIN, d.dep ? REPEAT : TWIN]), [s0, , s2] = st, last = st[2];
    const lines = d.dep
      ? ['sprawdzian 2: powtarza pierwszy', `działające: ${fmtInt(st[1].work)} × 1 = ${fmtInt(s2.work)}`, `niedziałające: ${fmtInt(st[1].not)} × 1 = ${fmtInt(s2.not)}`]
      : [`sprawdzian 2: niezależny, ${fmtNum(TWIN.sens)} i ${fmtNum(TWIN.fa)}`,
        `działające: ${fmtInt(s0.work)} × ${fmtNum(TWIN.sens)} × ${fmtNum(TWIN.sens)} = ${fmtInt(s2.work)}`,
        `niedziałające: ${fmtInt(s0.not)} × ${fmtNum(TWIN.fa)} × ${fmtNum(TWIN.fa)} = ${fmtInt(s2.not)}`];
    return {
      camera: CAM_GRID,
      actors: [
        ...gridActors(d.slots, last, counterText(last), { muted: true }),
        { kind: 'labels', id: 'rachunek', items: [`sprawdzian 1: czułość ${fmtNum(TWIN.sens)}, fałszywe ${fmtNum(TWIN.fa)}`, ...lines, `szansa: ${pct1(share(last))}`]
          .map((text, i) => ({ key: `r${i}`, pos: [0.4, 7.0 - i * 1.4, 0.2], text, anchor: 'left' as const, style: i === 4 ? 'value' as const : 'normal' as const, color: i === 4 ? 'orange' as const : undefined })) },
      ],
      caption: d.dep ? 'Drugi sprawdzian powtarza pierwszy: żaden klocek nie gaśnie, szansa zostaje po pierwszym.' : 'Dwa niezależne sprawdziany: każdy odsiewa swoją część klocków.',
    };
  },
};

export const traps: Trap[] = [
  {
    id: 'p-wykazano', title: 'Istotny wynik to nie „wykazano”',
    claim: `„p = ${fmtNum(B.p)}, więc wykazano, że cienie wydłużają sesje.”`,
    body: `Kusi, bo „istotne” brzmi jak dowód. Ale [[wartość p]] mówi tylko o jednym z pięciu wyjaśnień zależności z lekcji 11.1: o przypadku. [[zmienna zakłócająca|Zmienna zakłócająca]] (zapaleńcy włączają cienie i grają dłużej), selekcja i [[odwrócona przyczyna]] zostają nietknięte. Szczebel skali wyznacza rodzaj dowodu, a nie wartość p.`,
    watch: `Przełącz p z ${fmtNum(B.p)} na ${fmtNum(B.pStrong, 4)} i patrz na znacznik B.`,
    demo: pDemo,
    fix: { lessonId: '7.2', text: 'Wartość p — czym jest, a czym nie' },
  },
  {
    id: 'piec-dowodow', title: 'Pięć sprawdzianów to nie zawsze pięć dowodów',
    claim: '„Sprawdziłem pięć rzeczy i wszystkie się zgadzają, więc mam pięć dowodów.”',
    body: 'Kusi, bo liczba sprawdzianów wygląda imponująco. Ale sprawdziany zależne (ten sam okres przed, ta sama metryka, ta sama grupa porównawcza) mylą się razem i liczą się jak jeden. Rachunek klocków z lekcji 2.7 działa tylko wtedy, gdy kolejny sprawdzian myli się niezależnie od poprzednich.',
    watch: 'Przełącz „drugi powtarza pierwszy” i porównaj licznik nad klockami.',
    demo: twinDemo,
    fix: { lessonId: '2.7', text: 'Aktualizacja przekonania i warunek niezależności' },
  },
];

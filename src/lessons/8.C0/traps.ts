/**
 * Lekcja 8.C0 — pułapki: losowe sparowanie, wspólna zmiana w czasie, wybór testu po wyniku.
 * Wszystkie na danych stałych 12 graczy; od ziarna zależy tylko losowe sparowanie (pułapka 1) i układ klocków w pionie.
 */
import { fmtFixed, fmtNum } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { Demo, Trap } from '../../engine/types';
import { FIXED, POST, PRE, RHO_SHOWN, RHO_TRAP, STREAM_LAYOUT, STREAM_SHUFFLE, pairStats, postWithRho, randomPairing, shown, statsAtRho, type PairStats } from './model';
import { changeText, flatLayout, levelsFor, pText, pairScene, rhoText, sdDiffText, varText } from './scene';

const AREA = SCENE_AREA.pulapki;
/** Największa możliwa różnica przy dowolnym sparowaniu — oś pułapki 1 nie skacze przy przełączaniu. */
const MAX_ANY = Math.max(...PRE.flatMap((a) => POST.map((b) => Math.abs(b - a))));
const LAYOUT_FIXED = flatLayout(AREA, [...PRE, ...POST], Math.max(...FIXED.diffs.map(Math.abs)));
const LAYOUT_ANY = flatLayout(AREA, [...PRE, ...POST], MAX_ANY);

// ───────────────────────────── 1. losowe sparowanie ─────────────────────────────

interface ShuffleState { pairing: number[]; st: PairStats; random: boolean }
const shuffleDemo: Demo<ShuffleState> = {
  params: [{ id: 'losowo', label: 'Sparuj losowo', kind: 'toggle', default: false }],
  init: (env) => {
    const random = env.params.losowo === true;
    const pairing = random ? randomPairing(env.rng(STREAM_SHUFFLE)) : PRE.map((_, i) => i);
    return { pairing, random, st: pairStats(PRE, pairing.map((j) => POST[j])) };
  },
  view: (s, env) => pairScene({
    pre: PRE, post: POST, pairing: s.pairing, ...levelsFor(env.rng(STREAM_LAYOUT), LAYOUT_ANY, PRE, POST, s.st.diffs),
    means: 1, grow: 1, threads: 1, diffs: 1, layout: LAYOUT_ANY,
    caption: s.random ? 'Każdy „po” przypięty do losowego „przed”: nitki krzyżują się, różnice rozlewają się po osi.' : 'Prawdziwe pary: każdy gracz połączony ze sobą.',
  }),
  readouts: (s) => [
    { label: s.random ? 'odchylenie różnic (w tym losowaniu)' : 'odchylenie różnic', text: `${sdDiffText(s.st.sdDiff)} ms`, value: s.st.sdDiff, tag: 'roznice', strong: true },
    { label: 'p „par”', text: pText(s.st.pPairs), value: s.st.pPairs },
    { label: 'p grup', text: pText(s.st.pGroups), value: s.st.pGroups },
  ],
  intro: 'Przełącz „Sparuj losowo”. Inne losowe sparowanie daje pole „Ziarno” pod sceną.',
};

// ───────────────────────────── 2. wspólna zmiana w czasie ─────────────────────────────

interface CauseState { driver: boolean }
const causeDemo: Demo<CauseState> = {
  params: [{ id: 'sterownik', label: `Sterownik ${changeText(FIXED.change)} ms u wszystkich, build bez efektu`, kind: 'toggle', default: false }],
  init: (env) => ({ driver: env.params.sterownik === true }),
  view: (s, env) => pairScene({
    pre: PRE, post: POST, ...levelsFor(env.rng(STREAM_LAYOUT), LAYOUT_FIXED, PRE, POST, FIXED.diffs),
    means: 1, grow: 1, threads: 1, diffs: 1, layout: LAYOUT_FIXED,
    caption: s.driver ? 'Przyczyna: nowy sterownik w tym samym tygodniu. Build nic nie zmienił.' : 'Przyczyna: build 1.5.',
  }),
  readouts: (s) => [
    { label: 'efekt buildu w tym świecie', text: `${changeText(s.driver ? 0 : FIXED.change)} ms`, value: s.driver ? 0 : FIXED.change },
    { label: 'średnia różnic w parach', text: `${changeText(FIXED.change)} ms`, value: FIXED.change },
    { label: 'p par', text: pText(FIXED.pPairs), value: FIXED.pPairs, strong: true },
  ],
  intro: 'Przełącz przyczynę zmiany i porównaj scenę oraz odczyty.',
};

// ───────────────────────────── 3. wybór testu po wyniku ─────────────────────────────

interface RhoState { rho: number; st: PairStats }
const rhoDemo: Demo<RhoState> = {
  params: [{ id: 'korelacja', label: 'Korelacja przed–po', kind: 'slider', default: RHO_SHOWN, values: RHO_TRAP, min: 0, max: RHO_SHOWN, format: (v) => fmtNum(v, 3) }],
  init: (env) => {
    const v = Number(env.params.korelacja);
    const rho = RHO_TRAP.some((r) => Math.abs(r - v) < 1e-9) ? v : RHO_SHOWN;
    return { rho, st: statsAtRho(rho) };
  },
  view: (s, env) => {
    const post = postWithRho(s.rho);
    return pairScene({
      pre: PRE, post, ...levelsFor(env.rng(STREAM_LAYOUT), LAYOUT_FIXED, PRE, post, s.st.diffs),
      means: 1, grow: 1, threads: 1, diffs: 1, layout: LAYOUT_FIXED,
      caption: `Korelacja przed–po ${fmtNum(s.rho, 3)}; średnie i odchylenia grup bez zmian.`,
    });
  },
  readouts: (s) => [
    { label: 'odchylenie różnic', text: `${sdDiffText(s.st.sdDiff)} ms`, value: s.st.sdDiff, tag: 'roznice' },
    { label: 'p par', text: pText(s.st.pPairs), value: s.st.pPairs, strong: true },
    { label: 'p grup', text: pText(s.st.pGroups), value: s.st.pGroups },
  ],
  intro: 'Przesuwaj korelację. Odczyt „p grup” się nie rusza, bo grupy widzą tylko średnie i odchylenia.',
};

const sh = shown(FIXED);
const R_LOW = RHO_TRAP[1];
const s03 = statsAtRho(R_LOW), s0 = statsAtRho(0);

export const traps: Trap[] = [
  {
    id: 'losowe-pary', title: 'Sparuję, jak mi wygodnie',
    claim: '„Mam tyle samo pomiarów przed i po. Połączę je w pary w kolejności z tabeli i policzę test par.”',
    body: `Para musi być tą samą jednostką. Losowe sparowanie nie usuwa żadnej zmienności, a tylko udaje test par. Przeciętnie wariancja takich różnic to wariancja przed + wariancja po = ${varText(sh.varPre)} + ${varText(sh.varPost)} = ${varText(sh.varPre + sh.varPost)}, czyli odchylenie ok. ${fmtFixed(Math.sqrt(sh.varPre + sh.varPost), 1)} ms zamiast ${sdDiffText(sh.sdDiff)} ms w prawdziwych parach. Wartość p wraca w okolice wyniku testu grup.`,
    watch: 'Włącz „Sparuj losowo”: nitki krzyżują się chaotycznie, a odchylenie różnic skacze o kilka ms.',
    demo: shuffleDemo,
    fix: { lessonId: '8.C1', text: 'Założenie testu par: pary są prawdziwe' },
  },
  {
    id: 'wspolna-zmiana', title: 'Pary usunęły wszystko, co przeszkadza',
    claim: '„Porównuję każdego gracza z nim samym, więc zmiana to efekt buildu.”',
    body: `Para usuwa różnice między graczami, ale nie zmiany w czasie. Wszystko, co zmieniło się między tygodniami u wszystkich (sterownik, sezon, nowe zadanie w Arenie), siedzi w każdej różnicy. Wspólny sterownik ${changeText(FIXED.change)} ms przy buildzie bez efektu daje identyczne dane i to samo p = ${pText(FIXED.pPairs)}.`,
    watch: 'Przełącz przyczynę: scena i p się nie zmieniają, zmienia się tylko odpowiedź na pytanie „co zadziałało”.',
    demo: causeDemo,
    fix: { lessonId: '11.4', text: 'Zagrożenia porównań przed/po' },
  },
  {
    id: 'mniejsze-p', title: 'Wezmę ten test, który da mniejsze p',
    claim: '„Grupy i pary to dwa testy na to samo. Policzę oba i wezmę mniejsze p.”',
    body: `O rachunku decyduje budowa danych, zanim spojrzysz w wynik (zob. 7.9). Przy stałych danych grup: korelacja ${rhoText(FIXED.r)} daje p par = ${pText(FIXED.pPairs)}, korelacja ${fmtNum(R_LOW)} — p par = ${pText(s03.pPairs)} (odchylenie różnic ${sdDiffText(s03.sdDiff)} ms), a korelacja 0 — p par = ${pText(s0.pPairs)}. Test grup za każdym razem daje ${pText(FIXED.pGroups)}. To, który test ma „lepsze p”, zależy od tego, czy pomiary są sparowane, a nie od wyboru po fakcie.`,
    watch: 'Przesuń korelację z najwyższej do 0 i patrz na oba odczyty p.',
    demo: rhoDemo,
    fix: { lessonId: '7.9', text: 'Ogród rozwidlających się ścieżek' },
  },
];

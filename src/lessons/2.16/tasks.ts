/**
 * Lekcja 2.16 — cztery zadania ze specyfikacji:
 *   1 studium (Arena → Tunel z 0,65 na 0,35): najpierw co z Areną, potem predykcja strefy na scenie,
 *   2 liczbowe (Arena → Hol w dwóch krokach), 3 liczbowe w procentach (dłuższa wizyta w Tunelu),
 *   4 kolejność (prognoza tłoku po zmianie jednego przejścia).
 * Klucze liczone z łańcucha Stacji (chainTruth, stepDistributions), nie przepisane ręcznie.
 */
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, SceneSpec, Task } from '../../engine/types';
import { ZONE_IDS } from '../../world';
import {
  ARENA,
  AVATARS,
  CHAIN_T1,
  CHANGE_T1,
  CROWD0,
  CROWD_T1,
  CROWD_T3,
  DISTS_ARENA,
  HOL,
  NAMES,
  P0,
  STATIONARY,
  T3_DWELL,
  TUNEL,
  WARSZTAT,
  argmaxAll,
  blocksOf,
  roundTo,
  shownDiff,
} from './model';
import { CAM_FULL, CAM_TOP, NO_BLOCKS, av1, pText, pct1, perBlockOf, planScene, plainArrow, zoneTable, type ArrowStyle } from './scene';
import { chainMatrix } from '../../world';

// ───────────────────────────── zadanie 1: studium ─────────────────────────────

const P_T1 = chainMatrix(CHAIN_T1);
const T1_FROM = ZONE_IDS.indexOf(CHANGE_T1.from);
const T1_TO = ZONE_IDS.indexOf(CHANGE_T1.to);
const T1_OTHER = WARSZTAT;
const T1_DIFF = CROWD_T1.avatars.map((a, z) => shownDiff(a, CROWD0.avatars[z]));
const T1_BEST = argmaxAll(CROWD_T1.avatars.map((a, z) => a - CROWD0.avatars[z]));
const T1_BEST_NAMES = fmtList(T1_BEST.map((z) => NAMES[z]));
const T1_ARENA_DIFF = T1_DIFF[ARENA];
/** Udział czasu z dwoma miejscami w procentach („30,05%”) i awatary liczone z TEGO zapisu: „200 × 0,3005 = 60,1”. */
const pct2 = (x: number): string => fmtPct(x, 2);
const avOf = (share: number): string => {
  const s4 = roundTo(share, 4);
  return `${fmtInt(AVATARS)} × ${fmtFixed(s4, 4)} = ${av1(AVATARS * s4)}`;
};

const t1Arrow = (i: number, j: number): ArrowStyle =>
  i === T1_FROM && j === T1_TO ? { color: 'orange', text: pText(P_T1[i][j]), textColor: 'orange', tags: ['zmiana'] } : { color: 'blue', text: pText(P_T1[i][j]) };

const t1Demo: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view(): SceneSpec {
    const base = blocksOf(CROWD0.time);
    return planScene({
      P: P_T1,
      arrow: t1Arrow,
      counts: blocksOf(CROWD_T1.time),
      perBlock: perBlockOf(AVATARS),
      base,
      values: CROWD_T1.avatars.map((a, z) => `${av1(a)} (${fmtSigned(T1_DIFF[z], 1)})`),
      valueColor: 'accent',
      camera: CAM_FULL,
      caption: `Po zmianie ${NAMES[T1_FROM]} → ${NAMES[T1_TO]} na ${pText(CHANGE_T1.p)}: pomarańczowe klocki to przyrost, szara kreska — dawna wysokość. W nawiasie różnica w awatarach (z ${fmtInt(AVATARS)}).`,
    });
  },
};

// ───────────────────────────── zadanie 2: Arena → Hol w dwóch krokach ─────────────────────────────

const T2_ANSWER = DISTS_ARENA[2][HOL];
/** Drogi Arena → ? → Hol: strefy pośrednie z niezerową szansą. */
const T2_VIA = P0[ARENA].flatMap((p, m) => (p > 0 && P0[m][HOL] > 0 ? [m] : []));
const T2_DEAD = P0[ARENA].flatMap((p, m) => (p > 0 && P0[m][HOL] === 0 ? [m] : []));

const t2Demo: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view: () =>
    planScene({
      P: P0,
      arrow: plainArrow(P0),
      counts: NO_BLOCKS,
      perBlock: 1,
      camera: CAM_TOP,
      caption: 'Plan Stacji z góry. Każda strzałka to drzwi w jedną stronę z szansą przejścia.',
    }),
};

// ───────────────────────────── zadanie 3: dłuższa wizyta w Tunelu ─────────────────────────────

const T3_PROD = CROWD0.visits[TUNEL] * T3_DWELL.mean;
const T3_ANSWER = CROWD_T3.time[TUNEL] * 100;
const T3_OLD_SUM = (T3_PROD / CROWD0.sum) * 100;
/** Liczby rachunku z dwoma miejscami — tak, żeby suma i różnica z pokazanych liczb się zgadzały. */
const r2 = (x: number): number => roundTo(x, 2);
const T3_SHOWN = { visits: roundTo(CROWD0.visits[TUNEL], 3), sum: r2(CROWD0.sum), oldProd: r2(CROWD0.prods[TUNEL]) };
const T3_NEW_PROD = r2(T3_SHOWN.visits * T3_DWELL.mean);
const T3_NEW_SUM = r2(T3_SHOWN.sum - T3_SHOWN.oldProd + T3_NEW_PROD);

/** Scena zadania 3 (przed odpowiedzią): plan i tabela „Z wizyt na czas” z kroku 6 — stan sprzed zmiany. */
const t3Demo: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view: () =>
    planScene({
      P: P0,
      arrow: plainArrow(P0),
      counts: blocksOf(CROWD0.time),
      perBlock: perBlockOf(AVATARS),
      values: CROWD0.avatars.map(av1),
      overlay: zoneTable('Z wizyt na czas — przed zmianą', [
        { header: 'udział wizyt', values: CROWD0.visits.map(pct1) },
        { header: 'średni czas wizyty', values: CROWD0.dwell.map((d) => `${fmtInt(d)} s`) },
        { header: 'udział czasu', values: CROWD0.time.map(pct1), strong: true },
      ]),
      caption: `Stan sprzed zmiany: stosy według czasu, ${fmtInt(AVATARS)} awatarów (1 klocek = 1 awatar).`,
    }),
};

// ───────────────────────────── lista zadań ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'studium',
    id: '2.16-z1',
    title: 'Zmiana w Arenie',
    prompt: 'Dwa etapy odblokowują się po kolei: najpierw los Areny, potem strefa, która zyska najwięcej.',
    intro: `Zmieniamy jedno przejście: ${NAMES[T1_FROM]} → ${NAMES[T1_TO]} z ${pText(P0[T1_FROM][T1_TO])} na ${pText(CHANGE_T1.p)}, więc do strefy ${NAMES[T1_OTHER]} idzie teraz ${pText(P_T1[T1_FROM][T1_OTHER])}. Reszta tabeli i średnie czasy wizyt bez zmian. W Stacji jest naraz ${fmtInt(AVATARS)} awatarów.`,
    stages: [
      {
        kind: 'wybor',
        id: '2.16-z1a',
        title: 'Co z Areną',
        prompt: `**Co stanie się z liczbą awatarów w Arenie?**`,
        options: [
          {
            id: 'wiecej',
            text: 'Będzie ich więcej.',
            correct: false,
            why: `Kusi, bo z Warsztatu do Areny wraca się z szansą ${pText(P0[WARSZTAT][ARENA])}, więc awatary krążą teraz bliżej Areny. Ale liczy się czas, nie bliskość: sprawdź, gdzie nowa trasa każe awatarom spędzać więcej sekund.`,
          },
          {
            id: 'bez-zmian',
            text: 'Tyle samo — zmieniło się tylko wyjście z Areny, nie wejście.',
            correct: false,
            why: `Kusi, bo udział wizyt w Arenie prawie się nie rusza: z ${pct1(CROWD0.visits[ARENA])} na ${pct1(CROWD_T1.visits[ARENA])}. Ale tłok to udział czasu: gdy w innej strefie przybędzie czasu, udział Areny w czasie się zmieni, choć jej wizyt jest prawie tyle samo.`,
          },
          {
            id: 'mniej',
            text: 'Będzie ich mniej.',
            correct: true,
            why: `Tak: ${av1(CROWD0.avatars[ARENA])} → ${av1(CROWD_T1.avatars[ARENA])} (${fmtSigned(T1_ARENA_DIFF, 1)}). Wizyt w Arenie jest prawie tyle samo, ale przybyło długich wizyt w Warsztacie (${fmtInt(CROWD0.dwell[WARSZTAT])} s), a udziały czasu sumują się do 100% — Arenie zostaje mniej.`,
          },
        ],
        hints: [
          `Awatary wychodzące z Areny trafiają teraz częściej do Warsztatu, gdzie wizyta trwa średnio ${fmtInt(CROWD0.dwell[WARSZTAT])} s.`,
          'Udziały czasu wszystkich stref sumują się do 100%. Jeśli jakaś strefa zyska dużo czasu, ktoś musi stracić.',
          `Udział wizyt Areny: ${pct1(CROWD0.visits[ARENA])} → ${pct1(CROWD_T1.visits[ARENA])}, prawie bez zmian. Udział czasu Warsztatu: ${pct1(CROWD0.time[WARSZTAT])} → ${pct1(CROWD_T1.time[WARSZTAT])}. Udział czasu Areny: ${pct1(CROWD0.time[ARENA])} → ${pct1(CROWD_T1.time[ARENA])}, czyli ${fmtInt(AVATARS)} × ${fmtFixed(CROWD_T1.time[ARENA], 4)} = ${av1(CROWD_T1.avatars[ARENA])} awatara zamiast ${av1(CROWD0.avatars[ARENA])}.`,
        ],
        explanation: `Arena traci, choć zmieniliśmy tylko wyjście z niej: liczy się udział czasu, a ten przesunął się do Warsztatu. „Bez zmian” to typowa pomyłka liczenia wizyt zamiast czasu.`,
        samples: { correct: ['mniej'], wrong: ['bez-zmian'] },
      },
      {
        kind: 'predykcja',
        id: '2.16-z1b',
        title: 'Kto zyska najwięcej',
        prompt: '**Która strefa zyska najwięcej awatarów?** Po odpowiedzi zobaczysz plan z nowymi stosami.',
        input: { type: 'choice', options: ZONE_IDS.map((id, z) => ({ id, text: NAMES[z] })) },
        hints: [
          'Zacznij od drzwi, które zmieniliśmy: dokąd trafiają teraz awatary wychodzące z Areny?',
          'Strefa, do której idzie więcej ruchu i w której wizyty są długie, zyska najwięcej czasu.',
          `Nowy rozkład stacjonarny, potem iloczyny „udział wizyt × średni czas” i ich udziały: ${NAMES[WARSZTAT]} ${pct1(CROWD0.time[WARSZTAT])} → ${pct2(CROWD_T1.time[WARSZTAT])} czasu, z ${fmtInt(AVATARS)} awatarów ${av1(CROWD0.avatars[WARSZTAT])} → ${av1(CROWD_T1.avatars[WARSZTAT])}.`,
        ],
        explanation: `Najwięcej zyskuje ${T1_BEST_NAMES}: dostaje więcej ruchu z Areny, a wizyta trwa tam długo.`,
        demo: t1Demo,
        reveal(answer) {
          const z = ZONE_IDS.indexOf(String(answer) as (typeof ZONE_IDS)[number]);
          const truthText = T1_BEST.map((k) => `${NAMES[k]}: ${fmtSigned(T1_DIFF[k], 1)} (${av1(CROWD0.avatars[k])} → ${av1(CROWD_T1.avatars[k])})`).join('; ');
          if (T1_BEST.includes(z)) return { truthText, verdict: 'trafione', comment: `Tak. Arena traci ${fmtNum(Math.abs(T1_ARENA_DIFF), 1)}, bo przybyło długich wizyt gdzie indziej.` };
          const comment =
            z === T1_TO
              ? `${NAMES[z]}: ${fmtSigned(T1_DIFF[z], 1)}. Do Tunelu idzie teraz mniej awatarów z Areny, nie więcej — pomylony kierunek zmiany.`
              : z === ARENA
                ? `${NAMES[z]}: ${fmtSigned(T1_DIFF[z], 1)} — Arena traci, bo jej udział w czasie maleje, gdy przybywa czasu w Warsztacie.`
                : `${z >= 0 ? `${NAMES[z]}: ${fmtSigned(T1_DIFF[z], 1)}. ` : ''}Najwięcej zyskuje strefa, do której trafia dodatkowy ruch z Areny i w której wizyty są długie.`;
          return { truthText, verdict: 'daleko', comment };
        },
        samples: { correct: ZONE_IDS[T1_BEST[0]], wrong: ZONE_IDS[T1_TO] },
      },
    ],
    hints: [
      `Awatary wychodzące z Areny trafiają teraz częściej do Warsztatu, gdzie wizyta trwa ${fmtInt(CROWD0.dwell[WARSZTAT])} s.`,
      'Przelicz w piaskownicy: wybierz to przejście, ustaw szansę i odczytaj rozkład stacjonarny, potem udział czasu.',
      `${NAMES[WARSZTAT]}: ${pct2(CROWD_T1.time[WARSZTAT])} czasu, czyli ${avOf(CROWD_T1.time[WARSZTAT])} awatara; ${NAMES[ARENA]}: ${pct2(CROWD_T1.time[ARENA])}, czyli ${avOf(CROWD_T1.time[ARENA])} — bo przybyło czasu w Warsztacie, a suma udziałów jest stała.`,
    ],
    explanation: `Zmiana wyjścia z Areny przesuwa czas do Warsztatu (${fmtSigned(T1_DIFF[WARSZTAT], 1)}), a Arena traci (${fmtSigned(T1_ARENA_DIFF, 1)}), choć jej wizyt jest prawie tyle samo. Wizyty i tłok to dwie różne miary.`,
  },
  {
    kind: 'liczbowe',
    id: '2.16-z2',
    title: 'Z Areny do Holu w dwóch krokach',
    prompt: '**Awatar właśnie wszedł do Areny. Jaka jest szansa, że po dwóch przejściach będzie w Holu?** Szanse przejść odczytaj z planu.',
    answer: T2_ANSWER,
    tolerance: 0.005,
    answerText: fmtFixed(T2_ANSWER, 4),
    mistakes: [
      { value: P0[TUNEL][HOL], tolerance: 0.005, message: 'To szansa samego drugiego przejścia, z Tunelu do Holu. Najpierw awatar musi trafić z Areny do Tunelu.' },
      { value: P0[ARENA][TUNEL], tolerance: 0.005, message: 'To szansa samego pierwszego przejścia. Z Tunelu nie każdy idzie do Holu.' },
      { value: STATIONARY[HOL], tolerance: 0.005, message: 'To udział Holu w rozkładzie stacjonarnym — długofalowo, po wielu krokach. Pytanie dotyczy dokładnie dwóch przejść.' },
    ],
    solution: [
      `Drogi Arena → ? → Hol: z Areny są drzwi do stref: ${fmtList(P0[ARENA].flatMap((p, m) => (p > 0 ? [NAMES[m]] : [])))}. ${T2_DEAD.length > 0 ? `${fmtList(T2_DEAD.map((m) => NAMES[m]))} nie ma drzwi do Holu.` : ''}`,
      ...T2_VIA.map((m) => `droga przez ${NAMES[m]} = szansa Arena → ${NAMES[m]} × szansa ${NAMES[m]} → Hol = ${pText(P0[ARENA][m])} × ${pText(P0[m][HOL])} = ${fmtFixed(P0[ARENA][m] * P0[m][HOL], 4)}`),
      `szansa po dwóch przejściach = suma dróg = ${fmtFixed(T2_ANSWER, 4)}`,
    ],
    hints: [
      'Wypisz wszystkie drogi Arena → ? → Hol. Jakie drzwi prowadzą z Areny?',
      `Z Areny wychodzi się do stref: ${fmtList(P0[ARENA].flatMap((p, m) => (p > 0 ? [NAMES[m]] : [])))}. ${T2_DEAD.length > 0 ? `${fmtList(T2_DEAD.map((m) => NAMES[m]))} nie ma drzwi do Holu — zostaje druga droga.` : ''}`,
      T2_VIA.map((m) => `Arena → ${NAMES[m]} → Hol: ${pText(P0[ARENA][m])} × ${pText(P0[m][HOL])} = ${fmtFixed(P0[ARENA][m] * P0[m][HOL], 4)}`).join('; ') + '.',
    ],
    explanation: 'To prawdopodobieństwo całkowite w dwóch krokach: rozbijamy na strefy pośrednie i sumujemy „szansa pierwszego przejścia × szansa drugiego”. Drogi bez drzwi do Holu dają zero.',
    demo: t2Demo,
    samples: { correct: fmtFixed(T2_ANSWER, 4), wrong: fmtNum(P0[TUNEL][HOL], 2) },
  },
  {
    kind: 'liczbowe',
    id: '2.16-z3',
    title: 'Dłuższa wizyta w Tunelu',
    prompt: `Przy wejściu do Tunelu doczytują się zasoby i średnia wizyta wydłuża się z ${fmtInt(CROWD0.dwell[TUNEL])} do ${fmtInt(T3_DWELL.mean)} s. Tabela przejść bez zmian. Liczby sprzed zmiany są w tabeli; suma iloczynów „udział wizyt × średni czas” wynosi ${fmtFixed(T3_SHOWN.sum, 2)} s.\n\n**Jaki będzie udział czasu w Tunelu?** Wpisz w procentach.`,
    demo: t3Demo,
    answer: T3_ANSWER,
    tolerance: 0.3,
    unit: '%',
    answerText: `${fmtNum(T3_ANSWER, 1)}%`,
    mistakes: [
      { value: CROWD0.visits[TUNEL] * 100, tolerance: 0.3, message: 'To udział wizyt w Tunelu. Dłuższa wizyta nie zmienia liczby wizyt — zmienia czas.' },
      { value: T3_OLD_SUM, tolerance: 0.3, message: 'W mianowniku została stara suma iloczynów. Iloczyn Tunelu wzrósł, więc suma też.' },
    ],
    solution: [
      `Udziały wizyt się nie zmieniają (tabela ta sama). Tunel: ${fmtFixed(T3_SHOWN.visits, 3)}.`,
      `nowy iloczyn Tunelu = udział wizyt × nowy czas = ${fmtFixed(T3_SHOWN.visits, 3)} × ${fmtInt(T3_DWELL.mean)} = ${fmtFixed(T3_NEW_PROD, 2)}`,
      `nowa suma iloczynów = stara suma − stary iloczyn Tunelu + nowy = ${fmtFixed(T3_SHOWN.sum, 2)} − ${fmtFixed(T3_SHOWN.oldProd, 2)} + ${fmtFixed(T3_NEW_PROD, 2)} = ${fmtFixed(T3_NEW_SUM, 2)}`,
      `udział czasu Tunelu = ${fmtFixed(T3_NEW_PROD, 2)} / ${fmtFixed(T3_NEW_SUM, 2)} = ${fmtFixed(T3_NEW_PROD / T3_NEW_SUM, 3)}, czyli ${fmtNum(T3_ANSWER, 1)}%`,
    ],
    hints: [
      'Co się zmienia: wizyty czy czas? Tabela przejść jest ta sama.',
      `Zmień tylko iloczyn Tunelu („udział wizyt × średni czas”) i przelicz sumę wszystkich iloczynów. Stara suma: ${fmtFixed(T3_SHOWN.sum, 2)} s, stary iloczyn Tunelu: ${fmtFixed(T3_SHOWN.oldProd, 2)}.`,
      `${fmtFixed(T3_SHOWN.visits, 3)} × ${fmtInt(T3_DWELL.mean)} = ${fmtFixed(T3_NEW_PROD, 2)}; suma ${fmtFixed(T3_SHOWN.sum, 2)} − ${fmtFixed(T3_SHOWN.oldProd, 2)} + ${fmtFixed(T3_NEW_PROD, 2)} = ${fmtFixed(T3_NEW_SUM, 2)}; ${fmtFixed(T3_NEW_PROD, 2)} / ${fmtFixed(T3_NEW_SUM, 2)} = ${fmtFixed(T3_NEW_PROD / T3_NEW_SUM, 3)}, czyli ${fmtNum(T3_ANSWER, 1)}%.`,
    ],
    explanation: `Udział wizyt Tunelu zostaje ${pct1(CROWD0.visits[TUNEL])}, a udział czasu rośnie z ${pct1(CROWD0.time[TUNEL])} do ${pct1(CROWD_T3.time[TUNEL])}. Pozostałe strefy tracą czas proporcjonalnie, bo rośnie wspólny mianownik.`,
    samples: { correct: fmtNum(T3_ANSWER, 1), wrong: fmtNum(CROWD0.visits[TUNEL] * 100, 1) },
  },
  {
    kind: 'kolejnosc',
    id: '2.16-z4',
    title: 'Prognoza tłoku krok po kroku',
    prompt: '**Ułóż kroki prognozy tłoku po zmianie jednego przejścia** — od zmiany w tabeli do liczby awatarów w strefach.',
    items: [
      { id: 'tabela', text: 'Zmień szansę przejścia i rozdziel resztę wiersza tak, żeby sumował się do 1.', why: 'Bez poprawnej tabeli wszystko dalej liczy się z błędnych szans; wiersz musi sumować się do 1, bo awatar zawsze gdzieś wychodzi.' },
      { id: 'stacjonarny', text: 'Policz rozkład stacjonarny (albo przesuwaj rozkład krok po kroku, aż przestanie się zmieniać).', why: 'Daje udział wizyt na dłuższą metę — punkt wyjścia do czasu.' },
      { id: 'iloczyny', text: 'Pomnóż udział wizyt każdej strefy przez średni czas wizyty.', why: 'Tłok liczy się czasem: długie wizyty ważą więcej.' },
      { id: 'udzialy', text: 'Podziel każdy iloczyn przez sumę iloczynów.', why: 'Zamienia iloczyny na udziały czasu, które sumują się do 1.' },
      { id: 'awatary', text: 'Pomnóż udziały czasu przez liczbę awatarów w Stacji.', why: 'Dopiero na końcu przeskalowujemy udziały na awatary; wcześniej nie ma czego skalować.' },
    ],
    hints: [
      'Zacznij od tabeli, skończ na awatarach. Co musi być policzone, zanim da się mówić o czasie?',
      'Czas liczymy z wizyt, a wizyty — z tabeli. Przeskalowanie na awatary ma sens dopiero dla udziałów czasu.',
      'Kolejność: tabela → rozkład stacjonarny → iloczyny „udział wizyt × czas” → podział przez sumę → razy liczba awatarów.',
    ],
    explanation: 'Typowe pomyłki: pominięcie mnożenia przez czas (prognoza w wizytach zamiast w tłoku) albo przeskalowanie na awatary, zanim policzy się rozkład stacjonarny.',
    samples: { correct: ['tabela', 'stacjonarny', 'iloczyny', 'udzialy', 'awatary'], wrong: ['tabela', 'stacjonarny', 'awatary', 'iloczyny', 'udzialy'] },
  },
];

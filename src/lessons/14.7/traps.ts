import { fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import {
  BAD_DAY, CAMPAIGN_COHORT, CAMPAIGN_FACTOR, CAMPAIGN_SIZE_FACTOR, MAX_AGE, TODAY,
  campaignWorld, columnWeightedMean, diagonalCells, stepGrid, truthGrid,
} from './model';
import { cellKey, tableScene } from './scene';

const LATE = BAD_DAY - 1;
const retText = (r: number): string => fmtNum(r * 100, 2);
const idxText = (v: number): string => fmtNum(v, 3);
const lateAges = Math.min(MAX_AGE, TODAY - LATE);

const showRowOrDiagonal: Demo<{ diagonal: boolean }> = {
  params: [{ id: 'pokaz', label: 'Wyróżnij', kind: 'choice', default: 'wiersz', options: [{ value: 'wiersz', label: `wiersz kohorty ${LATE}` }, { value: 'przekatna', label: `przekątną dnia ${BAD_DAY}` }] }],
  init: (env) => ({ diagonal: env.params.pokaz === 'przekatna' }),
  view: (s) => {
    const g = stepGrid();
    return tableScene({
      grid: g, mode: 'retention', retText, idxText, small: true,
      orange: new Set(s.diagonal ? diagonalCells(g, BAD_DAY).map((x) => cellKey(x.cohort, x.age)) : [cellKey(LATE, 1)]),
      frame: s.diagonal ? null : { c0: LATE, c1: LATE, d0: 0, d1: lateAges },
      caption: s.diagonal
        ? `Pomarańczowe: wszystkie komórki dnia kalendarza ${BAD_DAY} — każda o połowę niższa od zwykłej.`
        : `Wiersz kohorty ${LATE}: dół tylko w d1, dalej wraca do normy.`,
    });
  },
  readouts: (s) => {
    const g = stepGrid();
    return [{ label: `kohorta ${LATE}, d1 → d${lateAges}`, text: Array.from({ length: lateAges }, (_, i) => retText(g.retention[LATE - 1][i + 1])).join(' → ') + '%' },
      { label: 'wyróżnione', text: s.diagonal ? `dzień kalendarza ${BAD_DAY}` : `wiersz ${LATE}` }];
  },
};

const D7 = MAX_AGE;
const campaignDemo: Demo<{ campaign: boolean }> = {
  params: [{ id: 'kampania', label: `Kampania w dniu ${CAMPAIGN_COHORT}`, kind: 'toggle', default: false }],
  init: (env) => ({ campaign: Boolean(env.params.kampania) }),
  view: (s) => tableScene({
    grid: truthGrid(campaignWorld(s.campaign)), mode: 'retention', retText, idxText, small: true,
    orange: new Set(s.campaign ? Array.from({ length: MAX_AGE }, (_, i) => cellKey(CAMPAIGN_COHORT, i + 1)) : []),
    frame: { c0: 1, c1: TODAY - D7, d0: D7, d1: D7 },
    caption: s.campaign
      ? `Kohorta ${CAMPAIGN_COHORT}: ${fmtInt(campaignWorld(true).sizes[CAMPAIGN_COHORT - 1])} graczy z kampanii, słabszych. Pozostałe kohorty bez zmian.`
      : 'Wszystkie kohorty zachowują się tak samo. Ramka: kolumna d7.',
  }),
  formulas: (s) => {
    const g = truthGrid(campaignWorld(s.campaign)), m = columnWeightedMean(g, D7);
    const rows = Array.from({ length: TODAY - D7 }, (_, i) => i + 1);
    return [{
      result: { label: 'średnia ważona kolumny d7', value: m.value, text: `${fmtFixed(m.value * 100, 1)}%`, tag: 'dol' },
      expr: ['(', ...rows.flatMap((c, i) => [...(i ? ['+'] : []), { label: `aktywni ${c}/d7`, value: g.active[c - 1][D7], text: fmtInt(g.active[c - 1][D7]) }]), ')', '/',
        '(', ...rows.flatMap((c, i) => [...(i ? ['+'] : []), { label: `gracze kohorty ${c}`, value: g.world.sizes[c - 1], text: fmtInt(g.world.sizes[c - 1]) }]), ')'],
    }];
  },
  readouts: (s) => {
    const g = truthGrid(campaignWorld(s.campaign)), m = columnWeightedMean(g, D7);
    return [
      { label: 'średnia ważona kolumny d7', text: `${fmtFixed(m.value * 100, 1)}%`, value: m.value, strong: true },
      { label: `kohorty ${CAMPAIGN_COHORT - 1} i ${CAMPAIGN_COHORT + 1} w d7`, text: `${retText(g.retention[CAMPAIGN_COHORT - 2][D7])}% i ${retText(g.retention[CAMPAIGN_COHORT][D7])}%` },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'kolumna-d1', title: 'Najniższa retencja dnia 1 to nie zawsze najgorsi gracze',
    claim: `„Kohorta ${LATE} ma najniższą retencję dnia 1 — ten dzień przyniósł najgorszych graczy.”`,
    body: `Myśl brzmi rozsądnie, bo kolumna d1 porównuje kohorty. Ale komórka ${LATE}/d1 przypada na dzień kalendarza ${LATE} + 1 = ${LATE + 1}. Dół w jednej komórce wiersza, który dalej wraca do normy, to kalendarz, nie gracze. Gorsza kohorta byłaby niżej w każdym swoim dniu. Okna obserwacji i dni niepełne omawia lekcja 10.8.`,
    watch: `Przełącz „Wyróżnij”: wiersz kohorty ${LATE} wraca do normy po d1, a cała przekątna dnia ${BAD_DAY} jest o połowę niżej.`,
    demo: showRowOrDiagonal,
    fix: { lessonId: '11.4', text: 'zdarzenie współbieżne' },
  },
  {
    id: 'srednia-kolumny', title: 'Średnia kolumny miesza wiek, skład i kalendarz',
    claim: '„Średnia retencja d7 spadła w tym tygodniu — produkt się pogarsza.”',
    body: `Kusi, bo średnia ze wszystkich kohort w kolumnie d7 wygląda na miarę produktu. Ale w kolumnie d7 widać tylko najstarsze kohorty, a ich skład się zmienia (kampanie, święta). Duża kampania w dniu ${CAMPAIGN_COHORT} daje kohortę ${krotnie(CAMPAIGN_SIZE_FACTOR)} większą i słabszą (${fmtNum(CAMPAIGN_FACTOR, 2)} × zwykła retencja). Jej waga w [[średnia ważona|średniej ważonej]] rośnie, więc średnia kolumny spada, choć kohorty ${CAMPAIGN_COHORT - 1} i ${CAMPAIGN_COHORT + 1} zachowują się dokładnie tak samo. Rozkład zmiany na skład i resztę pokazuje lekcja 11.12.`,
    watch: `Włącz „Kampania w dniu ${CAMPAIGN_COHORT}”: średnia ważona kolumny d7 spada, a komórki kohort ${CAMPAIGN_COHORT - 1} i ${CAMPAIGN_COHORT + 1} w d7 się nie zmieniają.`,
    demo: campaignDemo,
    fix: { lessonId: '1.13', text: 'średnia ważona' },
  },
];


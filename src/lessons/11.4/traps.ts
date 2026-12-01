import { fmtFixed, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, ParamDef, Trap } from '../../engine/types';
import { ADOPTION, DRIVERS_MS, MEASURE_MS, STEP7_EFFECT, TREND_RATE, cfgWith, dailyOf, shiftOf, shownSum, windowMeans, type Config, type SwitchId } from './model';
import { inputFor, sceneOf } from './scene';

const fS = (x: number): string => fmtSigned(x, 2);
const f2 = (x: number): string => fmtFixed(x, 2);

/** Pokaz: świat z ustalonymi przełącznikami, suwaki zmieniają część ustawień. */
function worldDemo(params: ParamDef[], cfgOf: (env: Env) => Config, intro: string): Demo<{ cfg: Config }> {
  return {
    params,
    init: (env) => ({ cfg: cfgOf(env) }),
    view: (s, env) => sceneOf(inputFor(s.cfg, env)),
    readouts: (s, env) => {
      const diff = windowMeans(s.cfg, dailyOf(s.cfg, env)).diff, sum = shownSum(s.cfg);
      return [
        { label: 'prawdziwy efekt', text: `${fS(s.cfg.tau)} ms`, value: s.cfg.tau, tag: 'prawda' },
        { label: 'oczekiwany wynik przed/po', text: `${fS(sum)} ms`, value: sum, tag: 'razem', strong: true },
        { label: 'różnica okien (z danych)', text: `${fS(diff)} ms`, value: diff, tag: 'srednie' },
      ];
    },
    intro,
  };
}

// ── pułapka 1: „się znoszą” ──
const T1_ON: SwitchId[] = ['trend', 'pomiar'];
const T1_STRONG = 2 * TREND_RATE;
const t1 = (rate: number): Config => cfgWith(T1_ON, { tau: STEP7_EFFECT, trendRate: rate });
const t1Shifts = (rate: number): number => shownSum(t1(rate)) - STEP7_EFFECT;

// ── pułapka 2: grupa porównawcza ──
const T2_ON: SwitchId[] = ['trend', 'sterowniki', 'sklad', 'pomiar'];
const t2 = (hol: boolean): Config => cfgWith(T2_ON, { hol });

// ── pułapka 3: wynik bliski zera ──
const t3 = (measure: boolean): Config => cfgWith(measure ? ['przyjecie', 'pomiar'] : ['przyjecie'], { tau: STEP7_EFFECT, adoption: ADOPTION });

export const traps: Trap[] = [
  {
    id: 'znosza-sie', title: 'Zagrożenia się znoszą',
    claim: '„Zagrożenia działają w różne strony, więc w praktyce się znoszą.”',
    body: `Kusi, bo w kroku 8 zmiana zapisu częściowo zniosła trend i skład. Ale znoszenie zależy od przypadkowych sił. Przy prawdziwym efekcie ${fS(STEP7_EFFECT)} ms trend (${fS(shiftOf('trend', t1(TREND_RATE)))}) i zmiana pomiaru (${fS(shiftOf('pomiar', t1(TREND_RATE)))}) dają razem ${fS(t1Shifts(TREND_RATE))}, więc widać tylko ${fS(shownSum(t1(TREND_RATE)))} ms. Przy trendzie dwa razy silniejszym (${fS(T1_STRONG)} ms dziennie) suma przesunięć to ${fS(t1Shifts(T1_STRONG))}, a „efekt” ${fS(shownSum(t1(T1_STRONG)))} ms. Te same zjawiska dają inny wynik, a suma przesunięć zmienia znak.\n\nKażde zagrożenie sprawdza się osobno, własnym sprawdzianem. Liczenie na to, że „się zniosą”, to zgadywanie.`,
    watch: `Przesuń suwak siły trendu z ${fS(TREND_RATE)} na ${fS(T1_STRONG)} ms dziennie i patrz na sumę w wodospadzie oraz na oczekiwany wynik.`,
    demo: worldDemo(
      [{ id: 'tempo', label: 'Siła trendu (ms na dzień)', kind: 'slider', default: TREND_RATE, min: -0.06, max: 0.06, step: 0.01, format: (v) => `${fmtSigned(v, 2)} ms/dzień` }],
      (env) => t1(typeof env.params.tempo === 'number' ? env.params.tempo : TREND_RATE),
      `Build naprawdę działa (${fS(STEP7_EFFECT)} ms). Włączone: trend i zmiana pomiaru.`,
    ),
    fix: { lessonId: '11.14', text: 'Sprawdziany wiarygodności' },
  },
  {
    id: 'grupa-porownawcza', title: 'Grupa porównawcza nie zwalnia z listy',
    claim: '„Mam grupę porównawczą, więc lista zagrożeń mnie nie dotyczy.”',
    body: `Kusi, bo [[grupa porównawcza]] (lekcja 11.8) usuwa trend i zdarzenia współbieżne. Ale usuwa tylko to, co dotyka obu grup tak samo. Zmiana składu i zmiana pomiaru zaszły tylko w Arenie, a wybór najgorszych sektorów dotyczy tylko wybranych jednostek. Te zagrożenia zostają.\n\nBez Holu oczekiwany wynik Areny to ${fS(shownSum(t2(false)))} ms. Różnica Arena − Hol usuwa trend (${fS(shiftOf('trend', t2(false)))}) i sterowniki (${fS(DRIVERS_MS)}), ale zostaje ${fS(shownSum(t2(true)))} ms: skład (${fS(shiftOf('sklad', t2(true)))}) i pomiar (${fS(shiftOf('pomiar', t2(true)))}). Build nadal nic nie robi.`,
    watch: 'Włącz „Hol jako grupa porównawcza”: wykres pokazuje różnicę Arena − Hol, trend i sterowniki znikają z wodospadu, skład i pomiar zostają.',
    demo: worldDemo(
      [{ id: 'hol', label: 'Hol jako grupa porównawcza', kind: 'toggle', default: false }],
      (env) => t2(env.params.hol === true),
      'Build nic nie robi. Włączone: trend, sterowniki GPU (dotykają Areny i Holu), zmiana składu i zmiana pomiaru (tylko Arena).',
    ),
    fix: { lessonId: '11.8', text: 'Różnica w różnicach' },
  },
  {
    id: 'bliski-zera', title: 'Wynik bliski zera',
    claim: '„Wynik przed/po jest bliski zera, więc build nie działa.”',
    body: `Kusi, bo brak efektu wygląda na rozstrzygnięcie. Ale [[niepełne przyjęcie]] zmniejsza prawdziwy efekt ${f2(STEP7_EFFECT)} ms do ${fmtFixed(ADOPTION, 1)} × (${fmtFixed(STEP7_EFFECT, 1)}) = ${f2(ADOPTION * STEP7_EFFECT)} ms, a nowy zapis, który też ma tylko ${fmtPct(ADOPTION)} sesji, dokłada ${fmtFixed(ADOPTION, 1)} × ${f2(MEASURE_MS)} = ${fS(shiftOf('pomiar', t3(true)))} ms: razem ${f2(ADOPTION * STEP7_EFFECT)} + ${f2(shiftOf('pomiar', t3(true)))} = ${fS(shownSum(t3(true)))} ms. Wynik bliski zera chowa działający build.\n\nBrak różnicy nie dowodzi braku efektu (lekcja 7.12). Pomaga dawka–efekt: im większy odsetek sesji na nowej wersji, tym większa zmiana (lekcja 11.14).`,
    watch: `Wyłącz zmianę pomiaru: oczekiwany wynik wraca do ${f2(ADOPTION * STEP7_EFFECT)} ms. Zostaje rozmycie przez niepełne przyjęcie.`,
    demo: worldDemo(
      [{ id: 'pomiar', label: 'zmiana pomiaru (zapis co sekundę)', kind: 'toggle', default: true }],
      (env) => t3(env.params.pomiar !== false),
      `Build naprawdę działa (${fS(STEP7_EFFECT)} ms), ale ma go tylko ${fmtPct(ADOPTION)} sesji w oknie po.`,
    ),
    fix: { lessonId: '7.12', text: 'Brak różnicy a dowód braku efektu' },
  },
];

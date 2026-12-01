/** Zadania 12.2: napraw mapę zdominowaną przez jedną sesję, tempo komórki, mapa do pytania, najwyższa komórka tempa, znajdź błąd. */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, Env, FindErrorTask, ManipulationTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  AFK_HOURS,
  AFK_TARGET,
  CAPS,
  INTERVAL_S,
  MODES,
  N_SESSIONS,
  SAMPLES,
  THRESHOLD_MIN,
  afkSamples,
  argMaxAll,
  combinedMap,
  eventMaps,
  expectedTaras,
  hoursOf,
  planGrid,
  rateMap,
  type Mode,
} from './model';
import { MODE_LABEL, ZONE_LOC, capLabel, flatScene, interakcji, pct, perHour, timeView } from './scene';

// ───────────────────────────── 1. manipulacja ─────────────────────────────

interface FixState {
  mode: Mode;
  cap: number;
}

const readFix = (env: Env): FixState => {
  const cap = Number(env.params.limit);
  return { mode: MODES.includes(env.params.laczenie as Mode) ? (env.params.laczenie as Mode) : 'suma', cap: Number.isFinite(cap) ? cap : 0 };
};

const fixDemo: Demo<FixState> = {
  params: [
    { id: 'laczenie', label: 'Sposób łączenia map sesji', kind: 'choice', default: 'suma', options: MODES.map((m) => ({ value: m, label: MODE_LABEL[m] })) },
    { id: 'limit', label: 'Limit na sesję', kind: 'choice', default: '0', options: CAPS.map((c) => ({ value: String(c), label: c > 0 ? `${fmtInt(c)} próbek` : 'bez limitu' })) },
  ],
  init: readFix,
  view: (d, env) => flatScene(timeView(combinedMap(env, d.mode, d.cap), d.mode), `Mapa z góry: ${MODE_LABEL[d.mode]}, ${capLabel(d.cap)}. Obwódka: jedna sesja ma ponad połowę wartości komórki.`),
  readouts: (d, env) => {
    const m = combinedMap(env, d.mode, d.cap);
    return [{ label: 'wkład sesji AFK w mapę', text: pct(m.afkShare), value: m.afkShare, tag: 'afk', strong: true }];
  },
};

const A_AFK = afkSamples(AFK_HOURS);
const N_ALL = N_SESSIONS * SAMPLES;
export const capShare = (L: number): number => (L > 0 ? Math.min(L, A_AFK) / (N_SESSIONS * Math.min(L, SAMPLES) + Math.min(L, A_AFK)) : A_AFK / (N_ALL + A_AFK));
export const equalShare = 1 / (N_SESSIONS + 1);

const z1: ManipulationTask = {
  kind: 'manipulacja',
  id: '12.2-z1',
  title: 'Napraw mapę zdominowaną przez jedną sesję',
  prompt: `Mapa ciepła świeci przez jednego gracza AFK. **Ustaw mapę tak, żeby sesja AFK ważyła na niej najwyżej ${fmtPct(AFK_TARGET)}** — tyle, ile może ważyć jedna sesja z ${fmtInt(N_SESSIONS + 1)}. Masz sposób łączenia map sesji i limit na sesję.`,
  demo: fixDemo,
  check: (state, env) => {
    const d = state as FixState;
    const afk = combinedMap(env, d.mode, d.cap).afkShare;
    const ok = afk <= AFK_TARGET;
    return { ok, status: `sesja AFK: ${pct(afk)} mapy (cel ≤ ${fmtPct(AFK_TARGET)})${ok ? ' — gotowe' : ''}` };
  },
  hints: [
    'Co robi z wkładem jednej sesji dzielenie wszystkich komórek przez tę samą liczbę?',
    `Zwykła sesja ma ${fmtInt(SAMPLES)} próbek, sesja AFK ${fmtInt(A_AFK)}. Limit wyrównuje sesje dopiero wtedy, gdy nie przekracza długości zwykłej sesji.`,
    `Wkład AFK: suma i „na sesję” ${pct(capShare(0))}; limit ${fmtInt(1200)} → ${pct(capShare(1200))}; limit ${fmtInt(600)} → ${pct(capShare(600))}; limit ${fmtInt(300)} → ${pct(capShare(300))}; każda sesja tyle samo → 1 / ${fmtInt(N_SESSIONS + 1)} = ${pct(equalShare)}; odsetek sesji → ułamek procenta.`,
  ],
  explanation: `Działają trzy ustawienia: limit ${fmtInt(SAMPLES)} próbek, „każda sesja tyle samo” i „odsetek sesji”. Każde odpowiada na inne pytanie: limit i równe wagi — gdzie typowa sesja spędza czas; obecność — dokąd gracze w ogóle docierają. Dzielenie przez liczbę sesji nie pomaga, bo nie zmienia kształtu mapy.`,
  samples: { correct: { laczenie: 'rowno', limit: '0' }, wrong: { laczenie: 'sesja', limit: '0' } },
};

// ───────────────────────────── 2. liczbowe ─────────────────────────────

export const Z2 = { events: 18, samples: 270 };
const z2Hours = (Z2.samples * INTERVAL_S) / 3600;
const z2Answer = Z2.events / z2Hours;

const z2: NumericTask = {
  kind: 'liczbowe',
  id: '12.2-z2',
  title: 'Tempo przy konsoli',
  prompt: `Komórka przy konsoli w Galerii: ${interakcji(Z2.events)} i ${fmtInt(Z2.samples)} próbek obecności zapisywanych co ${fmtInt(INTERVAL_S)} s. **Ile interakcji wypada na godzinę obecności?**`,
  unit: 'na godz.',
  answer: z2Answer,
  tolerance: 1,
  answerText: perHour(z2Answer),
  mistakes: [
    { value: Z2.events / Z2.samples, tolerance: 0.01, message: 'To interakcje na jedną próbkę. Najpierw zamień próbki na czas obecności w godzinach.' },
    { value: Z2.events / ((Z2.samples * INTERVAL_S) / 60), tolerance: 0.05, message: 'To tempo na minutę obecności, a pytanie dotyczy godziny.' },
    { value: Z2.events / (Z2.samples / 3600), tolerance: 1, message: `Tak by było, gdyby próbki zapisywano co sekundę. Tu jedna próbka to ${fmtInt(INTERVAL_S)} s obecności.` },
  ],
  hints: [
    'Najpierw policz czas obecności w godzinach.',
    `czas obecności = ${fmtInt(Z2.samples)} × ${fmtInt(INTERVAL_S)} s = ${fmtInt(Z2.samples * INTERVAL_S)} s, a godzina ma ${fmtInt(3600)} s.`,
    `czas = ${fmtInt(Z2.samples * INTERVAL_S)} / ${fmtInt(3600)} = ${fmtNum(z2Hours, 2)} h; tempo = ${fmtInt(Z2.events)} / ${fmtNum(z2Hours, 2)} = ${fmtNum(z2Answer)} na godz.`,
  ],
  solution: [
    `czas obecności = liczba próbek × odstęp zapisu = ${fmtInt(Z2.samples)} × ${fmtInt(INTERVAL_S)} = ${fmtInt(Z2.samples * INTERVAL_S)} s`,
    `${fmtInt(Z2.samples * INTERVAL_S)} s / ${fmtInt(3600)} s = ${fmtNum(z2Hours, 2)} h`,
    `tempo = interakcje / czas obecności = ${fmtInt(Z2.events)} / ${fmtNum(z2Hours, 2)} = ${fmtNum(z2Answer)} na godz.`,
  ],
  explanation: `Wysoka liczba z krótkiej obecności: ${fmtNum(z2Hours * 60)} min to mało, więc przy progu ${fmtInt(THRESHOLD_MIN)} min ta komórka dopiero się mieści. Tempo z kilku minut ma szeroki przedział.`,
  samples: { correct: fmtNum(z2Answer), wrong: fmtNum(Z2.events / (Z2.samples / 3600)) },
};

// ───────────────────────────── 3. wybór ─────────────────────────────

const z3: ChoiceTask = {
  kind: 'wybor',
  id: '12.2-z3',
  title: 'Mapa dla działu serwerów',
  prompt: 'Dział serwerów pyta, której strefie dać mocniejszy serwer. Liczy się łączny czas graczy w strefie. **Którą mapę pokazać?**',
  options: [
    { id: 'suma', text: 'suma próbek, bez normalizacji', correct: true, why: 'Obciążenie serwera to suma godzin obecności, także gracza AFK — nieaktywny awatar też trzeba synchronizować.' },
    { id: 'rowno', text: 'każda sesja tyle samo', correct: false, why: 'Kusi, bo wygląda „uczciwie”. Ale odpowiada na pytanie o typową sesję, a serwer obciąża każda godzina, także ta z długiej sesji.' },
    { id: 'obecnosc', text: 'odsetek sesji, które zajrzały', correct: false, why: 'Kusi, bo nie ma w niej AFK. Ale mówi, ilu graczy dociera do strefy, a nie ile czasu tam spędzają.' },
    { id: 'tempo', text: 'mapa tempa interakcji', correct: false, why: 'Kusi, bo jest „znormalizowana czasem”. Ale to zdarzenia na godzinę, a nie godziny obecności.' },
  ],
  hints: [
    'Zastanów się, co obciąża serwer: gracz, sesja czy godzina obecności?',
    'Gracz AFK nic nie robi, ale jego awatar dalej jest na serwerze.',
    'Łączny czas = suma próbek × odstęp zapisu, bez ważenia sesji. To surowa mapa.',
  ],
  explanation: 'Normalizację wybieramy pod pytanie. Tu pytanie brzmi „ile godzin graczy”, więc właściwa jest surowa suma — ta sama, która myliła projektanta eksponatów.',
  samples: { correct: ['suma'], wrong: ['rowno'] },
};

// ───────────────────────────── 4. predykcja na scenie ─────────────────────────────

const timeDemo: Demo<{ kind: 'czas' }> = {
  params: [],
  init: () => ({ kind: 'czas' }),
  view: (_d, env) => flatScene(timeView(combinedMap(env, 'suma', 0), 'suma'), 'Mapa czasu z góry (suma próbek). Im pełniejszy kolor, tym więcej czasu.'),
};

/** Najwyższa komórka tempa przy progu 0 i jej klasa odpowiedzi. */
export function topRateCell(env: Env): { cells: number[]; kinds: string[] } {
  const ev = eventMaps(env);
  const rm = rateMap(ev, 0);
  const cells = argMaxAll(rm.rate);
  const { zone } = planGrid();
  const kinds = cells.map((c) => (hoursOf(ev.samples[c]) * 60 < THRESHOLD_MIN ? 'krotko' : zone[c] === 2 ? 'warsztat' : zone[c] === 5 ? 'arena' : 'inna'));
  return { cells, kinds };
}

const z4: PredictTask = {
  kind: 'predykcja',
  id: '12.2-z4',
  title: 'Najwyższa komórka mapy tempa',
  // scena jest ukryta do odpowiedzi — treść nie może się na nią powoływać
  prompt: 'Z mapy czasu (krok 1) i z mapy interakcji liczymy mapę tempa przy progu obecności 0 min. Część komórek ma łącznie kilkadziesiąt minut obecności, część — po kilka minut albo mniej. **Która komórka będzie na mapie tempa najwyższa?**',
  input: {
    type: 'choice',
    options: [
      { id: 'warsztat', text: 'komórka Warsztatu przy stołach z zadaniami' },
      { id: 'krotko', text: `komórka, w której gracze spędzili łącznie mniej niż ${fmtInt(THRESHOLD_MIN)} min` },
      { id: 'arena', text: 'komórka Areny, w której gracze spędzają dużo czasu' },
    ],
  },
  demo: timeDemo,
  hints: [
    'Tempo to iloraz. Co się dzieje z ilorazem, gdy mianownik jest bardzo mały?',
    'Jedna interakcja w minucie obecności to już 60 na godzinę.',
    'Najczęściej najwyższa wychodzi komórka z bardzo krótką obecnością i choć jedną interakcją — tempo z niej to głównie szum.',
  ],
  explanation: 'Krótki czas obecności daje skrajne tempo z jednej, dwóch interakcji. Dlatego mapa tempa potrzebuje progu obecności.',
  reveal: (answer, _state, env) => {
    const { cells, kinds } = topRateCell(env);
    const ev = eventMaps(env);
    const { zone } = planGrid();
    const c = cells[0];
    const r = ev.events[c] / hoursOf(ev.samples[c]);
    const hit = kinds.includes(String(answer));
    return {
      truthText: `${ZONE_LOC[zone[c]]}: ${interakcji(ev.events[c])} w ${fmtInt(ev.samples[c] * INTERVAL_S)} s obecności, czyli ${perHour(r)}`,
      verdict: hit ? 'trafione' : 'daleko',
      comment: kinds[0] === 'krotko'
        ? 'Krótka obecność = szum: kilka interakcji w kilka minut daje tempo wyższe niż w każdej „prawdziwej” strefie. Dlatego próg obecności.'
        : 'W tym losowaniu wygrała komórka z dłuższą obecnością. Często wygrywa komórka z bardzo krótką obecnością — dlatego próg.',
    };
  },
  samples: { correct: 'krotko', wrong: 'arena' },
};

// ───────────────────────────── 5. znajdź błąd ─────────────────────────────

const z5: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '12.2-z5',
  title: 'Notatka po mapie z tygodnia',
  context: `Notatka analityka po tygodniowej mapie ciepła Stacji (${fmtInt(N_SESSIONS + 1)} sesji, w tym jedna sesja AFK na Tarasie).`,
  prompt: 'Które zdania notatki zawierają błąd w rozumowaniu?',
  segments: [
    { id: 's1', text: `Najgorętsza komórka to róg Tarasu — ok. ${fmtPct(expectedTaras().afkRaw)} wszystkich próbek.`, isError: false, why: 'To poprawny opis surowej mapy: suma próbek tak właśnie wygląda.' },
    { id: 's2', text: 'Podzieliliśmy mapę przez liczbę sesji, więc to już mapa typowej sesji.', isError: true, why: 'Stały dzielnik zmienia skalę, nie kształt. Mapę typowej sesji daje ważenie każdej sesji tyle samo albo limit.' },
    { id: 's3', text: 'Interakcji najwięcej w Arenie, więc tam gracze są najbardziej zaangażowani.', isError: true, why: 'Liczba zdarzeń rośnie z czasem obecności. Zaangażowanie to tempo — interakcje na godzinę obecności.' },
    { id: 's4', text: `Komórki z mniej niż ${fmtInt(THRESHOLD_MIN)} min obecności pomijamy na mapie tempa.`, isError: false, why: 'To próg obecności: tempo z kilku minut to szum.' },
  ],
  correctReasoning: 'Surowa mapa świeci przez jedną długą sesję. Mapę typowej sesji daje „każda sesja tyle samo” albo limit na sesję, nie dzielenie przez liczbę sesji. Zaangażowanie mierzymy tempem (interakcje / czas obecności) z progiem obecności, a nie liczbą interakcji.',
  hints: ['Co zmienia kształt mapy, a co tylko liczby na osi?', 'Czego jest dużo w Arenie oprócz interakcji?', 'Błędne są zdania o dzieleniu przez liczbę sesji i o zaangażowaniu w Arenie.'],
  explanation: 'Dwa błędy: stały dzielnik nie zmienia kształtu mapy, a liczba zdarzeń to nie tempo.',
  samples: { correct: ['s2', 's3'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];


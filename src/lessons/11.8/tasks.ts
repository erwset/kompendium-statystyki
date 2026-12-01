import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtNum, fmtSigned } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { BASE, CAMPAIGN, DAYS_AFTER, DEFAULT_SEED_X, HOLIDAY, STREAM_DATA, analyze, drawWorld, rnd, shownOf, type World } from './model';
import { F_TASK, twoZones } from './scene';

const n1 = (x: number): string => fmtNum(x, 1), n2 = (x: number): string => fmtNum(x, 2);

// ── 1. efekt z czterech liczb ──
export const Z1 = { tb: 18.6, ta: 17.4, cb: 14.2, ca: 13.6 } as const;
const Z1_T = rnd(Z1.ta - Z1.tb, 2), Z1_C = rnd(Z1.ca - Z1.cb, 2), Z1_DID = rnd(Z1_T - Z1_C, 2);
const z1: NumericTask = {
  kind: 'liczbowe', id: '11.8-z1', title: 'Efekt z czterech liczb', unit: 'ms',
  prompt: `Nowe oświetlenie włączono tylko w Galerii. Galeria: przed ${n1(Z1.tb)} ms, po ${n1(Z1.ta)} ms. Taras (bez zmiany): przed ${n1(Z1.cb)} ms, po ${n1(Z1.ca)} ms. Ile wynosi efekt oświetlenia policzony różnicą w różnicach (ms)?`,
  answer: Z1_DID, tolerance: 0.05, answerText: `${n2(Z1_DID)} ms`,
  mistakes: [
    { value: Z1_T, message: 'To naiwne przed/po w Galerii. Brakuje odjęcia zmiany Tarasu.' },
    { value: rnd(Z1_T + Z1_C, 2), message: 'Zmiana Tarasu została dodana zamiast odjęta.' },
    { value: -Z1_DID, message: 'Odwrócona kolejność: odjęto Galerię od Tarasu. Efekt liczymy dla strefy ze zmianą.' },
    { value: rnd(Z1.tb - Z1.cb, 2), message: 'To luka między strefami przed wdrożeniem, a nie jej zmiana.' },
    { value: rnd(Z1.ta - Z1.ca, 2), message: 'To luka między strefami po wdrożeniu, a nie jej zmiana.' },
  ],
  hints: ['Policz zmianę w każdej strefie osobno: po − przed.', `Zmiana Galerii: ${n2(Z1_T)} ms, zmiana Tarasu: ${n2(Z1_C)} ms.`, `efekt = ${n2(Z1_T)} − (${n2(Z1_C)}) = ${n2(Z1_DID)} ms`],
  solution: [
    `zmiana Galerii = ${n1(Z1.ta)} − ${n1(Z1.tb)} = ${n2(Z1_T)} ms`,
    `zmiana Tarasu = ${n1(Z1.ca)} − ${n1(Z1.cb)} = ${n2(Z1_C)} ms`,
    `efekt = zmiana Galerii − zmiana Tarasu = ${n2(Z1_T)} − (${n2(Z1_C)}) = ${n2(Z1_DID)} ms`,
  ],
  explanation: `Taras pokazuje, że w tych tygodniach wszystko przyspieszyło o ${n2(-Z1_C)} ms „i tak”. Oświetleniu zostaje tylko reszta spadku Galerii. To samo wychodzi z luk: ${n2(rnd(Z1.ta - Z1.ca, 2))} − ${n2(rnd(Z1.tb - Z1.cb, 2))} = ${n2(Z1_DID)} ms.`,
  samples: { correct: fmtNum(Z1_DID, 2), wrong: fmtNum(Z1_T, 2) },
};

// ── 2. studium: oceń równoległość ──
const HOL = [7.48, 7.52, 7.47, 7.53], WAR = [6.1, 6.4, 6.8, 7.1];
const WAR_RATE = rnd((WAR[3] - WAR[0]) / 3, 2), WEEKS = 4, Z2_USED = -0.5;
const DRIFT = rnd(WAR_RATE * WEEKS, 2), Z2_ANS = rnd(Z2_USED - DRIFT, 2);
const list = (xs: number[], f: (x: number) => string): string => xs.map(f).join(' / ');
const e1: ChoiceTask = {
  kind: 'wybor', id: '11.8-z2-e1', title: 'Którą strefę wziąć',
  prompt: `Hol: ${list(HOL, n2)}; Warsztat: ${list(WAR, n1)}. Którą strefę wziąć jako grupę porównawczą?`,
  options: [
    { id: 'hol', text: 'Hol', correct: true, why: 'Luka z Holem stoi w miejscu: waha się o kilka setnych bez kierunku. Tego wymaga założenie równoległych trendów.' },
    { id: 'warsztat', text: 'Warsztat, bo ma bliższy poziom', correct: false, why: `Kusi, bo bliższy poziom wygląda na większe podobieństwo. Ale poziom nie jest założeniem; liczy się stałość luki, a ta rośnie o ok. (${n1(WAR[3])} − ${n1(WAR[0])}) / 3 = ${n2(WAR_RATE)} ms na tydzień.` },
    { id: 'obie', text: 'Obie, uśrednione', correct: false, why: 'Kusi, bo uśrednianie brzmi jak ostrożność. Ale średnia z Holem i Warsztatem dokłada do wyniku połowę rozjazdu Warsztatu.' },
  ],
  hints: ['Założenie mówi o luce, nie o poziomie.', 'Sprawdź, czy luka z każdą strefą ma kierunek.', `Luka z Holem: od ${n2(Math.min(...HOL))} do ${n2(Math.max(...HOL))} bez kierunku; z Warsztatem rośnie co tydzień, łącznie o ${n1(rnd(WAR[3] - WAR[0], 1))} ms.`],
  explanation: 'Grupa porównawcza ma mieć stałą lukę w okresie przed, a nie podobny poziom.',
  samples: { correct: ['hol'], wrong: ['warsztat'] },
};
const e2: NumericTask = {
  kind: 'liczbowe', id: '11.8-z2-e2', title: 'Poprawka na rozjazd', unit: 'ms',
  prompt: `Ktoś mimo to użył Warsztatu i dostał ${n2(Z2_USED)} ms. Luka rośnie o ${n2(WAR_RATE)} ms na tydzień, a środki okresów (${WEEKS} tygodnie przed, ${WEEKS} po) dzieli ${WEEKS} tygodnie. Ile wyniósłby efekt, gdyby rozjazd trwał dalej w tym samym tempie?`,
  answer: Z2_ANS, tolerance: 0.02, answerText: `${n2(Z2_ANS)} ms`,
  mistakes: [
    { value: rnd(Z2_USED + DRIFT, 2), message: 'Rozjazd poszedł w złą stronę. Luka i tak by rosła, więc ten wzrost trzeba odjąć od wyniku.' },
    { value: Z2_USED, message: 'To wynik bez poprawki na rozjazd.' },
  ],
  hints: ['Policz, o ile luka urosłaby sama między środkami okresów.', `Rozjazd między środkami: ${n2(WAR_RATE)} × ${WEEKS} = ${n2(DRIFT)} ms.`, `efekt = ${n2(Z2_USED)} − ${n2(DRIFT)} = ${n2(Z2_ANS)} ms`],
  solution: [`rozjazd w czasie między środkami = ${n2(WAR_RATE)} × ${WEEKS} = ${n2(DRIFT)} ms`, `luka i tak wzrosłaby o ${n2(DRIFT)}, więc efekt = ${n2(Z2_USED)} − ${n2(DRIFT)} = ${n2(Z2_ANS)} ms`],
  explanation: 'To już nie jest czysta różnica w różnicach, tylko założenie „rozjazd trwałby dalej w tym samym tempie” — równie mocne jak przedłużona linia w przerwanym szeregu czasowym (lekcja 11.7).',
  samples: { correct: fmtNum(Z2_ANS, 2), wrong: fmtNum(Z2_USED, 2) },
};
const e3: ChoiceTask = {
  kind: 'wybor', id: '11.8-z2-e3', title: 'Co mówi przedział nachylenia',
  prompt: 'Hol: luka stała, przedział nachylenia luki od −0,03 do +0,03 ms na dzień przy 28 dniach przed. Co z tego wynika?',
  options: [
    { id: 'nieprzeczy', text: 'Okres przed nie przeczy równoległości, ale rozjazd rzędu 0,02 ms na dzień (0,56 ms w 4 tygodnie) mógłby się w tym przedziale schować.', correct: true, why: `Przedział obejmuje zero, więc nie ma dowodu rozjazdu. Obejmuje też 0,02, a taki rozjazd przez 28 dni to 0,02 × 28 = ${n2(rnd(0.02 * 28, 2))} ms, więcej niż połowa efektu.` },
    { id: 'udowodniona', text: 'Równoległość udowodniona.', correct: false, why: 'Kusi, bo przedział obejmuje zero. Ale brak dowodu rozjazdu to nie dowód jego braku (lekcja 7.12): przedział mieści też całkiem spore rozjazdy.' },
    { id: 'odrzucic', text: 'Trzeba odrzucić Hol.', correct: false, why: 'Kusi, bo przedział jest szeroki. Ale nic w danych nie wskazuje na rozjazd; szeroki przedział to powód do ostrożnego zdania, nie do zmiany grupy.' },
  ],
  hints: ['Co znaczy, że przedział obejmuje zero?', 'Przedział obejmuje zero, ale obejmuje też inne wartości. Jakie?', 'Rozjazd 0,02 ms na dzień mieści się w przedziale; przez 28 dni daje 0,56 ms.'],
  explanation: 'Sprawdzian okresu przed może założeniu tylko nie przeczyć. Szeroki przedział nachylenia mówi, jak duży rozjazd mógłby się w nim schować.',
  samples: { correct: ['nieprzeczy'], wrong: ['udowodniona'] },
};
const z2: Task = {
  kind: 'studium', id: '11.8-z2', title: 'Oceń równoległość',
  intro: 'W Tunelu wdrożono nowe cienie. Masz tygodniowe luki „Tunel − kandydat” z czterech tygodni przed wdrożeniem dla dwóch kandydatów na grupę porównawczą.',
  prompt: 'Przejdź trzy etapy: wybór grupy, skutek złego wyboru, odczyt sprawdzianu.',
  hints: ['Patrz na lukę, nie na poziom.', 'Rozjazd luki przechodzi do wyniku.', 'Sprawdzian okresu przed może tylko nie przeczyć założeniu.'],
  explanation: 'Grupę porównawczą ocenia się po stałości luki w okresie przed, a sam sprawdzian traktuje się jako słaby dowód.',
  stages: [e1, e2, e3],
};

// ── 3. predykcja: kampania tylko w Arenie ──
const campCfg = { ...BASE, effect: 0, events: [HOLIDAY, CAMPAIGN] };
const campDemo: Demo<{ w: World; did: number }> = {
  params: [],
  init: (env) => { const w = drawWorld(env.rng(STREAM_DATA), campCfg); return { w, did: shownOf(analyze(w)).did }; },
  view: (s) => twoZones(F_TASK, s.w, 'Cieni nie ma (efekt 0). Pomarańczowy pas: kampania tylko w Arenie.', { from: s.w.t0 + CAMPAIGN.fromDay, to: s.w.t0 + CAMPAIGN.toDay, color: 'orange' }),
};
const CAMP_EXP = rnd((CAMPAIGN.size * (CAMPAIGN.toDay - CAMPAIGN.fromDay + 1)) / DAYS_AFTER, 2);
const CAMP_SAMPLE = campDemo.init(makeEnv(DEFAULT_SEED_X, {})).did;
/** Trafione: blisko wyniku z danych albo rachunku z treści; „0” (grupa porównawcza usuwa zdarzenia) zawsze daleko. */
export function campVerdict(g: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.min(Math.abs(g - truth), Math.abs(g - CAMP_EXP));
  if (Math.abs(g) < d) return 'daleko';
  if (d <= 0.15) return 'trafione';
  return d <= 0.35 ? 'blisko' : 'daleko';
}
const z3: PredictTask = {
  kind: 'predykcja', id: '11.8-z3', title: 'Kampania tylko w Arenie',
  prompt: `Cieni nie ma: prawdziwy efekt wynosi 0. Za to przez ${CAMPAIGN.toDay - CAMPAIGN.fromDay + 1} dni od wdrożenia w Arenie trwa kampania (+${n1(CAMPAIGN.size)} ms), Holu nie dotyczy. Okna: ${DAYS_AFTER} dni przed i ${DAYS_AFTER} po. **Co pokaże różnica w różnicach?**`,
  input: { type: 'slider', min: -1, max: 1.5, step: 0.05, unit: 'ms', format: (v) => `${fmtSigned(v, 2)} ms` },
  hints: ['Czy kampania dotknęła obie strefy tak samo?', 'Zdarzenie tylko w Arenie nie ma czego odjąć w Holu; liczy się jego średnia w okresie po.', `Kampania podnosi średnią Areny po o ${n1(CAMPAIGN.size)} × ${CAMPAIGN.toDay - CAMPAIGN.fromDay + 1} / ${DAYS_AFTER} = ${n2(CAMP_EXP)} ms; do tego szum.`],
  explanation: `Zdarzenie tylko w grupie ze zmianą wygląda dla tej metody dokładnie jak efekt: oczekiwany wynik to ${n2(CAMP_EXP)} ms przy zerowym efekcie.`,
  demo: campDemo,
  reveal: (answer, state) => {
    const t = (state as { did: number }).did, g = Number(answer), v = campVerdict(g, t);
    return {
      truthText: `${fmtSigned(t, 2)} ms (oczekiwane ${fmtSigned(CAMP_EXP, 2)} ms)`, verdict: v,
      comment: v === 'trafione' ? 'Tak: kampania przechodzi do wyniku w całości, rozłożona na dni po wdrożeniu.'
        : Math.abs(g) < Math.min(Math.abs(g - t), Math.abs(g - CAMP_EXP)) ? 'Grupa porównawcza usuwa tylko to, co dotknęło obie strefy. Kampania była tylko w Arenie, więc wygląda jak efekt.'
          : 'Kierunek dobry, ale policz średni wpływ kampanii na cały okres po.',
    };
  },
  samples: { correct: Math.round(CAMP_SAMPLE * 20) / 20, wrong: 0 },
};

// ── 4. dobierz: dobra czy zła grupa porównawcza ──
const z4: MethodTask = {
  kind: 'dobierz-metode', id: '11.8-z4', title: 'Dobra czy zła grupa porównawcza',
  prompt: 'Przypisz każdemu porównaniu ocenę grupy porównawczej.',
  options: [{ id: 'dobra', label: 'dobra grupa porównawcza' }, { id: 'dotyka', label: 'zła — dotyka jej zmiana' }, { id: 'przyczyny', label: 'zła — inne przyczyny zmian' }],
  scenarios: [
    { id: 'a', text: 'Zmiana renderera tylko na mocnym sprzęcie; porównanie ze słabym sprzętem w tych samych strefach. W tym czasie wyszła aktualizacja sterowników tylko dla starszych kart.', correct: 'przyczyny', why: 'Sterowniki zmieniły tylko słaby sprzęt, więc jego zmiana nie pokazuje, co działo się „i tak” z mocnym. Ich wpływ wejdzie do wyniku z odwrotnym znakiem.' },
    { id: 'b', text: 'Nowy samouczek w Holu; porównanie z Tarasem, do którego gracze trafiają po Holu.', correct: 'dotyka', why: 'Gracze po samouczku inaczej grają w Tarasie, więc zmiana przecieka do grupy porównawczej i zmniejsza różnicę.' },
    { id: 'c', text: 'Nowe cienie w Arenie; porównanie z Tunelem o tym samym sprzęcie i ruchu, luka stała od 8 tygodni.', correct: 'dobra', why: 'Te same przyczyny zmian i stała luka w długim okresie przed: założenie równoległych trendów jest wiarygodne.' },
    { id: 'd', text: 'Nowy serwer dla Europy; porównanie z Ameryką, gdzie w tym miesiącu był szczyt wakacji.', correct: 'przyczyny', why: 'Szczyt wakacji to zdarzenie tylko w grupie porównawczej; jego wpływ wejdzie do wyniku z odwrotnym znakiem.' },
  ],
  hints: ['Zapytaj o każdą parę: czy zmiana mogła dotknąć grupę porównawczą?', 'Potem: czy w tym czasie coś działało tylko na jedną z grup?', 'Renderer i serwer — zdarzenie tylko w jednej grupie; samouczek — przeciek do Tarasu; Tunel — dobra.'],
  explanation: 'Dobra grupa porównawcza nie dostaje zmiany ani jej skutków i podlega tym samym przyczynom zmian co grupa ze zmianą.',
  samples: { correct: { a: 'przyczyny', b: 'dotyka', c: 'dobra', d: 'przyczyny' }, wrong: { a: 'dobra', b: 'dobra', c: 'dobra', d: 'dobra' } },
};

// ── 5. znajdź błąd ──
const PC = [9.1, 7.9], KON = [12.0, 11.6], Z5 = rnd((PC[1] - PC[0]) - (KON[1] - KON[0]), 2);
const s1 = (x: number): string => fmtFixed(x, 1);
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '11.8-z5', title: 'Build tylko na PC',
  prompt: 'Zaznacz zdania z błędem w rozumowaniu.',
  context: `Build 1.7 tylko na PC; konsole zostały na 1.6. Czas ładowania: PC ${s1(PC[0])} → ${s1(PC[1])} s, konsole ${s1(KON[0])} → ${s1(KON[1])} s.`,
  segments: [
    { id: 's1', text: `Efekt = (${s1(PC[1])} − ${s1(PC[0])}) − (${s1(KON[1])} − ${s1(KON[0])}) = ${s1(Z5)} s.`, isError: false, why: `Rachunek poprawny: ${s1(rnd(PC[1] - PC[0], 1))} − (${s1(rnd(KON[1] - KON[0], 1))}) = ${s1(Z5)} s.` },
    { id: 's2', text: 'Konsole ładują wolniej, więc nie nadają się do porównania.', isError: true, why: 'Założenie dotyczy stałości luki, nie poziomu. Różne poziomy nie przeszkadzają.' },
    { id: 's3', text: 'Przez 6 tygodni przed wdrożeniem luka wahała się między 2,8 a 3,0 s bez kierunku.', isError: false, why: 'To właściwy sprawdzian: luka bez kierunku w okresie przed nie przeczy założeniu.' },
    { id: 's4', text: 'W tym samym tygodniu konsole dostały nową wersję systemu, ale grupa porównawcza to wyrówna.', isError: true, why: 'Zdarzenie tylko w grupie porównawczej wchodzi do wyniku z odwrotnym znakiem; nic go nie wyrówna.' },
  ],
  correctReasoning: `Efekt ${s1(Z5)} s jest wiarygodny o tyle, o ile luka bez buildu stałaby w miejscu. Okres przed temu nie przeczy, ale aktualizacja systemu na konsolach psuje porównanie: jej wpływ trzeba oszacować osobno albo wybrać inną grupę.`,
  hints: ['Co założenie równoległych trendów mówi o poziomach?', 'Kogo dotyczy aktualizacja systemu i co to robi z wynikiem?', 'Błędne są zdania o poziomie konsol i o aktualizacji systemu.'],
  explanation: 'Różny poziom nie szkodzi; szkodzi zdarzenie, które dotknęło tylko jedną grupę.',
  samples: { correct: ['s2', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];

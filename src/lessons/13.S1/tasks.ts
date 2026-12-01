/** Lekcja 13.S1 — zadania: studium w nowym przebraniu (Tunel), liczbowe, predykcja na scenie, znajdź błąd, kolejność. */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtNum, fmtPct } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, FindErrorTask, NumericTask, OrderTask, PredictTask, Task } from '../../engine/types';
import { BASE_CONFIG, DEFAULT_SEED_S1, SHARES_BEFORE, analyze, r2, drawWorld, sharesAfter, truthOf, type Triple, type World } from './model';
import { arenaScene } from './scene';

const f2 = (x: number): string => fmtFixed(x, 2);
const n2 = (x: number): string => fmtNum(x, 2);
const dot = (w: readonly number[], v: readonly number[]): number => w[0] * v[0] + w[1] * v[1] + w[2] * v[2];
const shares = (s: readonly number[]): string => s.map((v) => fmtNum(v * 100, 0)).join('/');

// ───────────── zadanie 1: studium — build 1.9 w Tunelu, Galeria bez zmiany ─────────────
export const TUNNEL = { before: 17.05, after: 15.55, ms: [22, 17, 13] as Triple };
export const GALLERY = { before: 14.1, after: 13.4, ms: [18, 14, 11] as Triple };
export const CS_AFTER: Triple = [0.2, 0.45, 0.35];
const compT = r2(dot(CS_AFTER, TUNNEL.ms) - dot(SHARES_BEFORE, TUNNEL.ms));
const compG = r2(dot(CS_AFTER, GALLERY.ms) - dot(SHARES_BEFORE, GALLERY.ms));
const rawT = r2(TUNNEL.after - TUNNEL.before), rawG = r2(GALLERY.after - GALLERY.before);
const adjT = r2(rawT - compT), adjG = r2(rawG - compG);
export const CS_COMP = compT, CS_DID = r2(adjT - adjG), CS_DID_RAW = r2(rawT - rawG);

const csThreats: ChoiceTask = {
  kind: 'wybor', id: '13.S1-z1-e1', title: 'które zagrożenia', multiple: true,
  prompt: '**Które zagrożenia trzeba usunąć, zanim przypiszemy spadek buildowi?** Zaznacz wszystkie.',
  options: [
    { id: 'sklad', text: 'zmiana składu sprzętu', correct: true, why: `Udział mocnego sprzętu wzrósł z ${fmtPct(SHARES_BEFORE[2])} do ${fmtPct(CS_AFTER[2])}, więc średnia spadłaby nawet bez buildu.` },
    { id: 'trend', text: 'trend wspólny dla stref', correct: true, why: 'Galeria, której build nie objął, też przyspieszyła. Coś działało na całą Stację.' },
    { id: 'regresja', text: 'regresja do średniej', correct: false, why: 'Kusi, bo to klasyczne zagrożenie przed/po. Ale Tunelu nie wybrano do zmiany dlatego, że miał wyjątkowo zły okres.' },
    { id: 'tydzien', text: 'niepełny tydzień w oknie', correct: false, why: 'Kusi, bo rytm tygodnia potrafi udawać efekt. Ale okna to cztery pełne tygodnie, więc każdy dzień tygodnia wchodzi tyle samo razy.' },
  ],
  hints: ['Szukaj zmian, które zaszły w tym samym czasie co build.', 'Jedno zagrożenie widać w danych o sprzęcie, drugie w strefie bez zmiany.', 'Skład: 25/45/30 → 20/45/35. Trend: Galeria spadła bez buildu. Regresji i niepełnych tygodni tu nie ma.'],
  explanation: 'Zmiana składu i wspólny trend działały w tym samym czasie co build. Regresja do średniej wymaga wyboru po złym wyniku, a okna są pełnymi tygodniami.',
  samples: { correct: ['sklad', 'trend'], wrong: ['sklad', 'regresja'] },
};
const csComp: NumericTask = {
  kind: 'liczbowe', id: '13.S1-z1-e2', title: 'skutek składu w Tunelu', unit: 'ms',
  prompt: `**O ile ms zmiana składu przesunęła średnią Tunelu?** Policz średnią Tunelu przy czasach klas sprzed (${TUNNEL.ms.join(' / ')} ms) i składzie po, a potem odejmij średnią przed (${n2(TUNNEL.before)} ms).`,
  answer: compT, tolerance: 0.01, answerText: `${f2(compT)} ms`,
  mistakes: [
    { value: compG, message: 'To skutek składu w Galerii. Tunel ma inne czasy klatki klas.' },
    { value: -compT, message: 'Znak odwrotny: więcej szybkiego sprzętu skraca czas klatki.' },
    { value: r2(dot(CS_AFTER, TUNNEL.ms)), message: 'To sama średnia przy składzie po. Brakuje odjęcia średniej przed.' },
  ],
  hints: ['Skład po ma więcej mocnego sprzętu. Czy to wydłuża, czy skraca średnią?', `Średnia przy składzie po: ${CS_AFTER.map((w, k) => `${n2(w)} × ${TUNNEL.ms[k]}`).join(' + ')}.`,
    `${CS_AFTER.map((w, k) => `${n2(w)} × ${TUNNEL.ms[k]}`).join(' + ')} = ${f2(dot(CS_AFTER, TUNNEL.ms))}; ${f2(dot(CS_AFTER, TUNNEL.ms))} − ${f2(TUNNEL.before)} = ${f2(compT)} ms`],
  solution: [`średnia przy składzie po = ${CS_AFTER.map((w, k) => `${n2(w)} × ${TUNNEL.ms[k]}`).join(' + ')} = ${f2(dot(CS_AFTER, TUNNEL.ms))} ms`, `skutek składu = ${f2(dot(CS_AFTER, TUNNEL.ms))} − ${f2(TUNNEL.before)} = ${f2(compT)} ms`],
  explanation: 'Sam skład skróciłby czas klatki w Tunelu, nawet gdyby build nic nie zrobił.',
  samples: { correct: n2(compT), wrong: n2(compG) },
};
const csDid: NumericTask = {
  kind: 'liczbowe', id: '13.S1-z1-e3', title: 'różnica w różnicach', unit: 'ms',
  prompt: `Skład przesunął Galerię o ${n2(compG)} ms. **Ile wynosi efekt buildu z różnicy w różnicach na wyrównanym składzie?**`,
  answer: CS_DID, tolerance: 0.01, answerText: `${f2(CS_DID)} ms`,
  mistakes: [
    { value: CS_DID_RAW, message: 'To różnica w różnicach na surowych średnich. Skutek składu jest w strefach różny, więc najpierw go odejmij.' },
    { value: adjT, message: 'To sama zmiana Tunelu po wyrównaniu składu. Brakuje odjęcia zmiany Galerii (trendu).' },
  ],
  hints: ['Najpierw usuń skutek składu z każdej strefy osobno, potem odejmij strefy.', `Tunel wyrównany: ${n2(rawT)} − (${n2(compT)}) = ${n2(adjT)} ms.`,
    `Tunel: ${f2(rawT)} − (${f2(compT)}) = ${f2(adjT)}; Galeria: ${f2(rawG)} − (${f2(compG)}) = ${f2(adjG)}; różnica w różnicach: ${f2(adjT)} − (${f2(adjG)}) = ${f2(CS_DID)} ms`],
  solution: [`Tunel wyrównany = ${f2(rawT)} − (${f2(compT)}) = ${f2(adjT)} ms`, `Galeria wyrównana = ${f2(rawG)} − (${f2(compG)}) = ${f2(adjG)} ms`, `efekt = ${f2(adjT)} − (${f2(adjG)}) = ${f2(CS_DID)} ms`],
  explanation: 'Wyrównanie składu w każdej strefie, potem odjęcie strefy bez zmiany: zostaje sam build.',
  samples: { correct: n2(CS_DID), wrong: n2(CS_DID_RAW) },
};
const csConclusion: ChoiceTask = {
  kind: 'wybor', id: '13.S1-z1-e4', title: 'jak napisać wniosek',
  prompt: '**Jak napisać wniosek?**',
  options: [
    { id: 'sugeruje', text: `„Różnica w różnicach z Galerią sugeruje, że build 1.9 skrócił czas klatki w Tunelu o ok. ${fmtNum(-CS_DID, 1)} ms (przy założeniu równoległych trendów).”`, correct: true, why: 'Efekt, metoda, założenie i szczebel „sugeruje”: porównanie z grupą bez zmiany, ale bez losowego przydziału.' },
    { id: 'naiwnie', text: `„Build 1.9 skrócił czas klatki o ${fmtNum(-rawT, 1)} ms.”`, correct: false, why: 'Kusi, bo to zmierzona różnica. Ale to porównanie naiwne: siedzą w nim skład i trend.' },
    { id: 'wykazano', text: `„Wykazano efekt ${fmtNum(CS_DID, 1)} ms.”`, correct: false, why: 'Kusi, bo liczba jest dobra. Ale „wykazano” wymaga losowego przydziału, a tu go nie było.' },
    { id: 'nie-dziala', text: '„Build 1.9 nie działa, bo Galeria też spadła.”', correct: false, why: 'Kusi, bo spadek w Galerii wygląda jak dowód, że to tylko trend. Ale Galeria spadła mniej niż Tunel, nawet po wyrównaniu składu.' },
  ],
  hints: ['Wniosek ma efekt, metodę i założenie.', 'Jaki szczebel pewności daje metoda bez losowego przydziału?', `Poprawny: ok. ${fmtNum(-CS_DID, 1)} ms, różnica w różnicach, założenie równoległych trendów, „sugeruje”.`],
  explanation: 'Dobra liczba to za mało: wniosek mówi też, jaką metodą ją uzyskano, co trzeba założyć i jak bardzo można jej ufać.',
  samples: { correct: ['sugeruje'], wrong: ['wykazano'] },
};
const z1: CaseStudyTask = {
  kind: 'studium', id: '13.S1-z1', title: 'Build 1.9 w Tunelu',
  prompt: 'Przeprowadź tę samą analizę na nowych danych. Etapy odblokowują się po kolei.',
  intro: `Build 1.9 zmienił strumieniowanie zasobów tylko w Tunelu. Cztery pełne tygodnie przed i po: Tunel ${n2(TUNNEL.before)} → ${n2(TUNNEL.after)} ms (${f2(rawT)}), Galeria (bez zmiany) ${f2(GALLERY.before)} → ${f2(GALLERY.after)} ms (${f2(rawG)}). W tym czasie skład sprzętu zmienił się z ${shares(SHARES_BEFORE)} na ${shares(CS_AFTER)}% (słaby/średni/mocny). Czasy klatki klas przed: Tunel ${TUNNEL.ms.join(' / ')} ms, Galeria ${GALLERY.ms.join(' / ')} ms.`,
  stages: [csThreats, csComp, csDid, csConclusion],
  hints: ['Idź tą samą drogą co w krokach: zagrożenia, skład, strefa porównawcza, wniosek.', 'Skład wyrównuj w każdej strefie osobno, bo klasy mają tam inne czasy.', `Wynik: skład Tunelu ${n2(compT)} ms, efekt ${n2(CS_DID)} ms, szczebel „sugeruje”.`],
  explanation: `Ta sama kolejność co w Arenie: zagrożenia, wyrównanie składu, strefa porównawcza, wniosek ze szczeblem. Z ${n2(rawT)} ms naiwnie build to ${n2(CS_DID)} ms.`,
};

// ───────────── zadanie 2: liczbowe ─────────────
export const Z2_MEANS: Triple = [23.6, 18.6, 14.6];
const z2Prod = SHARES_BEFORE.map((w, k) => r2(w * Z2_MEANS[k]));
export const Z2_ANSWER = r2(z2Prod[0] + z2Prod[1] + z2Prod[2]);
const z2AfterMix = r2(dot(sharesAfter(BASE_CONFIG.strongAfter), Z2_MEANS)), z2Plain = r2((Z2_MEANS[0] + Z2_MEANS[1] + Z2_MEANS[2]) / 3);
const z2: NumericTask = {
  kind: 'liczbowe', id: '13.S1-z2', title: 'średnia „po” w składzie sprzed', unit: 'ms',
  prompt: `Arena po wdrożeniu: średnie klas ${Z2_MEANS.map((v) => fmtNum(v, 1)).join(' / ')} ms (słaby / średni / mocny). Skład przed: ${shares(SHARES_BEFORE)}%. **Ile wynosi średnia „po” w składzie sprzed?**`,
  answer: Z2_ANSWER, tolerance: 0.01, answerText: `${f2(Z2_ANSWER)} ms`,
  mistakes: [
    { value: z2AfterMix, message: `To średnia przy składzie po (${shares(sharesAfter(BASE_CONFIG.strongAfter))}%), czyli surowa średnia „po”. Wagi mają pochodzić z okresu przed.` },
    { value: z2Plain, message: 'To średnia z trzech średnich klas bez wag. Klasy mają różne udziały.' },
  ],
  hints: ['Wagi bierzemy z okresu przed, średnie klas z okresu po.', `Iloczyny: ${z2Prod.map(f2).join('; ')}.`, `${SHARES_BEFORE.map((w, k) => `${f2(w)} × ${fmtNum(Z2_MEANS[k], 1)} = ${f2(z2Prod[k])}`).join('; ')}; ${z2Prod.map(f2).join(' + ')} = ${f2(Z2_ANSWER)} ms`],
  solution: [`średnia po w składzie sprzed = suma (udział klasy przed × średnia klasy po)`, `= ${z2Prod.map(f2).join(' + ')} = ${f2(Z2_ANSWER)} ms`],
  explanation: 'Przeliczenie na wspólny skład pyta: jaka byłaby średnia „po”, gdyby grali ci sami gracze co przed.',
  samples: { correct: n2(Z2_ANSWER), wrong: n2(z2AfterMix) },
};

// ───────────── zadanie 3: predykcja na scenie (efekt buildu 0) ─────────────
const ZERO = { ...BASE_CONFIG, build: 0 };
const T0 = truthOf(ZERO);
const zeroDemo = { params: [], init: (env: Parameters<typeof drawWorld>[0]) => ({ world: drawWorld(env, ZERO) }), view: (s: { world: World }) => arenaScene(s.world, 'Arena przy efekcie buildu 0: kropka = średnia jednego dnia.') };
export function zeroVerdict(g: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - truth);
  if (Math.abs(g) < d) return 'daleko';
  if (d <= 0.2) return 'trafione';
  return d <= 0.5 ? 'blisko' : 'daleko';
}
const ZERO_DEFAULT = analyze(drawWorld(makeEnv(DEFAULT_SEED_S1, {}), ZERO)).naive;
const z3: PredictTask = {
  kind: 'predykcja', id: '13.S1-z3', title: 'build bez efektu',
  prompt: 'Scena to Arena z piaskownicy przy efekcie buildu 0; trend i promocja kart jak w krokach. **Co pokaże naiwne porównanie: średnia po minus średnia przed?** Wpisz zmianę w ms (od −3 do 0,5).',
  input: { type: 'number', min: -3, max: 0.5, step: 0.05, unit: 'ms', format: (v) => `${fmtNum(v, 2)} ms` },
  hints: ['Build nic nie robi. Co jeszcze zmieniło się między oknami?', `Skład bez szumu przesuwa średnią o ${f2(T0.compA)} ms.`, `Skład ${f2(T0.compA)} ms plus trend ${f2(T0.trendA)} ms: razem ${f2(T0.naiveA)} ms, a scena dokłada szum.`],
  explanation: `Bez buildu naiwna różnica to skład i trend: bez szumu ${f2(T0.naiveA)} ms. Test naiwny dalej dałby p praktycznie 0.`,
  reveal: (answer, state) => {
    const t = analyze((state as { world: World }).world).naive, g = Number(answer), v = zeroVerdict(g, t);
    return {
      truthText: `${f2(t)} ms (w tym losowaniu; bez szumu ${f2(T0.naiveA)} ms)`, verdict: v,
      comment: Math.abs(g) < Math.abs(g - t) ? 'Build nic nie robi, ale skład i trend dalej przesuwają średnią. Test naiwny i tak dałby p praktycznie 0.'
        : 'Spadek bez żadnego efektu buildu, a test naiwny dałby p praktycznie 0. Cała ta różnica jest pozorna.',
    };
  },
  demo: zeroDemo,
  samples: { correct: Math.round(ZERO_DEFAULT * 20) / 20, wrong: 0 },
};

// ───────────── zadanie 4: znajdź błąd ─────────────
const T = truthOf(BASE_CONFIG);
const DID_HALF = 0.2;   // typowa połowa przedziału różnicy w różnicach (300 symulowanych światów)
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '13.S1-z4', title: 'raport kwartalny',
  prompt: 'Wskaż zdania z błędem.',
  context: 'Raport kwartalny: build 1.5 w Arenie.',
  segments: [
    { id: 's1', text: `Naiwna różnica ${f2(T.naiveA)} ms, p < 0,000001, więc efekt jest pewny.`, isError: true, why: 'Wartość p mówi o przypadku, nie o obciążeniu. Skład i trend dają równie małe p.' },
    { id: 's2', text: `Po przeliczeniu na skład sprzed: ${f2(T.adjA)} ms — to efekt buildu.`, isError: true, why: 'Po wyrównaniu składu zostaje jeszcze trend.' },
    { id: 's3', text: `Hol, którego zmiana nie objęła, w składzie sprzed spadł o ${f2(Math.abs(T.adjH))} ms.`, isError: false, why: 'Dobrze: to trend widoczny w strefie bez zmiany.' },
    { id: 's4', text: 'W okresie przed różnica Arena − Hol była stała.', isError: false, why: 'Dobrze: to sprawdzenie założenia równoległych trendów.' },
    { id: 's5', text: `Efekt buildu: ${fmtNum(T.build, 1)} ms (95%: ${fmtFixed(T.build - DID_HALF, 1)} … ${fmtFixed(T.build + DID_HALF, 1)}); wykazano.`, isError: true, why: 'Bez losowego przydziału najwyższy szczebel to „sugeruje”.' },
  ],
  correctReasoning: `Wielka próba wyklucza przypadek, nie obciążenie. Po wyrównaniu składu (${f2(T.adjA)} ms) trzeba jeszcze usunąć trend, np. różnicą w różnicach z Holem (${f2(T.adjH)} ms). Zostaje ${f2(T.didAdj)} ms, a wniosek brzmi „sugeruje”, nie „wykazano”.`,
  hints: ['Przy każdym zdaniu zapytaj: co usuwa ta metoda, a co zostawia?', 'Który szczebel skali pewności pasuje do porównania bez losowego przydziału?', 'Błędne: s1 (p a obciążenie), s2 (trend zostaje), s5 („wykazano”).'],
  explanation: 'Trzy zdania przeskakują ogniwa: p a obciążenie, skład bez trendu i za mocny szczebel pewności.',
  samples: { correct: ['s1', 's2', 's5'], wrong: ['s1', 's3'] },
};

// ───────────── zadanie 5: kolejność ─────────────
const z5: OrderTask = {
  kind: 'kolejnosc', id: '13.S1-z5', title: 'kolejność studium',
  prompt: 'Ułóż etapy analizy przed/po w kolejności.',
  items: [
    { id: 'naiwnie', text: 'naiwna różnica i test', why: 'Punkt wyjścia: ile zmieniła się średnia i czy to nie przypadek.' },
    { id: 'zagrozenia', text: 'lista zagrożeń', why: 'Metodę dobiera się do zagrożeń, więc najpierw trzeba wiedzieć, co jeszcze się zmieniło.' },
    { id: 'sklad', text: 'wyrównanie składu', why: 'Porównujemy tych samych „typowych graczy”; dopiero na wyrównanych średnich ma sens dalszy rachunek.' },
    { id: 'swiat', text: 'świat bez zmiany: przerwany szereg albo grupa porównawcza', why: 'Usuwa trend i inne zmiany wspólne dla całej Stacji.' },
    { id: 'zalozenie', text: 'sprawdzenie założenia (równoległość w okresie przed)', why: 'Metoda działa tylko przy swoim założeniu; okres przed pozwala je sprawdzić.' },
    { id: 'sprawdziany', text: 'sprawdziany: fałszywa data, metryka placebo', why: 'Próba obalenia wyniku, zanim zrobi to ktoś inny.' },
    { id: 'wniosek', text: 'wniosek z przedziałem i szczeblem pewności', why: 'Na końcu, bo szczebel zależy od tego, które sprawdziany przeszły.' },
  ],
  hints: ['Zacznij od tego, co widać od razu, a skończ na tym, co mówi się czytelnikowi.', 'Zagrożenia przed metodami; założenia i sprawdziany po metodzie.', 'naiwnie → zagrożenia → skład → świat bez zmiany → założenie → sprawdziany → wniosek'],
  explanation: 'Każdy etap korzysta z wyniku poprzedniego: zagrożenia wybierają metody, metody dają liczbę, sprawdziany decydują o szczeblu wniosku.',
  samples: { correct: ['naiwnie', 'zagrozenia', 'sklad', 'swiat', 'zalozenie', 'sprawdziany', 'wniosek'], wrong: ['naiwnie', 'sklad', 'zagrozenia', 'swiat', 'zalozenie', 'sprawdziany', 'wniosek'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];

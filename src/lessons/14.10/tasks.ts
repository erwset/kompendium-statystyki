/**
 * Zadania 14.10: dobór jednostki losowania w czterech planach, rachunek wyniku drużyny bez zmiany (przelew), predykcja różnicy
 * przy losowaniu drużyn, znajdź błąd w raporcie.
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { DEFAULT_SEED_X, DIRECT, MATCHES, SPILL, TEAM, playerScore, summarize, totalEffect, worldOf } from './model';
import { barChartScene, interval, pts, tr } from './scene';

const TOTAL = totalEffect(DIRECT, SPILL);

// ───────────── z1: dobierz jednostkę losowania ─────────────
const z1: MethodTask = {
  kind: 'dobierz-metode', id: '14.10-z1', title: 'Jednostka losowania w czterech planach',
  prompt: 'Dla każdego z czterech planów testu wskaż jednostkę losowania: taką, w której mieści się cała interakcja.',
  options: [{ id: 'gracz', label: 'gracz' }, { id: 'druzyna', label: 'drużyna' }, { id: 'mecz', label: 'mecz' }, { id: 'serwer', label: 'serwer' }],
  scenarios: [
    { id: 'a', text: 'Nowy kolor interfejsu w lobby. Niczego nie zmienia w rozgrywce.', correct: 'gracz',
      why: 'Zmiana u jednego gracza nie rusza wyniku nikogo innego, więc nie ma interferencji. Gracz daje najwięcej jednostek i najwęższy przedział; większa jednostka tylko by go poszerzyła.' },
    { id: 'b', text: 'Czat głosowy w drużynie. Zmienia współpracę w drużynie, rywali nie dotyczy.', correct: 'druzyna',
      why: 'Dotknięci są wszyscy z drużyny, rywale nie. Najmniejsza jednostka zawierająca wszystkich dotkniętych to drużyna; losowanie graczy rozdzielałoby współpracujących.' },
    { id: 'c', text: 'Nowa broń, która zmienia wyniki także rywali.', correct: 'mecz',
      why: 'Rywale siedzą w drugiej drużynie tego samego meczu, więc drużyna nie zawiera wszystkich dotkniętych. Najmniejszą taką jednostką jest mecz; serwer też by zadziałał, ale ma za mało jednostek.' },
    { id: 'd', text: 'Nowe ceny na wspólnym rynku serwera albo zmiana dobierania przeciwników w kolejce serwera.', correct: 'serwer',
      why: 'Rynek i kolejka są wspólne dla całego serwera, więc dotknięci są gracze z wielu meczów naraz. Najmniejsza jednostka, która ich wszystkich zawiera, to serwer.' },
  ],
  hints: [
    'Zadaj pytanie: czy zmiana u jednego gracza może zmienić wynik kogoś innego?',
    'Jeśli tak, ustal kogo: współgracza z drużyny, rywala z meczu czy kogoś z całego serwera. Jednostka ma zawierać wszystkich dotkniętych, ale nie więcej.',
    'Lobby: nikogo, więc gracz. Czat: współgracze, więc drużyna. Broń: rywale w meczu, więc mecz. Rynek i kolejka: cały serwer, więc serwer.',
  ],
  explanation: 'Ścieżka: czy zmiana u jednego może zmienić wynik innego? Kogo? Najmniejsza jednostka, która zawiera wszystkich dotkniętych. Pomyłka „zawsze gracz” psuje test, gdy jest interferencja. Pomyłka „zawsze serwer, na wszelki wypadek” daje kilka jednostek, ogromny przedział i test bez mocy.',
  samples: { correct: { a: 'gracz', b: 'druzyna', c: 'mecz', d: 'serwer' }, wrong: { a: 'serwer', b: 'gracz', c: 'gracz', d: 'mecz' } },
};

// ───────────── z2: wynik drużyny bez tarczy ─────────────
const Z2 = { size: 3, shielded: 2, direct: 3, spill: -1.2, base: 30 } as const;
const z2share = Z2.shielded / Z2.size;
const z2score = (share: number): number => playerScore(Z2.base, Z2.direct, 0, Z2.spill, share);
const z2: NumericTask = {
  kind: 'liczbowe', id: '14.10-z2', title: 'Wynik drużyny bez tarczy', unit: 'pkt',
  prompt: `Mecz ${Z2.size} na ${Z2.size}: ${Z2.shielded} z ${Z2.size} osób drużyny 1 ma nową tarczę (efekt bezpośredni ${tr(Z2.direct)}), drużyna 2 jest bez tarczy. Efekt przelewający się wynosi ${fmtNum(Z2.spill)} pkt, gdy wszyscy rywale mają tarczę, a przy części rywali jest proporcjonalnie mniejszy. Poza efektami wszyscy mają po ${Z2.base} pkt. Ile wynosi średni wynik drużyny 2?`,
  answer: z2score(z2share), tolerance: 0.05, answerText: `${fmtNum(z2score(z2share))} pkt`,
  mistakes: [
    { value: z2score(1), message: 'Udział rywali z tarczą to ułamek drużyny rywali, a nie cała drużyna.' },
    { value: z2score(0), message: 'Drużyna 2 nie ma tarczy, ale jej wynik i tak się zmienia: rywale mają tarcze.' },
    { value: z2score(1 - z2share), message: 'To udział rywali bez tarczy. Do wzoru wchodzi udział rywali z tarczą.' },
  ],
  hints: [
    'Drużyna 2 nie ma tarczy, więc dostaje tylko przelew.',
    `Udział rywali z tarczą to liczba osób z tarczą w drużynie 1 podzielona przez wielkość drużyny.`,
    `wynik = ${Z2.base} + ${Z2.direct} × 0 + (${fmtNum(Z2.spill)}) × ${Z2.shielded} / ${Z2.size} = ${Z2.base} − ${fmtFixed(-Z2.spill * z2share, 1)} = ${fmtNum(z2score(z2share))}`,
  ],
  solution: [
    `udział rywali z tarczą = ${Z2.shielded} / ${Z2.size} = ${fmtFixed(z2share, 3)}`,
    `wynik drużyny 2 = poziom + efekt bezpośredni × 0 + efekt przelewający się × udział = ${Z2.base} + 0 + (${fmtNum(Z2.spill)}) × ${fmtFixed(z2share, 3)} = ${Z2.base} − ${fmtFixed(-Z2.spill * z2share, 1)} = ${fmtNum(z2score(z2share))} pkt`,
  ],
  explanation: 'Drużyna bez tarczy traci przez tarcze rywali. Dlatego grupa „bez zmiany” nie jest światem bez zmiany.',
  samples: { correct: fmtNum(z2score(z2share)), wrong: fmtNum(Z2.base) },
};

// ───────────── z3: predykcja przy losowaniu drużyn ─────────────
const teamDiff = (env = makeEnv(DEFAULT_SEED_X, {})): number => summarize(worldOf(env, { unit: 'team' })).shown.diff;
const demo3: Demo<Record<string, never>> = {
  params: [], init: () => ({}),
  view: (_s, env) => {
    const sh = summarize(worldOf(env, { unit: 'team' })).shown;
    return barChartScene([{ key: 'test', label: 'test po drużynach', value: sh.diff, color: 'blue', text: pts(sh.diff), lo: sh.clustered[0], hi: sh.clustered[1] }],
      [{ key: 'bezp', label: `prawda bezpośrednia ${tr(DIRECT)}`, value: DIRECT }, { key: 'calk', label: `prawda całkowita ${tr(TOTAL)}`, value: TOTAL }], [-2, 4],
      `Różnica z testu z losowaniem drużyn (wąsy: przedział grupowy ${interval(sh.clustered)}).`);
  },
};
const z3: PredictTask = {
  kind: 'predykcja', id: '14.10-z3', title: 'Różnica przy losowaniu drużyn', demo: demo3,
  prompt: `Test losuje całe drużyny: karabin dostaje cała drużyna, a drużyna rywali dostaje go albo nie, niezależnie od niej. Efekt bezpośredni to ${tr(DIRECT)}, przelew ${tr(SPILL)}. **Jaka wyjdzie różnica „z karabinem − bez”?** Ustaw suwak.`,
  input: { type: 'slider', min: -1, max: 4, step: 0.5, format: (v) => `${tr(v)} pkt` },
  hints: [
    'Zastanów się, ilu rywali z karabinem ma średnio drużyna z karabinem, a ilu drużyna bez karabinu.',
    'Przydział drużyny rywali jest niezależny od przydziału twojej drużyny.',
    `różnica ≈ efekt bezpośredni + przelew × (udział rywali z karabinem w grupie z karabinem − udział w grupie bez) = ${fmtFixed(DIRECT, 1)} + (${fmtFixed(SPILL, 1)}) × (0,5 − 0,5) = ${fmtFixed(DIRECT, 1)}`,
  ],
  explanation: 'Rywale siedzą w drugiej drużynie, a jej przydział jest niezależny. Udział rywali z karabinem jest więc średnio taki sam w obu grupach i test mierzy tylko efekt bezpośredni.',
  reveal: (answer, _state, env) => {
    const g = Number(answer), d = teamDiff(env);
    const verdict = Math.abs(g - TOTAL) < Math.abs(g - d) ? 'daleko' : Math.abs(g - d) <= 0.5 ? 'trafione' : Math.abs(g - d) <= 1 ? 'blisko' : 'daleko';
    return { truthText: `${pts(d)} pkt (w tym losowaniu)`, verdict, comment: Math.abs(g - TOTAL) <= 0.25
      ? 'Drużyna to jeszcze nie cały mecz: rywale siedzą w drugiej drużynie, a jej przydział jest niezależny od przydziału twojej. Test mierzy więc tylko efekt bezpośredni, a nie efekt wdrożenia wszystkim.'
      : 'Rywale siedzą w drugiej drużynie, a jej przydział jest niezależny, więc udział rywali z karabinem jest średnio taki sam w obu grupach. Test mierzy tylko efekt bezpośredni; wynik losowania odchyla się od niego o szum.' };
  },
  samples: { correct: Math.round(teamDiff() * 2) / 2, wrong: TOTAL },
};

// ───────────── z4: znajdź błąd w raporcie ─────────────
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.10-z4', title: 'Raport z testu karabinu',
  prompt: 'Wskaż zdania raportu, które zawierają błąd rozumowania.',
  context: `Analityk opisuje test nowego karabinu w ${fmtInt(MATCHES)} meczach ${TEAM} na ${TEAM}.`,
  segments: [
    { id: 's1', text: 'Losowaliśmy mecze (skrót numeru meczu z solą).', isError: false,
      why: 'Dobrze: mecz zawiera obie drużyny, więc interakcja mieści się w jednostce losowania, a przydział przez skrót z solą jest powtarzalny.' },
    { id: 's2', text: `Przedział policzyliśmy testem t na wynikach ${fmtInt(MATCHES * 2 * TEAM)} graczy.`, isError: true,
      why: `Gracze z jednego meczu dzielą poziom meczu i los, więc to nie ${fmtInt(MATCHES * 2 * TEAM)} niezależnych obserwacji. Informacja jest na poziomie ${fmtInt(MATCHES)} meczów i błąd trzeba liczyć po meczach.` },
    { id: 's3', text: `Różnica ${tr(TOTAL)} pkt to efekt, którego spodziewamy się po wdrożeniu karabinu wszystkim.`, isError: false,
      why: 'Gracz z karabinem grał tylko przeciw graczom z karabinem, a gracz bez niego tylko przeciw graczom bez niego, więc różnica to efekt całkowity. Zakładamy, że przelew nie wychodzi poza mecz.' },
    { id: 's4', text: `Gracze z karabinem w teście po graczach mieli ${tr(DIRECT)} pkt więcej, więc w meczu, w którym wszyscy mają karabin, każdy zyska ${tr(DIRECT)} pkt.`, isError: true,
      why: 'To efekt bezpośredni przy mniej więcej połowie rywali z karabinem. Gdy mają go wszyscy, dochodzi przelew i zysk wynosi inną liczbę.' },
  ],
  correctReasoning: `Losowanie meczów jest dobre (s1). Przedział trzeba liczyć po meczach, nie po graczach (s2). Różnica z losowania meczów jest efektem całkowitym, czyli tym, czego oczekujemy po wdrożeniu wszystkim (s3). Wynik testu po graczach to sam efekt bezpośredni i nie wolno go przenosić na mecz, w którym wszyscy mają karabin (s4).`,
  hints: [
    'Sprawdź każde zdanie: czy mówi o właściwej jednostce i o właściwym pytaniu?',
    'Jeden z błędów dotyczy tego, ile naprawdę jest niezależnych obserwacji.',
    'Błędne są dwa zdania: o teście t na wynikach graczy i o przeniesieniu wyniku testu po graczach na mecz z karabinem u wszystkich.',
  ],
  explanation: 'Dwa błędy odpowiadają dwóm pułapkom lekcji: przedział po graczach przy losowaniu meczów i zrównanie efektu z testu po graczach z efektem wdrożenia.',
  samples: { correct: ['s2', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];

import { describe, expect, it } from 'vitest';
import { makeEnv } from '../../src/engine/env';
import {
  VERDICT_EMPTY,
  VERDICT_NOT_YET,
  VERDICT_OK,
  VERDICT_UNREADABLE,
  displayOrder,
  flattenTasks,
  gradeManipulation,
  gradePredict,
  gradeTask,
  isGradable,
  numericMistake,
  quote,
  quoteEnd,
} from '../../src/engine/tasks';
import type {
  CaseStudyTask,
  ChoiceTask,
  FindErrorTask,
  ManipulationTask,
  MethodTask,
  NumericTask,
  OrderTask,
  PredictTask,
  Task,
} from '../../src/engine/types';

const base = {
  title: 'Zadanie',
  prompt: 'Treść',
  hints: ['wskazówka', 'częściowe rozwiązanie', 'pełne rozwiązanie'] as [string, string, string],
  explanation: 'Wyjaśnienie',
};

const choice: ChoiceTask = {
  ...base,
  id: 'w1',
  kind: 'wybor',
  options: [
    { id: 'a', text: '6 na 10', correct: false, why: 'Mała próba skacze.' },
    { id: 'b', text: '600 na 1000', correct: true, why: 'Duża próba trzyma się szansy.' },
    { id: 'c', text: 'Oba tak samo', correct: false, why: 'Ten sam odsetek, inna liczebność.' },
  ],
  samples: { correct: ['b'], wrong: ['a'] },
};

const multi: ChoiceTask = {
  ...base,
  id: 'w2',
  kind: 'wybor',
  multiple: true,
  options: [
    { id: 'a', text: 'pierwsza', correct: true, why: 'Tak, bo A.' },
    { id: 'b', text: 'druga', correct: false, why: 'Nie, bo B.' },
    { id: 'c', text: 'trzecia', correct: true, why: 'Tak, bo C.' },
  ],
  samples: { correct: ['a', 'c'], wrong: ['a'] },
};

const numeric: NumericTask = {
  ...base,
  id: 'l1',
  kind: 'liczbowe',
  answer: 0.3,
  tolerance: 0.005,
  answerText: '0,30 (czyli 30%)',
  solution: ['`częstość = przycięcia / wszystkie`', '`18 / 60 = 0,30`'],
  samples: { correct: '18/60', wrong: '0,18' },
};

const pValue: NumericTask = {
  ...base,
  id: 'l2',
  kind: 'liczbowe',
  answer: 0.013,
  tolerance: 0.0005,
  answerText: '13 / 1000 = 0,013',
  solution: ['`wartość p = (12 + 1) / (999 + 1)`'],
  samples: { correct: '13/1000', wrong: '12/999' },
};

const order: OrderTask = {
  ...base,
  id: 'k1',
  kind: 'kolejnosc',
  items: [
    { id: 'miara', text: 'Policz różnicę średnich', why: 'To wynik, który oceniamy.' },
    { id: 'tasuj', text: 'Potasuj etykiety', why: 'Tak wygląda świat bez efektu.' },
    { id: 'powtorz', text: 'Powtórz tasowanie wiele razy', why: 'Żeby zobaczyć, co potrafi przypadek.' },
    { id: 'p', text: 'Policz wartość p', why: 'Jak często przypadek daje tyle co my.' },
  ],
  samples: { correct: ['miara', 'tasuj', 'powtorz', 'p'], wrong: ['tasuj', 'miara', 'powtorz', 'p'] },
};

const findError: FindErrorTask = {
  ...base,
  id: 'b1',
  kind: 'znajdz-blad',
  segments: [
    { id: 's1', text: 'Wczoraj 2 z 4 sesji miały przycięcie,', isError: false, why: 'To opis danych.' },
    { id: 's2', text: 'czyli częstość to 50%,', isError: false, why: 'Rachunek się zgadza.' },
    { id: 's3', text: 'więc szansa wzrosła do 50%.', isError: true, why: 'Cztery sesje to za mało.' },
  ],
  correctReasoning: 'Mała próba nie dowodzi zmiany szansy.',
  samples: { correct: ['s3'], wrong: ['s2'] },
};

const method: MethodTask = {
  ...base,
  id: 'm1',
  kind: 'dobierz-metode',
  options: [
    { id: 'probki', label: 'próbki' },
    { id: 'sesje', label: 'sesje' },
    { id: 'dni', label: 'dni' },
  ],
  scenarios: [
    { id: 'x', text: '400 próbek z 8 sesji', correct: 'sesje', why: 'Próbki z jednej sesji są do siebie podobne.' },
    { id: 'y', text: 'Efekt dnia tygodnia', correct: 'dni', why: 'Sesje z jednego dnia dzielą warunki.' },
  ],
  samples: { correct: { x: 'sesje', y: 'dni' }, wrong: { x: 'probki', y: 'dni' } },
};

describe('gradeTask — wybór', () => {
  it('zalicza dokładnie zbiór poprawnych opcji', () => {
    const grade = gradeTask(choice, ['b']);
    expect(grade.correct).toBe(true);
    expect(grade.verdict).toBe(VERDICT_OK);
    expect(grade.details).toHaveLength(1);
    expect(grade.details[0]).toContain('Duża próba trzyma się szansy.');
  });

  it('błędna opcja: jej wyjaśnienie, a poprawna odpowiedź dopiero w rozwiązaniu', () => {
    const grade = gradeTask(choice, ['a']);
    expect(grade.correct).toBe(false);
    expect(grade.verdict).toBe(VERDICT_NOT_YET);
    expect(grade.details).toHaveLength(2);
    expect(grade.details[0]).toContain('Mała próba skacze.');
    expect(grade.details[1]).toBe('Spróbuj jeszcze raz albo sięgnij po podpowiedź.');
    // informacja zwrotna nie zdradza poprawnej opcji…
    expect(grade.details.join(' ')).not.toContain('600 na 1000');
    expect(grade.details.join(' ')).not.toContain('Duża próba trzyma się szansy.');
    expect(grade.details.join(' ')).not.toContain('Ten sam odsetek'); // niezaznaczona błędna opcja milczy
    // …robi to rozwiązanie, pokazywane na życzenie
    expect(grade.solution).toEqual(['Poprawna odpowiedź: „600 na 1000”. Duża próba trzyma się szansy.']);
  });

  it('trafienie nie ma osobnego rozwiązania — wszystko jest w szczegółach', () => {
    expect(gradeTask(choice, ['b']).solution).toBeUndefined();
    expect(gradeTask(multi, ['a', 'c']).solution).toBeUndefined();
  });

  it('przyjmuje pojedyncze id zamiast listy', () => {
    expect(gradeTask(choice, 'b').correct).toBe(true);
    expect(gradeTask(choice, 'c').correct).toBe(false);
  });

  it('wielokrotny wybór wymaga wszystkich poprawnych i żadnej błędnej', () => {
    expect(gradeTask(multi, ['a', 'c']).correct).toBe(true);
    expect(gradeTask(multi, ['c', 'a']).correct).toBe(true);
    expect(gradeTask(multi, ['a']).correct).toBe(false);
    expect(gradeTask(multi, ['a', 'b', 'c']).correct).toBe(false);
    const partial = gradeTask(multi, ['a', 'b']);
    expect(partial.details).toHaveLength(4); // a (dobrze), b (źle), ile brakuje, zachęta
    expect(partial.details[0]).toContain('Tak, bo A.');
    expect(partial.details[1]).toContain('Nie, bo B.');
    expect(partial.details[2]).toBe('Brakuje jeszcze 1 poprawnej odpowiedzi.');
    expect(partial.details.join(' ')).not.toContain('Tak, bo C.'); // brakującej nie zdradzamy
    expect(partial.solution?.[0]).toBe('Poprawne odpowiedzi: „pierwsza”, „trzecia”.');
    expect(partial.solution?.join(' ')).toContain('Tak, bo C.');
  });

  it('wielokrotny wybór: odmiana liczby brakujących i nadmiarowa błędna opcja', () => {
    const many: ChoiceTask = {
      ...multi,
      options: [
        { id: 'a', text: 'a', correct: true, why: 'A.' },
        { id: 'b', text: 'b', correct: true, why: 'B.' },
        { id: 'c', text: 'c', correct: false, why: 'C.' },
      ],
    };
    expect(gradeTask(many, ['c']).details).toContain('Brakuje jeszcze 2 poprawnych odpowiedzi.');
    const extra = gradeTask(many, ['a', 'b', 'c']);
    expect(extra.correct).toBe(false);
    expect(extra.details.join(' ')).not.toMatch(/Brakuje/);
    expect(extra.solution?.[0]).toBe('Poprawne odpowiedzi: „a”, „b”.');
  });

  it('ignoruje powtórki i nieznane id', () => {
    expect(gradeTask(choice, ['b', 'b', 'zzz']).correct).toBe(true);
    expect(gradeTask(choice, ['zzz']).verdict).toBe(VERDICT_EMPTY);
  });

  it('pusta odpowiedź nie jest zaliczona i prosi o zaznaczenie', () => {
    for (const empty of [[], ''] as const) {
      const grade = gradeTask(choice, empty as string[] | string);
      expect(grade.correct).toBe(false);
      expect(grade.verdict).toBe(VERDICT_EMPTY);
      expect(grade.details[0]).toMatch(/Zaznacz/);
    }
  });
});

describe('gradeTask — liczbowe', () => {
  it('przyjmuje różne zapisy tej samej liczby', () => {
    for (const text of ['0,3', '0.3', '30%', '30 %', '18/60', ' 18 / 60 ', '0,30', '3/10']) {
      expect(gradeTask(numeric, text).correct, text).toBe(true);
    }
  });

  it('zalicza w granicach tolerancji, także dokładnie na jej brzegu', () => {
    expect(gradeTask(numeric, '0,304').correct).toBe(true);
    expect(gradeTask(numeric, '0,305').correct).toBe(true);
    expect(gradeTask(numeric, '0,295').correct).toBe(true);
    expect(gradeTask(numeric, '0,306').correct).toBe(false);
    expect(gradeTask(numeric, '0,29').correct).toBe(false);
  });

  it('lekcja 7.1: 13/1000 jest dobre, 12/999 nie', () => {
    expect(gradeTask(pValue, '13/1000').correct).toBe(true);
    expect(gradeTask(pValue, '0,013').correct).toBe(true);
    expect(gradeTask(pValue, '1,3%').correct).toBe(true);
    expect(gradeTask(pValue, '12/999').correct).toBe(false);
    expect(gradeTask(pValue, '0,012').correct).toBe(false);
  });

  it('trafienie: wynik i rozwiązanie krok po kroku; błąd: rozwiązanie tylko w `solution`', () => {
    const good = gradeTask(numeric, '0,3');
    expect(good.verdict).toBe(VERDICT_OK);
    expect(good.details[0]).toContain('0,30 (czyli 30%)');
    expect(good.details.slice(-2)).toEqual(numeric.solution);
    expect(good.solution).toBeUndefined();

    const bad = gradeTask(numeric, '0,18');
    expect(bad.correct).toBe(false);
    expect(bad.verdict).toBe(VERDICT_NOT_YET);
    expect(bad.details[0]).toBe('Wpisana wartość to 0,18.');
    expect(bad.details.join(' ')).not.toContain('0,30');
    for (const step of numeric.solution) expect(bad.details).not.toContain(step);
    expect(bad.solution).toEqual(['Poprawna odpowiedź: **0,30 (czyli 30%)**.', ...numeric.solution]);
  });

  it("jednostka '%': odpowiedź w punktach procentowych, „30%” i „30” dobrze, „0,3” z podpowiedzią", () => {
    const pct: NumericTask = { ...numeric, answer: 30, tolerance: 0.5, unit: '%', answerText: '30%' };
    for (const text of ['30%', '30 %', '30', '30,4', '29,5%']) expect(gradeTask(pct, text).correct, text).toBe(true);
    const small = gradeTask(pct, '0,3');
    expect(small.correct).toBe(false);
    expect(small.details[0]).toBe('Wpisana wartość to 0,3%.');
    expect(small.details.join(' ')).toMatch(/100 razy za mały/);
    expect(small.details.join(' ')).not.toMatch(/bez znaku %/);
    expect(gradeTask(pct, '3000').details.join(' ')).toMatch(/100 razy za duży/);
    expect(gradeTask(pct, '').details[0]).toMatch(/liczbę procentów/);
    // bez jednostki „30%” nadal znaczy 0,3
    expect(gradeTask(numeric, '30%').correct).toBe(true);
  });

  it('rozpoznaje procenty wpisane bez znaku %', () => {
    const grade = gradeTask(numeric, '30');
    expect(grade.correct).toBe(false);
    expect(grade.details.join(' ')).toMatch(/bez znaku %/);
    expect(gradeTask(numeric, '0,003').details.join(' ')).toMatch(/100 razy za mały/);
  });

  it('pomija jednostkę dopisaną do liczby', () => {
    const withUnit: NumericTask = { ...numeric, answer: 1.8, tolerance: 0.05, unit: 'ms', answerText: '1,8 ms' };
    expect(gradeTask(withUnit, '1,8 ms').correct).toBe(true);
    expect(gradeTask(withUnit, '1,8ms').correct).toBe(true);
    expect(gradeTask(withUnit, '1,8').correct).toBe(true);
    expect(gradeTask(withUnit, '1,8 s').verdict).toBe(VERDICT_UNREADABLE);
  });

  it('pusta odpowiedź', () => {
    for (const empty of ['', '   ']) {
      const grade = gradeTask(numeric, empty);
      expect(grade.correct).toBe(false);
      expect(grade.verdict).toBe(VERDICT_EMPTY);
      expect(grade.details).toHaveLength(1); // bez zdradzania rozwiązania
    }
    expect(gradeTask(numeric, [] as string[]).verdict).toBe(VERDICT_EMPTY);
  });

  it('znana pomyłka (mistakes): własny komunikat zamiast ogólnej diagnozy, bez wyniku', () => {
    const bayes: NumericTask = {
      ...numeric,
      answer: 16,
      tolerance: 0.5,
      unit: '%',
      answerText: '16%',
      mistakes: [
        { value: 95, message: 'To szansa alarmu pod warunkiem problemu. Pytanie jest odwrotne.' },
        { value: 19, tolerance: 0.01, message: 'To liczba prawdziwych alarmów, nie szansa.' },
        { value: 95.2, tolerance: 1, message: 'Ta druga nie powinna wygrać: pierwsza pasująca ma pierwszeństwo.' },
      ],
    };
    const bad = gradeTask(bayes, '95%');
    expect(bad.correct).toBe(false);
    expect(bad.details).toEqual([
      'Wpisana wartość to 95%.',
      'To szansa alarmu pod warunkiem problemu. Pytanie jest odwrotne.',
      'Spróbuj jeszcze raz albo sięgnij po podpowiedź.',
    ]);
    expect(bad.details.join(' ')).not.toContain('16');
    expect(bad.solution?.[0]).toContain('16%');
    // tolerancja pomyłki: domyślnie tolerancja zadania, albo własna
    expect(gradeTask(bayes, '95,5').details[1]).toMatch(/odwrotne/);
    expect(gradeTask(bayes, '96').details[1]).toMatch(/pierwszeństwo/);
    expect(gradeTask(bayes, '19').details[1]).toMatch(/prawdziwych alarmów/);
    expect(gradeTask(bayes, '19,2').details[1]).not.toMatch(/prawdziwych alarmów/);
    expect(numericMistake(bayes, 19.005)?.message).toMatch(/prawdziwych alarmów/);
    expect(numericMistake(bayes, 50)).toBeNull();
    // poprawna odpowiedź nadal zaliczona; inna błędna — dawna diagnoza „100 razy za mały"
    expect(gradeTask(bayes, '16').correct).toBe(true);
    expect(gradeTask(bayes, '0,16').details.join(' ')).toMatch(/100 razy za mały/);
    // bez mistakes — po staremu
    expect(gradeTask(numeric, '0,18').details).toEqual(['Wpisana wartość to 0,18.', 'Spróbuj jeszcze raz albo sięgnij po podpowiedź.']);
  });

  it('nieczytelny zapis nie zdradza rozwiązania', () => {
    const grade = gradeTask(numeric, 'około trzydziestu');
    expect(grade.correct).toBe(false);
    expect(grade.verdict).toBe(VERDICT_UNREADABLE);
    expect(grade.details).toHaveLength(1);
    expect(grade.details[0]).not.toContain('0,30');
    expect(gradeTask(numeric, '1/0').verdict).toBe(VERDICT_UNREADABLE);
  });
});

describe('gradeTask — kolejność', () => {
  it('zalicza kolejność wzorcową i tłumaczy każdy krok', () => {
    const grade = gradeTask(order, ['miara', 'tasuj', 'powtorz', 'p']);
    expect(grade.correct).toBe(true);
    expect(grade.verdict).toBe(VERDICT_OK);
    for (const item of order.items) expect(grade.details.join('\n')).toContain(item.why);
  });

  it('wskazuje pierwsze miejsce, w którym kolejność się rozjeżdża', () => {
    const first = gradeTask(order, ['tasuj', 'miara', 'powtorz', 'p']);
    expect(first.correct).toBe(false);
    expect(first.details[0]).toMatch(/na pierwszym miejscu/);
    // co tam stoi i że przychodzi później — ale nie, co powinno tam stać (to byłoby rozwiązanie)
    expect(first.details[1]).toBe('Na miejscu 1 stoi „Potasuj etykiety” — ten krok przychodzi później. Co trzeba zrobić wcześniej?');
    expect(first.details.join('\n')).not.toContain('Policz różnicę średnich');
    expect(first.details.join('\n')).not.toContain('To wynik, który oceniamy.');

    const third = gradeTask(order, ['miara', 'tasuj', 'p', 'powtorz']);
    expect(third.correct).toBe(false);
    expect(third.details[0]).toMatch(/Pierwsze 2 kroki są na miejscu/);
    expect(third.details[0]).toMatch(/na miejscu 3/);
    expect(third.details[1]).toContain('Policz wartość p');
    expect(third.details.join('\n')).not.toContain('Powtórz tasowanie wiele razy');
    // kroki ustawione dobrze dostają swoje „po co"; dalszych nie zdradzamy
    expect(third.details.join('\n')).toContain('Tak wygląda świat bez efektu.');
    expect(third.details.join('\n')).not.toContain('Jak często przypadek daje tyle co my.');
  });

  it('cała kolejność jest dopiero w rozwiązaniu (na życzenie)', () => {
    const third = gradeTask(order, ['miara', 'tasuj', 'p', 'powtorz']);
    expect(third.solution?.[0]).toBe('Cała kolejność:');
    expect(third.solution?.join('\n')).toContain('Jak często przypadek daje tyle co my.');
    expect(gradeTask(order, ['miara', 'tasuj', 'powtorz', 'p']).solution).toBeUndefined();
  });

  it('odmienia liczbę kroków po polsku', () => {
    expect(gradeTask(order, ['miara', 'powtorz', 'tasuj', 'p']).details[0]).toMatch(/Pierwszy krok jest na miejscu/);
  });

  it('niepełna lub pusta odpowiedź', () => {
    const partial = gradeTask(order, ['miara', 'tasuj']);
    expect(partial.correct).toBe(false);
    expect(partial.details[0]).toMatch(/wszystkie kroki/);
    const empty = gradeTask(order, []);
    expect(empty.correct).toBe(false);
    expect(empty.verdict).toBe(VERDICT_EMPTY);
  });
});

describe('gradeTask — znajdź błąd', () => {
  it('zalicza wskazanie dokładnie błędnych fragmentów', () => {
    const grade = gradeTask(findError, ['s3']);
    expect(grade.correct).toBe(true);
    expect(grade.details[0]).toContain('Cztery sesje to za mało.');
    expect(grade.details[0]).toMatch(/tu jest błąd/);
  });

  it('wskazanie poprawnego fragmentu: wyjaśnienie i informacja, że błąd został', () => {
    const grade = gradeTask(findError, ['s2']);
    expect(grade.correct).toBe(false);
    expect(grade.details[0]).toContain('Rachunek się zgadza.');
    expect(grade.details[0]).toMatch(/w porządku/);
    expect(grade.details[1]).toMatch(/Został jeszcze 1 błędny fragment/);
    expect(grade.details.join(' ')).not.toContain('Cztery sesje to za mało.'); // nie zdradzamy, który
    // fragment kończy się kropką — bez drugiej kropki po cudzysłowie (było „…50%.”.)
    expect(grade.solution).toEqual(['Błąd jest tu: „więc szansa wzrosła do 50%.” Cztery sesje to za mało.']);
  });

  it('cytat na końcu zdania: kropka po cudzysłowie tylko wtedy, gdy cytat sam nie kończy zdania', () => {
    expect(quoteEnd('600 na 1000')).toBe('„600 na 1000”.');
    expect(quoteEnd('ma problem.')).toBe('„ma problem.”');
    expect(quoteEnd('naprawdę?')).toBe('„naprawdę?”');
    expect(quoteEnd('x'.repeat(200)).endsWith('…”')).toBe(true);
  });

  it('tekst, który sam jest cytatem, nie dostaje drugiego cudzysłowu', () => {
    expect(quote('„Build jest szybszy”')).toBe('„Build jest szybszy”');
    expect(quoteEnd('„Build jest szybszy”')).toBe('„Build jest szybszy”.');
    expect(quoteEnd('„Spadł o 1,8 ms.”')).toBe('„Spadł o 1,8 ms.”');
    expect(quote(`„${'x'.repeat(200)}”`)).toMatch(/^„x+…”$/);
    // cudzysłów tylko w środku — zwykłe cytowanie
    expect(quote('Ktoś pisze „jest szybciej”, a co z p?')).toBe('„Ktoś pisze „jest szybciej”, a co z p?”');
    // opcja wyboru w szczegółach i w rozwiązaniu
    const quoted: ChoiceTask = {
      ...choice,
      options: [
        { id: 'a', text: '„Na pewno szybciej”', correct: false, why: 'Kusi, ale p mówi coś innego.' },
        { id: 'b', text: '„Nie wiadomo”', correct: true, why: 'Tak.' },
      ],
      samples: { correct: ['b'], wrong: ['a'] },
    };
    const g = gradeTask(quoted, ['a']);
    expect(g.details[0].startsWith('„Na pewno szybciej” — ')).toBe(true);
    expect(g.solution?.[0]).toBe('Poprawna odpowiedź: „Nie wiadomo”. Tak.');
    expect([...g.details, ...(g.solution ?? [])].join(' ')).not.toMatch(/„„|””/);
  });

  it('wskazanie błędnego i dodatkowo poprawnego fragmentu nie wystarcza', () => {
    const grade = gradeTask(findError, ['s3', 's1']);
    expect(grade.correct).toBe(false);
    expect(grade.details).toHaveLength(2);
  });

  it('pusta odpowiedź', () => {
    const grade = gradeTask(findError, []);
    expect(grade.correct).toBe(false);
    expect(grade.verdict).toBe(VERDICT_EMPTY);
  });
});

describe('gradeTask — dobierz metodę', () => {
  it('zalicza, gdy wszystkie scenariusze są trafione', () => {
    const grade = gradeTask(method, { x: 'sesje', y: 'dni' });
    expect(grade.correct).toBe(true);
    expect(grade.details).toHaveLength(2);
  });

  it('błąd: tylko które scenariusze są dobrane źle, bez uzasadnień (zdradzałyby odpowiedź)', () => {
    const grade = gradeTask(method, { x: 'probki', y: 'dni' });
    expect(grade.correct).toBe(false);
    expect(grade.details[0]).toMatch(/1 z 2/);
    const text = grade.details.join(' ');
    expect(text).toContain('„400 próbek z 8 sesji” — „próbki” tu nie pasuje.');
    expect(text).not.toContain('Próbki z jednej sesji są do siebie podobne.'); // why błędnie dobranego — nie
    expect(text).not.toContain('Sesje z jednego dnia dzielą warunki.'); // why trafionego — też nie
    expect(text).not.toContain('Efekt dnia tygodnia'); // trafiony scenariusz nie jest wymieniany
    // pełny klucz z uzasadnieniami tylko w rozwiązaniu
    expect(text).not.toContain('„sesje”');
    expect(grade.solution).toHaveLength(2);
    expect(grade.solution?.[0]).toContain('„sesje”');
    expect(grade.solution?.[0]).toContain('Próbki z jednej sesji są do siebie podobne.');
  });

  it('trafienie: uzasadnienie przy każdym scenariuszu', () => {
    const grade = gradeTask(method, { x: 'sesje', y: 'dni' });
    expect(grade.details.join(' ')).toContain('Próbki z jednej sesji są do siebie podobne.');
    expect(grade.details.join(' ')).toContain('Sesje z jednego dnia dzielą warunki.');
  });

  it('brak wyboru w jednym scenariuszu to jeszcze nie komplet', () => {
    const grade = gradeTask(method, { x: 'sesje' });
    expect(grade.correct).toBe(false);
    expect(grade.details.join(' ')).toMatch(/brak wyboru/);
    expect(grade.details.join(' ')).not.toContain('Sesje z jednego dnia dzielą warunki.');
  });

  it('pusta odpowiedź i odpowiedź z nieznanymi id', () => {
    expect(gradeTask(method, {}).verdict).toBe(VERDICT_EMPTY);
    expect(gradeTask(method, { x: 'nieznana' }).verdict).toBe(VERDICT_EMPTY);
    expect(gradeTask(method, [] as string[]).verdict).toBe(VERDICT_EMPTY);
    expect(gradeTask(method, { x: 'sesje', y: 'dni', obcy: 'dni' }).correct).toBe(true);
  });
});

describe('gradeTask — werdykty', () => {
  it('są rzeczowe: bez wykrzykników', () => {
    const grades = [
      gradeTask(choice, ['b']),
      gradeTask(choice, ['a']),
      gradeTask(choice, []),
      gradeTask(numeric, '0,3'),
      gradeTask(numeric, '30'),
      gradeTask(numeric, 'x'),
      gradeTask(order, order.samples.correct),
      gradeTask(order, order.samples.wrong),
      gradeTask(findError, ['s2']),
      gradeTask(method, method.samples.wrong),
    ];
    for (const g of grades) {
      expect(g.verdict).not.toContain('!');
      expect(g.verdict.trim()).not.toBe('');
      expect(g.details.length).toBeGreaterThan(0);
      for (const d of g.details) expect(d).not.toContain('!');
    }
  });

  it('próbki wzorcowe z definicji zadań dają spodziewany wynik', () => {
    for (const task of [choice, multi, numeric, pValue, order, findError, method]) {
      expect(gradeTask(task, task.samples.correct).correct, task.id).toBe(true);
      expect(gradeTask(task, task.samples.wrong).correct, task.id).toBe(false);
    }
  });
});

describe('gradePredict', () => {
  const predict: PredictTask = {
    ...base,
    id: 'p1',
    kind: 'predykcja',
    input: { type: 'slider', min: 0, max: 10, step: 1 },
    reveal(answer, state, env) {
      const truth = (state as { clipped: number }).clipped + Number(env.params.dodaj ?? 0);
      const off = Math.abs(Number(answer) - truth);
      return {
        truthText: `${truth} przycięć`,
        verdict: off === 0 ? 'trafione' : off <= 2 ? 'blisko' : 'daleko',
        comment: `Różnica: ${off}.`,
      };
    },
    samples: { correct: 3, wrong: 9 },
  };
  const env = makeEnv(1, {});

  it('przekazuje prawdę i werdykt z reveal', () => {
    expect(gradePredict(predict, 3, { clipped: 3 }, env)).toEqual({
      correct: true,
      verdict: 'Trafione',
      details: ['Różnica: 0.'],
      truthText: '3 przycięć',
      verdictKind: 'trafione',
    });
  });

  it('„blisko" i „daleko" nie są zaliczone', () => {
    const near = gradePredict(predict, 4, { clipped: 3 }, env);
    expect(near.correct).toBe(false);
    expect(near.verdictKind).toBe('blisko');
    expect(near.verdict).toBe('Blisko');
    const far = gradePredict(predict, 9, { clipped: 3 }, env);
    expect(far.correct).toBe(false);
    expect(far.verdictKind).toBe('daleko');
    expect(far.verdict).not.toContain('!');
  });

  it('prawda liczona jest ze stanu i środowiska', () => {
    expect(gradePredict(predict, 5, { clipped: 3 }, makeEnv(1, { dodaj: 2 })).verdictKind).toBe('trafione');
  });
});

describe('gradeManipulation', () => {
  const manipulation: ManipulationTask = {
    ...base,
    id: 'x1',
    kind: 'manipulacja',
    demo: {
      params: [{ id: 'n', label: 'n', kind: 'slider', default: 10, min: 10, max: 1000, step: 10 }],
      init: (env) => ({ n: Number(env.params.n) }),
      view: () => ({ camera: { mode: 'ortho', position: [0, 0, 10], target: [0, 0, 0] }, actors: [] }),
    },
    check(state) {
      const n = (state as { n: number }).n;
      return { ok: n >= 400, status: `Teraz ${n} wejść.` };
    },
    samples: { correct: { n: 400 }, wrong: { n: 10 } },
  };

  it('sprawdza warunek na stanie sceny', () => {
    const run = (n: number) => {
      const env = makeEnv(1, { n });
      return gradeManipulation(manipulation, manipulation.demo.init(env), env);
    };
    expect(run(400)).toEqual({ ok: true, status: 'Teraz 400 wejść.' });
    expect(run(10)).toEqual({ ok: false, status: 'Teraz 10 wejść.' });
  });
});

describe('displayOrder', () => {
  const correct = order.items.map((it) => it.id);

  it('zwraca te same kroki w innej kolejności', () => {
    for (let seed = 0; seed < 300; seed++) {
      const shown = displayOrder(order, seed);
      expect([...shown].sort()).toEqual([...correct].sort());
      expect(shown, `ziarno ${seed}`).not.toEqual(correct);
    }
  });

  it('jest powtarzalne dla tego samego ziarna i różne dla różnych', () => {
    expect(displayOrder(order, 7)).toEqual(displayOrder(order, 7));
    const variants = new Set(Array.from({ length: 50 }, (_, seed) => displayOrder(order, seed).join(',')));
    expect(variants.size).toBeGreaterThan(5);
  });

  it('dwa kroki zawsze pokazuje zamienione', () => {
    const two: OrderTask = { ...order, items: order.items.slice(0, 2) };
    for (let seed = 0; seed < 50; seed++) expect(displayOrder(two, seed)).toEqual(['tasuj', 'miara']);
  });

  it('jednego kroku nie da się przestawić', () => {
    expect(displayOrder({ ...order, items: order.items.slice(0, 1) }, 1)).toEqual(['miara']);
    expect(displayOrder({ ...order, items: [] }, 1)).toEqual([]);
  });

  it('nie zmienia definicji zadania i znosi dziwne ziarno', () => {
    displayOrder(order, 3);
    expect(order.items.map((it) => it.id)).toEqual(correct);
    expect(() => displayOrder(order, -2.5)).not.toThrow();
    expect(() => displayOrder(order, NaN)).not.toThrow();
  });
});

describe('flattenTasks i isGradable', () => {
  const study: CaseStudyTask = {
    ...base,
    id: 'st1',
    kind: 'studium',
    intro: 'Sytuacja',
    stages: [numeric, choice],
  };

  it('zastępuje studium jego etapami, zachowując kolejność', () => {
    const tasks: Task[] = [order, study, method];
    expect(flattenTasks(tasks).map((t) => t.id)).toEqual(['k1', 'l1', 'w1', 'm1']);
    expect(flattenTasks([])).toEqual([]);
  });

  it('rozróżnia zadania z gotowym kluczem', () => {
    expect([choice, numeric, order, findError, method].every(isGradable)).toBe(true);
    expect(isGradable(study)).toBe(false);
  });
});

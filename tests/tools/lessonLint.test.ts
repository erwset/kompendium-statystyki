/**
 * Sito usterek (lessonLint.ts) — mniej fałszywych trafień — i zrzut sceny zadania liczbowego (lessonDump.ts).
 */
import { describe, expect, it } from 'vitest';
import type { Lesson, Task } from '../../src/engine/types';
import miniLesson from '../fixtures/miniLesson';
import { walkLesson } from './lessonDump';
import { hardNumberFindings, textFindings } from './lessonLint';

const dots = (text: string, kind: 'rich' | 'plain' | 'label' = 'rich'): string[] =>
  textFindings(text, kind).filter((f) => /kropka dziesiętna/.test(f.message)).map((f) => f.message);
const hard = (src: string, file = 'lesson.ts'): string[] => hardNumberFindings(file, src).map((f) => f.message);

describe('sito: kropka dziesiętna — numery lekcji, wersje, kod', () => {
  it('nadal łapie ułamek z kropką', () => {
    expect(dots('Częstość wynosi 0.3 przy tej próbie.')).toHaveLength(1);
    expect(dots('Zwykły ułamek w nawiasie (0.3) też.')).toHaveLength(1);
  });

  it('numer lekcji w nawiasie z dwukropkiem, „zob.”, po słowie lekcja', () => {
    expect(dots('Wraca w próbkowaniu (5.6: na jakim poziomie losować) i w testach (7.1: tasuj sesje).')).toEqual([]);
    expect(dots('Więcej o tym później (zob. 2.7).')).toEqual([]);
    expect(dots('Pomoże lekcja 1.13, a potem lekcje 2.1 i 2.4.')).toEqual([]);
  });

  it('numery wersji i identyfikatory w `kodzie`', () => {
    expect(dots('Po aktualizacji build 1.4 i wersja 1.5 działają, v1.4 też.')).toEqual([]);
    expect(dots('Kolumna `wersja_1.4` i `x.2.5` to kod.')).toEqual([]);
    expect(dots('Etykieta `v2.0` w podpisie', 'label')).toEqual([]);
  });
});

describe('sito: liczba na sztywno — mniej szumu', () => {
  it('numeracja punktów „(1) … (5)”, „1. …; 2. …” i „2 · …” nie jest liczbą', () => {
    expect(hard("const a = 'Pełne czytanie: (1) jedna sesja, (2) wszystkie sesje, (3) dodaj, (4) podziel, (5) średnia';")).toEqual([]);
    expect(hard("const a = '1. jednostka: gracz; 2. sesja → czy w Arenie; 3. gracz → czy w Arenie';")).toEqual([]);
    expect(hard("const a = '2 · i = 1 … n — zakres pętli';")).toEqual([]);
  });

  it('dzielenie „/ 2” przy średniej z dwóch liczb i godzina „§:00”', () => {
    expect(hard('const a = `Kusi, bo (${x} + ${y}) / 2 = ${z}.`;')).toEqual([]);
    expect(hard('const a = `Start o ${h}:00 jest późniejszy`;')).toEqual([]);
  });

  it('`kod` w tekście i kod ściągi sklejany z linii', () => {
    expect(hard("const a = '`id_uzytkownika` — np. `48213`';")).toEqual([]);
    const sheet = [
      'export default {',
      '  python: [{ title: "t", code:',
      "    'import pandas as pd\\n' +",
      '    \'print("n =", round(x.mean(), 2))\\n\' +',
      "    \"  AND DATE(czas) = DATE '2026-11-10';\",",
      "    note: 'Wynik przy 12 sesjach.' }],",
      '};',
    ].join('\n');
    expect(hard(sheet, 'sheet.ts')).toEqual(['liczby w napisie: 12']);
  });

  it('nadal łapie liczbę wpisaną w zdanie', () => {
    expect(hard("const a = 'W Arenie jest 37 graczy.';")).toEqual(['liczby w napisie: 37']);
    expect(hard("const a = 'Średnia wyszła 20,6 ms (3) razy.';")).toEqual(['liczby w napisie: 20,6']);
  });
});

describe('zrzut: scena zadania liczbowego (NumericTask.demo)', () => {
  it('trafia do zrzutu i do listy scen sita', () => {
    const withDemo = (t: Task): Task =>
      t.kind === 'liczbowe' ? { ...t, demo: miniLesson.sandbox } : t.kind === 'studium' ? { ...t, stages: t.stages.map((s) => withDemo(s) as typeof s) } : t;
    const lesson: Lesson = { ...(miniLesson as Lesson), tasks: miniLesson.tasks.map(withDemo) };
    const numeric = lesson.tasks.flatMap((t) => (t.kind === 'studium' ? t.stages : [t])).find((t) => t.kind === 'liczbowe')!;
    const walk = walkLesson(lesson, lesson.defaultSeed ?? 1, { light: true });
    expect(walk.faults).toEqual([]);
    expect(walk.scenes.some((s) => s.where === `zadanie ${numeric.id}` && s.area === 'zadania')).toBe(true);
    expect(walk.entries.some((e) => e.label === 'scena przed odpowiedzią')).toBe(true);
  });
});

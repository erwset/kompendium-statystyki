/**
 * SZABLON KARTY TESTU (część 8 planu) — jeden punkt wejścia. Przewodnik: docs/KARTA-TESTU.md.
 *
 *   buildTestCard(spec)                 opis karty → Lesson (card.ts)
 *   types: TestCardSpec, CardStep, CardCtx, CardState, NullDistSpec, SimulationSpec, Assumption
 *   świat bez efektu: tNull, normalNull, chi2Null, fNull, nullActors, tCritical, normalTwoSidedP (nullScene.ts)
 *   symulacja: permutationDraw, bootstrapDiffDraw, drawPerData, shownCount (simulation.ts)
 *   zadania stałe: byHandTask, findErrorTask, breakAssumptionTask (fixedTasks.ts)
 *   wzory: term, resultTerm, stepOf, formula, formulasFromSteps (formulas.ts)
 *   układ: CARD_CAMERA, BANDS, CARD_RESERVED_PX, cardRectPx, bandFromPx, flatCamera, dotRows, valueAxis (layout.ts)
 *   kontrola układu: estimateTableSize, cardIntrusions, cardLayoutProblems (cardBox.ts)
 */
export * from './types';
export { buildTestCard, completeSteps, stageDefaults, buildSheet, tailsText } from './card';
export * from './nullScene';
export * from './simulation';
export * from './fixedTasks';
export * from './formulas';
export * from './layout';
export * from './cardBox';

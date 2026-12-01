import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import { assignByHash, effectByExposureDay } from '../../src/stats/experiments';
import { cohortTable } from '../../src/stats/shrink';
import {
  churnProbability, cohortRetentionTruth, dailyActivePlayers, DEFAULT_PLAYER_POPULATION, drawMultiplayerMatches, drawPlayerPopulation,
  drawServerLoad, drawTestArchive, experimentEffectTruth, PLAYER_TYPES, playerPopulationTruth,
} from '../../src/world/players';
import { mean } from './helpers';

const pop = drawPlayerPopulation({}, new Rng(1418));
const truth = playerPopulationTruth();

describe('populacja graczy', () => {
  it('jest powtarzalna i ma spójne rozmiary', () => {
    const again = drawPlayerPopulation({ players: 300 }, new Rng(5));
    const same = drawPlayerPopulation({ players: 300 }, new Rng(5));
    expect(Array.from(again.sessionMinutes)).toEqual(Array.from(same.sessionMinutes));
    expect(Array.from(again.activity.revenue)).toEqual(Array.from(same.activity.revenue));
    expect(pop.n).toBe(2000);
    expect(pop.id[0]).toBe(1000);
    expect(pop.activity.player.length).toBe(pop.activity.day.length);
    let sumDays = 0;
    for (let i = 0; i < pop.n; i++) sumDays += pop.activeDays[i];
    expect(sumDays).toBe(pop.activity.player.length);
  });
  it('cechy niezależne od długości historii (osobny strumień)', () => {
    const shortHistory = drawPlayerPopulation({ players: 200, days: 30 }, new Rng(9));
    const longHistory = drawPlayerPopulation({ players: 200, days: 90 }, new Rng(9));
    expect(Array.from(shortHistory.arenaMinutes)).toEqual(Array.from(longHistory.arenaMinutes));
    expect(Array.from(shortHistory.payer)).toEqual(Array.from(longHistory.payer));
  });
  it('udziały typów i średnie cech zgodne z prawdą', () => {
    for (let t = 0; t < PLAYER_TYPES.length; t++) {
      const idx = Array.from({ length: pop.n }, (_, i) => i).filter((i) => pop.type[i] === t);
      const share = idx.length / pop.n;
      const se = Math.sqrt((truth.typeShares[t] * (1 - truth.typeShares[t])) / pop.n);
      expect(Math.abs(share - truth.typeShares[t])).toBeLessThan(4 * se);
      const m = mean(idx.map((i) => pop.sessionMinutes[i]));
      // rozrzut log 0,3 → względny błąd średniej ≈ 0,31 / √n
      expect(Math.abs(m / truth.typeMeans[t].sessionMinutes - 1)).toBeLessThan(4 * 0.31 / Math.sqrt(idx.length));
    }
  });
  it('zakupy: większość zer, długi ogon, odsetek płacących zgodny z prawdą', () => {
    let zeros = 0, payers = 0, max = 0, total = 0;
    for (let i = 0; i < pop.n; i++) {
      if (pop.revenue[i] === 0) zeros++;
      payers += pop.payer[i];
      max = Math.max(max, pop.revenue[i]);
      total += pop.revenue[i];
      if (!pop.payer[i]) expect(pop.revenue[i]).toBe(0);
    }
    expect(zeros / pop.n).toBeGreaterThan(0.9);
    const p = truth.overallPayerChance;
    expect(Math.abs(payers / pop.n - p)).toBeLessThan(4 * Math.sqrt((p * (1 - p)) / pop.n));
    expect(max / total).toBeGreaterThan(0.03); // jeden gracz robi zauważalną część przychodu
  });
  it('odejścia: prawdziwy model i odsetek', () => {
    const m = DEFAULT_PLAYER_POPULATION.churnModel;
    const p = churnProbability(m, { sessionMinutes: 30, arenaMinutes: 10, teleports: 50, hardware: 1, payer: false });
    expect(p).toBeCloseTo(1 / (1 + Math.exp(0.9)), 12); // teleporty bez wpływu
    expect(churnProbability(m, { sessionMinutes: 30, arenaMinutes: 10, teleports: 8, hardware: 0, payer: false })).toBeGreaterThan(p);
    let observed = 0, expected = 0;
    for (let i = 0; i < pop.n; i++) {
      observed += pop.churned[i];
      expected += pop.churnProbability[i];
    }
    expect(Math.abs(observed - expected)).toBeLessThan(4 * Math.sqrt(expected * 0.75));
  });
});

describe('kohorty i aktywność', () => {
  const table = cohortTable(Array.from(pop.installDay), pop.activity.player, pop.activity.day, { revenue: pop.activity.revenue, lastDay: 69 });
  const truthRet = cohortRetentionTruth();
  it('dzień instalacji: każdy aktywny; komórki z przyszłości to NaN', () => {
    for (const row of table.retention) expect(row[0]).toBe(1);
    expect(Number.isNaN(truthRet[60][15])).toBe(true);
    expect(truthRet[0][0]).toBe(1);
  });
  it('średnia retencja dnia 1 i 7 zgodna z prawdą (ważoną liczebnościami kohort)', () => {
    for (const age of [1, 7]) {
      let num = 0, den = 0, exp = 0;
      table.cohortDays.forEach((day, r) => {
        const v = table.retention[r][age];
        if (Number.isNaN(v)) return;
        num += v * table.sizes[r];
        exp += truthRet[day][age] * table.sizes[r];
        den += table.sizes[r];
      });
      const p = exp / den;
      expect(Math.abs(num / den - p)).toBeLessThan(4 * Math.sqrt((p * (1 - p)) / den));
    }
  });
  it('zła kohorta ma niższą retencję, a dzień awarii mniej aktywnych', () => {
    const c = DEFAULT_PLAYER_POPULATION;
    expect(truthRet[c.badCohortStart][3]).toBeCloseTo(truthRet[c.badCohortStart - 7][3] * c.badCohortFactor, 12);
    const dau = dailyActivePlayers(pop);
    expect(dau.length).toBe(70);
    expect(dau[c.outageDay]).toBeLessThan(0.7 * (dau[c.outageDay - 7] + dau[c.outageDay + 7]) / 2);
  });
});

describe('eksperyment A/B w populacji', () => {
  const e = DEFAULT_PLAYER_POPULATION.experiment;
  it('wariant z przydziału przez skrót, ekspozycja dopiero od dnia startu', () => {
    expect(Array.from(pop.variant)).toEqual(Array.from(assignByHash(pop.id, [1 - e.treatShare, e.treatShare], e.salt)));
    for (let r = 0; r < pop.experiment.day.length; r++) expect(pop.experiment.day[r]).toBeGreaterThanOrEqual(e.startDay);
    for (let i = 0; i < pop.n; i++) {
      if (pop.perPlayer.exposed[i]) expect(pop.perPlayer.firstExposureDay[i]).toBeGreaterThanOrEqual(e.startDay);
      else expect(Number.isNaN(pop.perPlayer.minutesDuring[i])).toBe(true);
    }
  });
  it('prawdziwy efekt w wierszach = experimentEffectTruth', () => {
    for (let r = 0; r < 200; r++) {
      const i = pop.experiment.player[r];
      expect(pop.experiment.trueEffect[r]).toBeCloseTo(experimentEffectTruth(e, pop.experiment.exposureDay[r], pop.hardware[i], pop.perPlayer.isNew[i] === 1), 12);
    }
    expect(experimentEffectTruth(e, 0, 1, false)).toBeCloseTo(e.minutesEffect + e.noveltyEffect, 12);
    expect(experimentEffectTruth(e, e.noveltyHalfLife, 1, false)).toBeCloseTo(e.minutesEffect + e.noveltyEffect / 2, 12);
  });
  it('efekt nowości widać w danych: dzień 0 > dni 14+', () => {
    const rows = effectByExposureDay(pop.experiment.exposureDay, pop.experiment.variant, pop.experiment.minutes);
    expect(rows[0].difference).toBeGreaterThan(rows[0].standardError * 2);
    let late = 0, lateW = 0;
    for (const r of rows.slice(14)) {
      if (!Number.isFinite(r.standardError)) continue;
      late += r.difference / r.standardError ** 2;
      lateW += 1 / r.standardError ** 2;
    }
    expect(late / lateW).toBeLessThan(rows[0].difference);
  });
  it('różnica minut w dniu 0 zgadza się z prawdziwym efektem', () => {
    let sumTrue = 0, count = 0;
    for (let r = 0; r < pop.experiment.exposureDay.length; r++) {
      if (pop.experiment.exposureDay[r] === 0) { sumTrue += pop.experiment.trueEffect[r]; count++; }
    }
    const row = effectByExposureDay(pop.experiment.exposureDay, pop.experiment.variant, pop.experiment.minutes)[0];
    expect(Math.abs(row.difference - sumTrue / count)).toBeLessThan(4 * row.standardError);
  });
  it('minuty przed testem silnie korelują z minutami w teście (CUPED ma sens)', () => {
    const x: number[] = [], y: number[] = [];
    for (let i = 0; i < pop.n; i++) {
      if (Number.isFinite(pop.perPlayer.minutesBefore[i]) && Number.isFinite(pop.perPlayer.minutesDuring[i])) {
        x.push(pop.perPlayer.minutesBefore[i]);
        y.push(pop.perPlayer.minutesDuring[i]);
      }
    }
    const mx = mean(x), my = mean(y);
    let sxy = 0, sxx = 0, syy = 0;
    for (let k = 0; k < x.length; k++) {
      sxy += (x[k] - mx) * (y[k] - my);
      sxx += (x[k] - mx) ** 2;
      syy += (y[k] - my) ** 2;
    }
    expect(x.length).toBeGreaterThan(300);
    expect(sxy / Math.sqrt(sxx * syy)).toBeGreaterThan(0.6);
  });
  it('złe ustawienia', () => {
    expect(() => drawPlayerPopulation({ experiment: { ...e, treatShare: 2 } }, new Rng(1))).toThrow();
    expect(() => drawPlayerPopulation({ typeShares: [1, 1] }, new Rng(1))).toThrow();
    expect(() => drawPlayerPopulation({ days: 0 }, new Rng(1))).toThrow();
  });
});

describe('mecze wieloosobowe', () => {
  it('jednostka losowania wyznacza, kto razem dostaje zmianę', () => {
    const byMatch = drawMultiplayerMatches(pop, { unit: 'match', matches: 100 }, new Rng(2));
    const byTeam = drawMultiplayerMatches(pop, { unit: 'team', matches: 100 }, new Rng(2));
    const byServer = drawMultiplayerMatches(pop, { unit: 'server', matches: 100 }, new Rng(2));
    const per = 8;
    for (let m = 0; m < 100; m++) {
      for (let j = 1; j < per; j++) expect(byMatch.treated[m * per + j]).toBe(byMatch.treated[m * per]);
      for (let j = 1; j < 4; j++) expect(byTeam.treated[m * per + j]).toBe(byTeam.treated[m * per]);
    }
    const serverTreat = new Map<number, number>();
    for (let r = 0; r < byServer.server.length; r++) {
      const s = byServer.server[r];
      if (serverTreat.has(s)) expect(byServer.treated[r]).toBe(serverTreat.get(s));
      else serverTreat.set(s, byServer.treated[r]);
    }
    expect(byMatch.truth.total).toBeCloseTo(0.5, 12);
    // ten sam rng → te same składy niezależnie od jednostki losowania
    expect(Array.from(byMatch.player)).toEqual(Array.from(byTeam.player));
  });
  it('losowanie graczy: różnica wyników ≈ efekt bezpośredni; meczów: ≈ efekt całkowity', () => {
    const diff = (m: ReturnType<typeof drawMultiplayerMatches>) => {
      let st = 0, nt = 0, sc = 0, nc = 0;
      for (let r = 0; r < m.score.length; r++) {
        if (m.treated[r]) { st += m.score[r]; nt++; } else { sc += m.score[r]; nc++; }
      }
      return st / nt - sc / nc;
    };
    const players = drawMultiplayerMatches(pop, { unit: 'player', matches: 1500 }, new Rng(4));
    const matches = drawMultiplayerMatches(pop, { unit: 'match', matches: 1500 }, new Rng(4));
    expect(Math.abs(diff(players) - players.truth.direct)).toBeLessThan(1.2);
    expect(Math.abs(diff(matches) - matches.truth.total)).toBeLessThan(2.5);
    for (let r = 0; r < 16; r++) expect(players.opponentTreatedShare[r]).toBeGreaterThanOrEqual(0);
    expect(() => drawMultiplayerMatches(pop, { teamSize: 0 }, new Rng(1))).toThrow();
  });
});

describe('obciążenie serwerów i archiwum testów', () => {
  it('sesje na serwer: średnia zgodna z prawdą, suma = suma serwerów', () => {
    const load = drawServerLoad({}, new Rng(3));
    expect(load.sessions.length).toBe(6);
    let obs = 0, exp = 0;
    for (let s = 0; s < 6; s++) for (let d = 0; d < 140; d++) { obs += load.sessions[s][d]; exp += load.expected[s][d]; }
    expect(Math.abs(obs / exp - 1)).toBeLessThan(0.01);
    let sum0 = 0;
    for (let s = 0; s < 6; s++) sum0 += load.sessions[s][0];
    expect(load.total[0]).toBe(sum0);
    expect(load.peakArrivalRates.length).toBe(140 * 4);
    const sorted = Array.from(load.peakArrivalRates).sort((a, b) => a - b);
    expect(Math.abs(sorted[Math.floor(0.95 * sorted.length)] / load.peakTruth.p95 - 1)).toBeLessThan(0.06);
    expect(Array.from(drawServerLoad({}, new Rng(3)).total)).toEqual(Array.from(load.total));
  });
  it('archiwum testów: błąd = odchylenie × √(2/n), τ = 0 → wszystkie prawdziwe efekty równe', () => {
    const a = drawTestArchive({}, new Rng(6));
    expect(a.effects.length).toBe(6);
    for (let i = 0; i < 6; i++) expect(a.standardErrors[i]).toBeCloseTo(12 * Math.sqrt(2 / a.perGroup[i]), 12);
    const fixed = drawTestArchive({ tau: 0, tests: 4 }, new Rng(6));
    expect(new Set(Array.from(fixed.trueEffects)).size).toBe(1);
    expect(() => drawTestArchive({ sd: 0 }, new Rng(1))).toThrow();
  });
});

describe('wydajność', () => {
  it('domyślna populacja (2000 graczy × 70 dni)', () => {
    const t0 = performance.now();
    drawPlayerPopulation({}, new Rng(1));
    const ms = performance.now() - t0;
    console.log(`drawPlayerPopulation domyślnie: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(1500);
  });
});

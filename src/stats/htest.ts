/**
 * KATALOG TESTÓW (część 8 planu) i narzędzia logiki testowania (część 7) — jeden punkt wejścia dla lekcji.
 * Wszystko poniżej jest re-eksportem z plików htest-*.ts (każdy ma własny, dokładniejszy SPIS FUNKCJI i opis zgodności ze scipy).
 *
 * Każdy test zwraca TestResult (htest-core.ts):
 *   statistic, statisticName, df/df2, pValue, alternative ('two-sided' | 'less' | 'greater'), estimate + ci,
 *   effects (wielkości efektu z przedziałem, gdy standardowy), steps (nazwane wielkości pośrednie w kolejności algorytmu,
 *   każda z wzorem słownym), warnings (ostrzeżenia o założeniach), method ('exact' | 'asymptotic' | 'monte-carlo' | …), details.
 * Kierunek w testach dwóch grup: b względem a ('greater' = w b większe), jak „po − przed" w permutation.ts.
 *
 * SPIS FUNKCJI (wg wierszy planu)
 * A. Jedna próba (htest-one.ts):
 *   z → zTest · t → oneSampleTTest · znaków → signTest · Wilcoxona → wilcoxonSignedRank (+ wilcoxonExactCounts)
 *   dwumianowy → binomialTest · z dla odsetka → proportionZTest · tempa Poissona → poissonRateTest
 *   chi² dla wariancji → varianceChiSquareTest
 * B. Dwie niezależne grupy (htest-two.ts, htest-tables.ts, htest-groups.ts):
 *   permutacyjny → twoSamplePermutation · bootstrapowy → twoSampleBootstrap · t Welcha → welchTTest · t Studenta → studentTTest
 *   Manna–Whitneya → mannWhitneyU (+ mannWhitneyExactCounts, hodgesLehmannShift) · Brunnera–Munzela → brunnerMunzel
 *   mediany Mooda → moodMedianTest · KS (2 próby) → ksTwoSample · percentyle → percentileDiffTest
 *   dwóch odsetków → twoProportionZTest · chi² 2×2 → chiSquareIndependence · Fisher → fisherExact
 *   iloraz temp Poissona → poissonRatioTest · F / Levene / Brown–Forsythe → fTestVariances, leveneTest(groups, 'mean' | 'median')
 * C. Pary (htest-one.ts):
 *   t dla par → pairedTTest · Wilcoxon dla par → pairedWilcoxon · znaków → pairedSignTest
 *   permutacyjny dla par → pairedPermutationTest / signFlipTest · McNemar → mcNemarTest
 * D. Więcej grup (htest-groups.ts, htest-tables.ts):
 *   analiza wariancji → oneWayAnova · Welch → welchAnova · Kruskal–Wallis → kruskalWallis
 *   po fakcie → tukeyHSD, dunnTest, gamesHowell · dwuczynnikowa → twoWayAnova
 *   powtarzane pomiary / Friedman → repeatedMeasuresAnova, friedmanTest · Q Cochrana → cochranQ
 *   chi² niezależności → chiSquareIndependence (+ cramersV) · trend Cochrana–Armitage'a → cochranArmitageTrend
 *   permutacyjne odpowiedniki → kGroupPermutationTest, contingencyPermutationTest
 * E. Zgodność z rozkładem (htest-fit.ts):
 *   chi² zgodności → chiSquareGoodnessOfFit (+ …MonteCarlo) · KS (1 próba) → ksOneSample (+ kolmogorovExactCdf, smirnovOneSidedSf)
 *   Anderson–Darling → andersonDarlingNormal · Shapiro–Wilk → shapiroWilk · Lilliefors → lillieforsTest
 * F. Zależność (htest-assoc.ts):
 *   Pearson → pearsonTest · Spearman, Kendall → spearmanTest, kendallTest · permutacyjny → correlationPermutationTest
 *   punktowo-dwuseryjna → pointBiserialTest · Mantel → mantelTest
 * G. Kolejność i czas (htest-assoc.ts):
 *   serii → runsTest · autokorelacja, Ljung–Box → autocorrelation, ljungBox · Durbin–Watson → durbinWatson
 *   Mann–Kendall → mannKendall · ADF, KPSS → adfTest, kpssTest · CUSUM, Pettitt → cusumTest, pettittTest · Chow → chowTest
 * H. Przestrzeń 3D i kierunki (htest-spatial.ts):
 *   zliczeń w komórkach → quadratCountTest · Clark–Evans → clarkEvans (+ nearestNeighborDistances) · K Ripleya → ripleyK
 *   I Morana → moransI · Getis–Ord → getisOrdGiStar (+ knnWeights, distanceBandWeights) · mapy gęstości → densityMapComparison
 *   Hotelling, odległość energetyczna → hotellingT2, energyDistanceTest · Rayleigh → rayleighTest
 * I. Czas do zdarzenia (htest-survival.ts): Kaplan–Meier → kaplanMeier · log-rank → logRankTest · Cox → coxRegression
 * J. Wartości odstające (htest-survival.ts): Grubbs → grubbsTest
 *
 * Część 7:
 *   wielkości efektu (htest-effect.ts): cohensD, hedgesG, cohensDOneSample, probabilityOfSuperiority, rankBiserial, oddsRatio,
 *     relativeRisk, riskDifference, cohensH, cohensW, cramersV, phiCoefficient, etaSquared, omegaSquared, expectedCounts, pearsonChiSquare
 *   wiele porównań (htest-multiple.ts): adjustBonferroni, adjustHolm, adjustBenjaminiHochberg, adjustPValues
 *   moc i liczebność (htest-plan.ts): powerTTest, sampleSizeTTest, minimumDetectableEffectT, powerProportions, sampleSizeProportions,
 *     minimumDetectableProportion, simulatePower, simulatePowerTTest, simulatePowerProportions
 *   równoważność (htest-plan.ts): tostTwoSample, tostPaired, tostOneSample, nonInferiorityTest
 *   podglądanie (htest-plan.ts): simulatePeeking, groupSequentialCrossing, pocockBoundary, obrienFlemingBoundary
 *   rozkład wartości p (htest-plan.ts): simulatePValues, pValueDensity
 *   rozkłady pomocnicze (htest-core.ts): studentizedRangeCdf/Sf/Quantile, noncentralTCdf/Sf, kolmogorovSf, leastSquares, invertMatrix
 */

export * from './htest-core';
export * from './htest-effect';
export * from './htest-multiple';
export * from './htest-one';
export * from './htest-two';
export * from './htest-tables';
export * from './htest-groups';
export * from './htest-fit';
export * from './htest-assoc';
export * from './htest-spatial';
export * from './htest-survival';
export * from './htest-plan';

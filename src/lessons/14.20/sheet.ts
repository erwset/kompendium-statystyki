/** 14.20 — ściąga: wzory słowne z przykładami z kroków, symbole, PL–EN, Python (uruchomiony) i SQL BigQuery. */
import { fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ALPHA, BH_ROWS, CHANCE_WINS, IDX, P_WIN, SECTIONS, SD_PLAYERS, STEP, STEP_STRONG, Z95 } from './model';
import { f2, f3, fThr } from './scene';

const R = STEP.rows, MN = R[IDX.mocnyNowi], WN = R[IDX.slabyNowi], MD = R[IDX.mocnyDawni], WD = R[IDX.slabyDawni], P = STEP.prior;
const z95 = fmtNum(Z95);

const PY_SEG = `import numpy as np
import pandas as pd

rng = np.random.default_rng(1420)
udzial = {('slaby', 'dawni'): 0.20, ('slaby', 'nowi'): 0.05, ('sredni', 'dawni'): 0.36,
          ('sredni', 'nowi'): 0.09, ('mocny', 'dawni'): 0.24, ('mocny', 'nowi'): 0.06}
prawda = {('slaby', 'dawni'): 0.45, ('slaby', 'nowi'): 0.675, ('sredni', 'dawni'): 1.5,
          ('sredni', 'nowi'): 2.25, ('mocny', 'dawni'): 2.1, ('mocny', 'nowi'): 3.15}
czesci = []
for (sprzet, staz), u in udzial.items():
    n = int(10_000 * u)                          # graczy w każdej grupie, A i B
    for wariant in ('A', 'B'):
        minuty = 40 + 10 * rng.standard_normal(n) + (prawda[(sprzet, staz)] if wariant == 'B' else 0)
        czesci.append(pd.DataFrame({'sprzet': sprzet, 'staz': staz, 'wariant': wariant, 'minuty': minuty}))
df = pd.concat(czesci)

g = df.groupby(['sprzet', 'staz', 'wariant']).minuty.agg(['mean', 'var', 'count']).unstack('wariant')
efekt = g['mean']['B'] - g['mean']['A']
blad = np.sqrt(g['var']['B'] / g['count']['B'] + g['var']['A'] / g['count']['A'])
print(pd.DataFrame({'efekt': efekt, 'blad': blad}).round(2))

mocny, slaby = ('mocny', 'dawni'), ('slaby', 'dawni')
roznica = efekt[mocny] - efekt[slaby]
blad_roznicy = np.sqrt(blad[mocny] ** 2 + blad[slaby] ** 2)
print(round(roznica, 2), round(roznica - 1.96 * blad_roznicy, 2), round(roznica + 1.96 * blad_roznicy, 2))`;

const PY_SHRINK = `import numpy as np

efekt = np.array([0.3, 1.4, 1.4, 2.6, 2.2, 3.6])
graczy = np.array([2000, 500, 3600, 900, 2400, 600])
blad = 10 * np.sqrt(2 / graczy)

w = 1 / blad**2
stala = (w * efekt).sum() / w.sum()
q = (w * (efekt - stala) ** 2).sum()
rozrzut2 = max(0, (q - (len(efekt) - 1)) / (w.sum() - (w**2).sum() / w.sum()))   # rozrzut prawdziwych efektów
waga = rozrzut2 / (rozrzut2 + blad**2)
w2 = 1 / (blad**2 + rozrzut2)
srednia = (w2 * efekt).sum() / w2.sum()
print(round(rozrzut2, 2), round(srednia, 2))
print((waga * efekt + (1 - waga) * srednia).round(2))`;

const PY_BH = `import numpy as np
from scipy.stats import false_discovery_control, norm

nadwyzka = np.array([2.9, 2.4, 2.3, 1.9, 2.0, 1.9, 2.0, 1.8, 1.7, 1.8, 1.6, 1.8])
blad = np.array([0.69, 0.85, 0.92, 0.80, 0.88, 0.84, 0.95, 0.86, 0.82, 0.87, 0.78, 0.90])
p_wygranych = 2 * norm.sf(nadwyzka / blad)
p = np.concatenate([p_wygranych, np.ones(388)])    # pozostałe 388 przekrojów nie wygrało; liczy się tylko ich miejsce za wygranymi, więc wpisujemy p = 1

print(np.nonzero(false_discovery_control(p) < 0.05)[0] + 1)
print(np.arange(1, 4) * 0.05 / 400)`;

const SQL_SEG = `SELECT
  klasa_sprzetu,  -- 0 słaby, 1 średni, 2 mocny
  nowy,
  AVG(IF(wariant = 'B', minuty, NULL)) - AVG(IF(wariant = 'A', minuty, NULL)) AS efekt,
  SQRT(
    VAR_SAMP(IF(wariant = 'B', minuty, NULL)) / COUNTIF(wariant = 'B')
    + VAR_SAMP(IF(wariant = 'A', minuty, NULL)) / COUNTIF(wariant = 'A')
  ) AS blad
FROM \`projekt.stacja.test_arena_gracze\`
GROUP BY klasa_sprzetu, nowy
ORDER BY klasa_sprzetu, nowy;`;

export const sheet: Sheet = {
  words: [
    { name: 'efekt w segmencie', formula: 'średnia B w segmencie − średnia A w segmencie', note: `Przykład, ${MN.label}: efekt ${f2(MN.effect)} min.` },
    { name: 'błąd efektu w segmencie', formula: `${fmtInt(SD_PLAYERS)} × pierwiastek z (2 / liczba graczy w grupie)`, note: `Przykład, ${MN.label}: ${fmtInt(SD_PLAYERS)} × pierwiastek z (2 / ${fmtInt(MN.n)}) = ${f3(MN.se)}.` },
    { name: 'przedział 95% dla efektu', formula: `efekt ± ${z95} × błąd`, note: `Przykład: ${f2(MN.effect)} − ${z95} × ${f3(MN.se)} = ${f2(MN.lower)} i ${f2(MN.effect)} + ${z95} × ${f3(MN.se)} = ${f2(MN.upper)}.` },
    { name: 'różnica efektów dwóch segmentów', formula: 'efekt 1 − efekt 2', note: `Przykład: ${f2(MD.effect)} − ${f2(WD.effect)} = ${f2(STEP_STRONG.diff)}. Różnica efektów to to samo co współczynnik kolumny interakcji.` },
    { name: 'błąd różnicy', formula: 'pierwiastek z (błąd 1² + błąd 2²)', note: `Przykład: pierwiastek z (${f3(MD.se ** 2)} + ${f3(WD.se ** 2)}) = ${f3(STEP_STRONG.se)}. Przedział różnicy: różnica ± ${z95} × błąd różnicy.` },
    { name: 'waga własnego wyniku segmentu', formula: 'rozrzut prawdziwych efektów / (rozrzut prawdziwych efektów + błąd segmentu²)', note: `Przykład, ${WN.label}: ${f3(P.variance)} / (${f3(P.variance)} + ${f3(WN.se ** 2)}) = ${f3(WN.weight)}.` },
    { name: 'efekt ściągnięty', formula: 'waga × efekt segmentu + (1 − waga) × średnia efektów', note: `Przykład, ${WN.label}: ${f3(WN.weight)} × ${f2(WN.effect)} + ${f3(1 - WN.weight)} × ${f2(P.mean)} = ${f2(WN.shrunk)}.` },
    { name: 'spodziewanych wygranych z przypadku', formula: `liczba przekrojów × ${fmtNum(ALPHA / 2, 3)}`, note: `Przykład: ${fmtInt(SECTIONS)} × ${fmtNum(P_WIN, 3)} = ${fmtNum(CHANCE_WINS)}. Szansa wygranej to połowa z ${fmtNum(ALPHA)}: liczy się tylko strona „lepiej”.` },
    { name: 'próg Benjaminiego–Hochberga dla k-tego najmniejszego p', formula: `k × ${fmtNum(ALPHA)} / liczba przekrojów`, note: `Przykład, k = 2: 2 × ${fmtNum(ALPHA)} / ${fmtInt(SECTIONS)} = ${fThr(BH_ROWS[1].threshold)}. Zostaje wszystko do największego k, którego p mieści się w progu.` },
  ],
  symbols: [
    { tex: '\\tau(x) = E[Y(1) - Y(0) \\mid X = x]', words: 'τ(x) („tau od x”) to efekt w segmencie x; E to średnia, Y(1) i Y(0) to wynik gracza z zmianą i bez niej' },
    { tex: '\\hat\\tau_g^{EB} = B_g \\hat\\tau_g + (1 - B_g)\\hat\\mu, \\quad B_g = \\hat\\sigma_\\tau^2 / (\\hat\\sigma_\\tau^2 + SE_g^2)', words: 'efekt ściągnięty = waga × efekt segmentu + (1 − waga) × średnia efektów; σ_τ to rozrzut prawdziwych efektów, SE_g to błąd segmentu g' },
  ],
  english: [
    { pl: 'efekt w segmencie', en: 'conditional average treatment effect (CATE)' },
    { pl: 'efekt zróżnicowany', en: 'heterogeneous treatment effect (HTE)' },
    { pl: 'interakcja zmiany z segmentem', en: 'treatment-by-subgroup interaction' },
    { pl: 'przekrój po fakcie', en: 'post-hoc subgroup analysis' },
    { pl: 'klątwa zwycięzcy', en: 'winner\'s curse' },
    { pl: 'ściąganie do średniej', en: 'shrinkage' },
    { pl: 'procedura Benjaminiego–Hochberga', en: 'Benjamini–Hochberg procedure' },
  ],
  python: [
    { title: 'Efekty w segmentach i różnica efektów', code: PY_SEG, note: 'Wydruk (z kropkami dziesiętnymi) to tabela efektów i błędów sześciu segmentów (np. mocny sprzęt, dawni: 1,88 i 0,29; słaby, dawni: 0,29 i 0,31), a pod nią różnica mocny − słaby 1,59 z przedziałem od 0,75 do 2,42. Dane są symulowane, więc liczby różnią się od tabeli w krokach.' },
    { title: 'Ściąganie efektów segmentów do średniej', code: PY_SHRINK, note: 'Wydruk to rozrzut prawdziwych efektów 0,88 i średnia efektów 1,86, a pod nimi efekty ściągnięte: 0,46, 1,54, 1,43, 2,45, 2,17 i 3,12 (z kropkami dziesiętnymi), jak w kroku 5.' },
    { title: 'Poprawka Benjaminiego–Hochberga dla przekrojów', code: PY_BH, note: 'Wydruk to numery wygranych, które przeszły poprawkę (tylko 1), i progi dla trzech pierwszych miejsc (0,000125, 0,00025 i 0,000375). Funkcja false_discovery_control wymaga SciPy 1,11 lub nowszego.' },
  ],
  sql: [
    { title: 'Efekt i błąd w segmencie', code: SQL_SEG, note: 'AVG(IF(…, NULL)) pomija wiersze drugiego wariantu, a COUNTIF liczy graczy z danego wariantu. Wynik to sześć wierszy (sprzęt × staż) z efektem i błędem, czyli danymi do wzoru: efekt ± 1,96 × błąd.' },
  ],
  links: [
    { label: 'Eksperyment A/B od początku do końca', lessonId: '14.18' }, { label: 'Efekt nowości i skutki długoterminowe', lessonId: '14.19' },
    { label: 'Wiele porównań naraz', lessonId: '7.8' }, { label: 'Test i przedział to to samo', lessonId: '7.6' }, { label: 'Testy równoważności i „nie gorzej niż”', lessonId: '7.12' },
    { label: 'Zmienne kategoryczne i interakcje', lessonId: '9.6' }, { label: 'Ranking małych grup i ściąganie do średniej', lessonId: '14.9' },
    { label: 'Metaanaliza: łączenie wielu testów i buildów', lessonId: '14.25' }, { label: 'Plan analizy przed spojrzeniem w dane', lessonId: '13.2' },
  ],
};

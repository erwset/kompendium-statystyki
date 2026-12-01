/**
 * Ściąga 14.10: wzory słowne, symbole, PL–EN, Python (uruchomiony; wydruki z podanych ziaren) i SQL (BigQuery). Bez C#.
 */
import type { Sheet } from '../../engine/types';

const PY_HASH = `import hashlib


def grupa(mecz: int, sol: str = 'bron_v2') -> int:
    skrot = int(hashlib.md5(f'{sol}{mecz}'.encode()).hexdigest(), 16)
    return skrot % 2


print([grupa(m) for m in range(10)])
print(sum(grupa(m) for m in range(10_000)))
# wydruk: [0, 1, 1, 1, 1, 0, 0, 0, 0, 0] i 5033`;

const PY_MATCH = `import hashlib

import numpy as np
import pandas as pd
from scipy import stats


def grupa(mecz: int, sol: str = 'bron_v2') -> int:
    return int(hashlib.md5(f'{sol}{mecz}'.encode()).hexdigest(), 16) % 2


rng = np.random.default_rng(10)
mecze, w_meczu = 400, 8
df = pd.DataFrame({'mecz': np.repeat(np.arange(mecze), w_meczu)})
df['grupa'] = df.mecz.map(grupa)                      # 1 = karabin, cały mecz
poziom = rng.normal(0, 3, mecze)[df.mecz]             # wspólny poziom meczu
df['wynik'] = poziom + 2 * df.grupa - 1.5 * df.grupa + rng.normal(0, 5, len(df))

m = df.groupby(['mecz', 'grupa']).wynik.mean().reset_index()   # jedna liczba na mecz
z, bez = m[m.grupa == 1].wynik, m[m.grupa == 0].wynik
test = stats.ttest_ind(z, bez, equal_var=False)
print(round(z.mean() - bez.mean(), 2), round(test.pvalue, 4), len(z), len(bez))
# wydruk: 0.32 0.3591 192 208`;

const PY_REG = `import numpy as np

rng = np.random.default_rng(10)
mecze, druzyna = 400, 4
n = mecze * 2 * druzyna
mecz = np.repeat(np.arange(mecze), 2 * druzyna)
ma_zmiane = rng.integers(0, 2, n)                                 # losowanie graczy
w_druzynach = ma_zmiane.reshape(mecze, 2, druzyna).mean(axis=2)   # udział ze zmianą w każdej drużynie
udzial_rywali = np.repeat(w_druzynach[:, ::-1].ravel(), druzyna)  # to samo, ale drużyny zamienione miejscami
wynik = rng.normal(0, 3, mecze)[mecz] + 2 * ma_zmiane - 1.5 * udzial_rywali + rng.normal(0, 5, n)

X = np.c_[np.ones(n), ma_zmiane, udzial_rywali]
b = np.linalg.lstsq(X, wynik, rcond=None)[0]
print(np.round(b[1:], 2))   # efekt bezpośredni, efekt przelewający się
# wydruk: [ 1.98 -1.43]`;

const SQL_HASH = `SELECT
  mecz,
  MOD(ABS(FARM_FINGERPRINT(CONCAT('bron_v2', CAST(mecz AS STRING)))), 2) AS grupa
FROM \`projekt.stacja.wyniki\`
GROUP BY mecz;`;

const SQL_MATCH = `WITH m AS (
  SELECT mecz, grupa, AVG(wynik) AS w
  FROM \`projekt.stacja.wyniki\`
  GROUP BY mecz, grupa
)
SELECT
  grupa,
  AVG(w) AS srednia,
  STDDEV_SAMP(w) / SQRT(COUNT(*)) AS blad,
  COUNT(*) AS mecze
FROM m
GROUP BY grupa;`;

const SQL_SHARE = `-- ma_karabin: INT64 0/1; druzyna: 1 albo 2
SELECT
  mecz, uzytkownik, druzyna, ma_karabin, wynik,
  SAFE_DIVIDE(
    SUM(ma_karabin) OVER (PARTITION BY mecz) - SUM(ma_karabin) OVER (PARTITION BY mecz, druzyna),
    COUNT(*) OVER (PARTITION BY mecz) - COUNT(*) OVER (PARTITION BY mecz, druzyna)
  ) AS udzial_rywali_z_karabinem
FROM \`projekt.stacja.wyniki\`;`;

export const sheet: Sheet = {
  words: [
    { name: 'wynik gracza', formula: 'poziom meczu + efekt bezpośredni × [ma zmianę] + efekt przelewający się × udział rywali ze zmianą + szum', note: '[ma zmianę] to 1, gdy gracz ma zmianę, i 0, gdy jej nie ma.' },
    { name: 'efekt całkowity (wszyscy kontra nikt)', formula: 'efekt bezpośredni + efekt przelewający się × 1', note: 'Przy wdrożeniu wszystkim udział rywali ze zmianą wynosi 1.' },
    { name: 'różnica w teście po graczach', formula: 'efekt bezpośredni, gdy udział rywali ze zmianą jest średnio taki sam w obu grupach', note: 'Przy losowaniu meczów gracz ze zmianą gra tylko przeciw graczom ze zmianą, więc różnica mierzy efekt całkowity.' },
    { name: 'efekt schematu', formula: '(błąd grupowy / błąd naiwny)²' },
    { name: 'przedział grupowy', formula: 'różnica ± mnożnik przedziału × błąd grupowy', note: 'Mnożnik rośnie, gdy jednostek losowania jest mało (jak przy kilkunastu serwerach).' },
  ],
  symbols: [
    { tex: 'Y_i = \\mu + \\tau_D Z_i + \\tau_S \\bar Z_{-i} + \\varepsilon_i', words: 'wynik gracza i = poziom + efekt bezpośredni × [ma zmianę] + efekt przelewający się × udział rywali ze zmianą + szum' },
    { tex: '\\tau_D + \\tau_S', words: 'efekt całkowity: efekt bezpośredni plus efekt przelewający się' },
    { tex: '\\bar Z_{-i}', words: 'udział rywali gracza i, którzy mają zmianę' },
  ],
  english: [
    { pl: 'interferencja', en: 'interference (naruszenie założenia SUTVA)' },
    { pl: 'efekt bezpośredni', en: 'direct effect' },
    { pl: 'efekt przelewający się', en: 'spillover effect' },
    { pl: 'losowanie całych grup', en: 'cluster randomization' },
    { pl: 'efekt sieciowy', en: 'network effect' },
    { pl: 'efekt schematu', en: 'design effect' },
    { pl: 'błąd standardowy grupowy', en: 'cluster-robust standard error' },
  ],
  python: [
    { title: 'Przydział meczów przez skrót', code: PY_HASH, note: 'Pierwszy wydruk to grupy dziesięciu kolejnych meczów, drugi to liczba meczów w grupie 1 wśród dziesięciu tysięcy. Ten sam mecz zawsze trafia do tej samej grupy, a inna sól daje inny podział.' },
    { title: 'Analiza po meczach (Welch na średnich meczów)', code: PY_MATCH, note: 'Wydruk: różnica średnich meczów, wartość p i liczba meczów w obu grupach. Jednostką jest mecz, a nie gracz. Dane pochodzą z symulacji z jednego ziarna, więc wynik jest jednym losowaniem.' },
    { title: 'Przelew przy losowaniu graczy: regresja na udział rywali', code: PY_REG, note: 'Wydruk: efekt bezpośredni i efekt przelewający się z jednego losowania graczy. Przelew jest szacowany z dużym błędem, więc potrzeba dużo meczów.' },
  ],
  sql: [
    { title: 'Przydział meczów przez skrót', code: SQL_HASH, note: 'Sól `bron_v2` ustaw osobno dla każdego testu.' },
    { title: 'Analiza po meczach: średnia, błąd i liczba meczów w grupie', code: SQL_MATCH },
    { title: 'Udział rywali z karabinem w meczu', code: SQL_SHARE, note: 'Kolumnę udzial_rywali_z_karabinem dodaj do regresji obok własnego karabinu.' },
  ],
  links: [
    { label: 'Świat, którego nie widać', lessonId: '11.2' },
    { label: 'Dlaczego losowanie działa', lessonId: '11.3' },
    { label: 'Próbkowanie grupowe i wielostopniowe', lessonId: '5.8' },
    { label: 'Modele wielopoziomowe', lessonId: '9.11' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
    { label: 'Jak wdrażać, żeby dało się wnioskować', lessonId: '11.15' },
    { label: 'Eksperyment A/B od początku do końca', lessonId: '14.18' },
  ],
};

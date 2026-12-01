import { fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { D_MAX, D_SE, P6, P6_MAX, P6_SE, P6_WINNER, T3, T3_MAX } from './model';

const M20 = fmtFixed(P6_MAX, D_MAX), SE = fmtFixed(P6_SE, D_SE), BONUS = fmtFixed(P6_MAX * P6_SE, 3);

const PY_SPLIT = `import numpy as np
import pandas as pd

rng = np.random.default_rng(7)
# tabela gracz × tydzień: 1 500 graczy po 4 wiersze
df = pd.DataFrame({'gracz': np.repeat(np.arange(1500), 4),
                   'dzien_odciecia': np.repeat(pd.to_datetime('2026-09-01')
                       + pd.to_timedelta(rng.integers(0, 70, 1500), unit='D'), 4)})

# podział po graczach: każdy gracz w całości po jednej stronie
gracze = rng.permutation(df.gracz.unique())
test = df.gracz.isin(gracze[:300])
print(test.mean(), df[test].gracz.nunique())
# to samo z scikit-learn: GroupKFold(n_splits=5).split(X, y, groups=df.gracz)

# podział po czasie: nauka na wcześniejszych, test na późniejszych
ucz = df[df.dzien_odciecia < '2026-10-01']
tst = df[df.dzien_odciecia >= '2026-10-01']
print(len(set(ucz.gracz) & set(tst.gracz)))`;

const PY_STD = `import numpy as np

rng = np.random.default_rng(7)
X = rng.lognormal(3, 0.3, size=(1000, 2))   # np. minuty sesji i Areny
ucz, tst = X[:800], X[800:]

# standaryzacja: średnia i odchylenie TYLKO z danych uczących
mu, sd = ucz.mean(0), ucz.std(0)
Z_ucz = (ucz - mu) / sd
Z_tst = (tst - mu) / sd                      # test przekształcamy liczbami z nauki
print(Z_ucz.mean(0).round(3) + 0.0, Z_tst.mean(0).round(2))`;

const PY_WINNER = `import numpy as np
from scipy import integrate, stats

def srednie_maksimum(n):
    # całka z x × n × gęstość(x) × dystrybuanta(x)^(n − 1)
    f = lambda x: x * n * stats.norm.pdf(x) * stats.norm.cdf(x) ** (n - 1)
    return integrate.quad(f, -10, 10)[0]

def blad_auc(auc, n1, n0):                  # wzór Hanleya–McNeila
    q1, q2 = auc / (2 - auc), 2 * auc**2 / (1 + auc)
    return np.sqrt((auc * (1 - auc) + (n1 - 1) * (q1 - auc**2)
                    + (n0 - 1) * (q2 - auc**2)) / (n1 * n0))

se = blad_auc(0.70, 330, 670)
m = srednie_maksimum(20)
print(round(m, 2), round(se, 3), round(0.70 + m * se, 3))`;

const SQL_CUTOFF = `-- cechy na dzień odcięcia: każda kolumna tylko z danych sprzed @odciecie
WITH emaile AS (
  SELECT uzytkownik, COUNT(*) AS liczba_emaili
  FROM \`projekt.stacja.emaile\`
  WHERE wyslano_o < @odciecie   -- tabela dołączana też ma warunek daty
  GROUP BY uzytkownik
)
SELECT s.uzytkownik,
  AVG(s.dlugosc_min) AS sesja_min_30d,
  IFNULL(ANY_VALUE(e.liczba_emaili), 0) > 0 AS dostal_email
FROM \`projekt.stacja.sesje\` AS s
LEFT JOIN emaile AS e USING (uzytkownik)
WHERE s.czas_startu < @odciecie
  AND s.czas_startu >= TIMESTAMP_SUB(@odciecie, INTERVAL 30 DAY)
GROUP BY s.uzytkownik;`;

const SQL_GROUPS = `-- podział po graczach: skrót identyfikatora, ten sam gracz zawsze po tej samej stronie
SELECT *,
  MOD(ABS(FARM_FINGERPRINT(CAST(uzytkownik AS STRING))), 10) >= 8 AS czy_test
FROM \`projekt.stacja.cechy_tygodniowe\`;

-- BigQuery ML: własny podział zamiast losowego po wierszach
CREATE OR REPLACE MODEL \`projekt.stacja.odejscia\`
OPTIONS (model_type = 'logistic_reg', input_label_cols = ['odszedl'],
         data_split_method = 'CUSTOM', data_split_col = 'czy_test') AS
SELECT * EXCEPT (uzytkownik) FROM \`projekt.stacja.cechy_z_podzialem\`;`;

export const sheet: Sheet = {
  words: [
    { name: 'cecha dozwolona', formula: 'cecha, której okno kończy się przed chwilą decyzji', note: 'Pytanie kontrolne: „czy w chwili decyzji ta liczba już istnieje?”. Wynik (odejście) może sięgać w przyszłość — cechy nie.' },
    { name: 'dobry podział', formula: 'żadna jednostka, o którą pyta wdrożenie (gracz, konto, mapa), nie jest po obu stronach' },
    { name: 'przewaga zwycięzcy z N wariantów', formula: 'średnie maksimum z N losowań z dzwonu × błąd standardowy wyniku na teście', note: `Dla N = ${fmtInt(P6.variants)}: ${M20} × ${SE} = ${BONUS} (AUC ${fmtFixed(P6.auc, 2)}, test ${fmtInt(P6.testSize)} graczy, ${fmtInt(P6.leavers)} odchodzi). Dokładne przy niezależnych wynikach wariantów; gdy wszystkie ocenia ten sam zbiór testowy, wyniki są powiązane i to górne oszacowanie (przewaga = średnie maksimum × błąd standardowy × pierwiastek z (1 − korelacja wyników)).` },
    { name: 'sprawdzian uczciwej oceny', formula: 'wynik na teście ≈ wynik po wdrożeniu', note: 'Duża różnica to sygnał, że coś przecieka. Wynik wyraźnie powyżej AUC prawdziwej szansy — też.' },
  ],
  symbols: [
    { tex: '\\mathbb{E}\\left[\\max_{i \\le N} Z_i\\right]', words: `średnie maksimum z N losowań ze standardowego dzwonu (N = ${fmtInt(P6.variants)} → ${M20}; N = ${fmtInt(T3.variants)} → ${fmtFixed(T3_MAX, D_MAX)})` },
    { tex: '\\mathrm{SE}(\\mathrm{AUC})', words: 'błąd standardowy AUC: typowy rozrzut wyniku AUC między różnymi zbiorami testowymi' },
  ],
  english: [
    { pl: 'przeciek danych', en: 'data leakage (target leakage)' },
    { pl: 'cecha z przyszłości', en: 'look-ahead feature' },
    { pl: 'podział po graczach', en: 'grouped split (GroupKFold)' },
    { pl: 'podział po czasie', en: 'temporal split (time-series split, backtesting)' },
    { pl: 'dane walidacyjne', en: 'validation set' },
    { pl: 'dane testowe', en: 'test set (holdout)' },
    { pl: 'dzień odcięcia', en: 'cutoff date' },
  ],
  python: [
    { title: 'Podział po graczach i po czasie', code: PY_SPLIT, note: 'Wydruk: udział testu 0,2 i 300 graczy w teście, potem 0 wspólnych graczy, czyli żaden gracz nie jest po obu stronach. Gdy warianty dobiera się walidacją krzyżową, a cały ten dobór ocenia się drugą, zewnętrzną walidacją krzyżową, mówi się o walidacji zagnieżdżonej (nested CV).' },
    { title: 'Standaryzacja liczona tylko na danych uczących', code: PY_STD, note: 'Wydruk: średnie nauki po przekształceniu 0 i 0, średnie testu ok. −0,04 i 0,06 — bliskie zera, ale nie zerowe, bo test nie wpłynął na przekształcenie.' },
    { title: 'Ile zyskuje zwycięzca z 20 wariantów', code: PY_WINNER, note: `Wydruk: ${M20}, ${SE} i ${fmtFixed(P6_WINNER, 3)}.` },
  ],
  sql: [
    { title: 'Cechy na dzień odcięcia', code: SQL_CUTOFF, note: 'Warunek daty stoi przy każdej tabeli, także dołączanej (tu e-maile): e-mail wysłany przed odcięciem jest uczciwą cechą, wysłany po — przeciekiem. E-maile liczymy w osobnym podzapytaniu, żeby złączenie nie powielało sesji. @odciecie to parametr zapytania typu TIMESTAMP.' },
    { title: 'Podział po graczach i BigQuery ML', code: SQL_GROUPS, note: 'Skrót identyfikatora daje stały podział: ok. 20% graczy w teście, każdy w całości. Kolumnę czy_test można też zbudować po czasie (np. późniejsze dni odcięcia). W BigQuery ML wiersze z czy_test = TRUE trafiają do oceny.' },
  ],
  links: [
    { label: 'Przeuczenie i walidacja krzyżowa', lessonId: '9.13' },
    { label: 'Krzywa ROC i AUC', lessonId: '14.12' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
    { label: 'Bootstrap dla danych zależnych', lessonId: '6.9' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Higiena okien czasowych', lessonId: '10.8' },
    { label: 'Przewidywanie odejścia gracza', lessonId: '14.11' },
    { label: 'Drzewa decyzyjne i lasy', lessonId: '14.15' },
  ],
};

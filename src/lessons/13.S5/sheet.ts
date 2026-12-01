/** Lekcja 13.S5 — ściąga: wzory słowne, kolejność studium, Python (pandas) i SQL (BigQuery). */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CAROUSEL, STEP_A, apparent, maxFaithfulStep, nearestMultiple, sampleRate } from './model';

const FA = apparent(CAROUSEL, STEP_A);

const PY_STEP = `import numpy as np
import pandas as pd

rng = np.random.default_rng(7)
czas = np.arange(0, 600.001, 0.5)                    # zapis co 0,5 s przez 10 minut
kierunek = np.cumsum(rng.normal(0, 0.6, czas.size))  # kierunek marszu skręca
krok_m = np.where(rng.random(czas.size) < 0.25, 0.0, 1.4 * 0.5)  # co czwarty zapis: postój
df = pd.DataFrame({'czas': czas,
                   'x': np.cumsum(krok_m * np.cos(kierunek)),
                   'z': np.cumsum(krok_m * np.sin(kierunek))})

def droga(t):
    return np.hypot(t.x.diff(), t.z.diff()).sum()

co_2s = df[(df.czas * 1000).round().astype(int) % 2000 == 0]   # co czwarty zapis = krok 2 s
print(len(df), len(co_2s))
print(round(droga(df), 1), round(droga(co_2s), 1), round(droga(co_2s) / droga(df), 3))

f, fs = 0.9, 1 / 2                    # karuzela 0,9 obr/s, zapis co 2 s
print(round(f - round(f / fs) * fs, 2))`;

const PY_COMMON = `import numpy as np
import pandas as pd

rng = np.random.default_rng(18)

def sesja(sesja_id, build, szansa_postoju, krok_zapisu):
    czas = np.arange(0, 600.001, 0.5)
    kierunek = np.cumsum(rng.normal(0, 0.6, czas.size))
    krok_m = np.where(rng.random(czas.size) < szansa_postoju, 0.0, rng.normal(1.4, 0.1) * 0.5)
    t = pd.DataFrame({'sesja_id': sesja_id, 'build': build, 'czas': czas,
                      'x': np.cumsum(krok_m * np.cos(kierunek)), 'z': np.cumsum(krok_m * np.sin(kierunek))})
    return t[(t.czas * 1000).round().astype(int) % int(krok_zapisu * 1000) == 0]   # co tyle zapisuje build

probki = pd.concat([sesja(i, '1.7', 0.30, 0.5) for i in range(200)] +
                   [sesja(1000 + i, '1.8', 0.26, 2.0) for i in range(200)], ignore_index=True)

def drogi(p):
    p = p.sort_values(['sesja_id', 'czas'])
    odc = np.hypot(p.groupby('sesja_id').x.diff(), p.groupby('sesja_id').z.diff())
    return odc.groupby([p.build, p.sesja_id]).sum().groupby('build').agg(['mean', 'std', 'count'])

panel = drogi(probki)
wspolny = drogi(probki[(probki.czas * 1000).round().astype(int) % 2000 == 0])   # oba buildy co 2 s
print(panel['mean'].round(1).to_dict(), wspolny['mean'].round(1).to_dict())
print(round(100 * (panel.loc['1.8', 'mean'] / panel.loc['1.7', 'mean'] - 1), 1),
      round(100 * (wspolny.loc['1.8', 'mean'] / wspolny.loc['1.7', 'mean'] - 1), 1))
roznica = wspolny.loc['1.8', 'mean'] - wspolny.loc['1.7', 'mean']
blad = np.sqrt((wspolny['std'] ** 2 / wspolny['count']).sum())
print(round(roznica / blad, 1))`;

const SQL_COMMON = `-- Droga w sesji przy wspólnym kroku 2 s (build 1.7 zapisywał co 0,5 s, build 1.8 co 2 s)
WITH probki AS (
  SELECT p.sesja_id, s.build, p.czas, p.x, p.z,
         TIMESTAMP_DIFF(p.czas, s.czas_startu, MILLISECOND) AS ms_od_startu
  FROM \`projekt.stacja.probki_pozycji\` AS p
  JOIN \`projekt.stacja.sesje\` AS s USING (sesja_id)
  WHERE s.build IN ('1.7', '1.8')
),
co_2s AS (
  SELECT * FROM probki
  WHERE MOD(CAST(ROUND(ms_od_startu / 500) AS INT64), 4) = 0   -- co czwarty zapis 0,5 s = krok 2 s
),
odcinki AS (            -- najpierw LAG w podzapytaniu: BigQuery nie zagnieżdża funkcji okna w SUM
  SELECT sesja_id, build,
         SQRT(POW(x - LAG(x) OVER w, 2) + POW(z - LAG(z) OVER w, 2)) AS dl_m
  FROM co_2s
  WINDOW w AS (PARTITION BY sesja_id ORDER BY czas)
),
drogi AS (
  SELECT sesja_id, build, SUM(dl_m) AS droga_m   -- SUM pomija pusty pierwszy odcinek
  FROM odcinki
  GROUP BY sesja_id, build
)
SELECT build,
       COUNT(*) AS liczba_sesji,
       AVG(droga_m) AS srednia_droga_m,
       STDDEV_SAMP(droga_m) AS rozrzut_m,
       STDDEV_SAMP(droga_m) / SQRT(COUNT(*)) AS blad_sredniej_m
FROM drogi
GROUP BY build;`;

const SQL_PLACEBO = `-- Metryki, które nie powinny drgnąć przy zmianie kroku zapisu
SELECT build,
       COUNT(DISTINCT sesja_id) AS liczba_sesji,
       AVG(dlugosc_min) AS srednia_dlugosc_min
FROM \`projekt.stacja.sesje\`
WHERE build IN ('1.7', '1.8')
GROUP BY build;`;

export const sheet: Sheet = {
  words: [
    { name: 'droga z zapisu', formula: 'suma odległości między kolejnymi zapisami pozycji (nigdy więcej niż prawdziwa droga)' },
    { name: 'ile zjada krok', formula: 'droga przy rzadszym kroku / droga przy gęstszym kroku − 1, liczone na tych samych sesjach' },
    { name: 'porównanie trasy między buildami', formula: 'obie trasy przepróbkowane do wspólnego, rzadszego kroku, potem nowa / stara − 1' },
    { name: 'błąd standardowy różnicy', formula: 'odchylenie standardowe drogi między sesjami × pierwiastek z (2 / liczba sesji w buildzie)', note: 'Jednostką jest sesja, nie pojedynczy zapis.' },
    { name: 'pozorna częstotliwość', formula: 'prawdziwa − (najbliższa liczba całkowita do: prawdziwa / częstość zapisu) × częstość zapisu', note: `Karuzela: ${fmtNum(CAROUSEL)} / ${fmtNum(sampleRate(STEP_A))} = ${fmtNum(CAROUSEL / sampleRate(STEP_A))} → najbliżej ${fmtInt(nearestMultiple(CAROUSEL, STEP_A))}; ${fmtNum(CAROUSEL)} − ${fmtInt(nearestMultiple(CAROUSEL, STEP_A))} × ${fmtNum(sampleRate(STEP_A))} = ${fmtNum(FA)} obr/s, czyli ${FA < 0 ? 'w lewo' : 'w prawo'}.` },
    { name: 'wierny zapis', formula: 'więcej niż 2 × najszybszy obrót lub rytm zapisów na sekundę', note: `Dla ${fmtNum(CAROUSEL)} obr/s: krok krótszy niż 1 / ${fmtNum(2 * CAROUSEL)} = ${fmtFixed(maxFaithfulStep(CAROUSEL), 2)} s.` },
    { name: 'kolejność studium', formula: 'dziennik zmian pomiaru → metryki, które nie powinny drgnąć → ile zjada zapis → wspólny krok → czy mnożnik jest stały → aliasing → wniosek i zalecenia' },
  ],
  symbols: [
    { tex: 'L_{\\Delta} = \\sum_k \\lVert p(t_k + \\Delta) - p(t_k) \\rVert', words: 'droga przy kroku Δ = suma długości odcinków między położeniami p zapisanymi co Δ sekund' },
    { tex: 'f_{poz} = f - \\mathrm{round}(f / f_s)\\, f_s', words: 'pozorna częstotliwość = prawdziwa częstotliwość f minus najbliższa całkowita wielokrotność częstości zapisu f_s' },
  ],
  english: [
    { pl: 'krok zapisu', en: 'logging interval' },
    { pl: 'przepróbkowanie do wspólnego kroku', en: 'resampling to a common step' },
    { pl: 'ścinanie zakrętów', en: 'corner cutting' },
    { pl: 'aliasing', en: 'aliasing' },
    { pl: 'okres podwójnego zapisu', en: 'parallel logging period' },
    { pl: 'zmiana pomiaru', en: 'instrumentation change' },
  ],
  python: [
    { title: 'Ile drogi zjada krok 2 s i pozorna prędkość karuzeli', code: PY_STEP, note: 'Wydruk: `1201 301`, potem `642.6 585.5 0.911`, potem `-0.1`.' },
    { title: 'Panel kontra wspólny krok (200 sesji na build)', code: PY_COMMON, note: "Wydruk: `{'1.7': 592.0, '1.8': 560.5} {'1.7': 538.4, '1.8': 560.5}`, potem `-5.3 4.1`, potem `5.3` — panel pokazuje spadek, wspólny krok wzrost." },
  ],
  sql: [
    { title: 'Droga w sesji przy wspólnym kroku 2 s', code: SQL_COMMON, note: 'Build 1.8 zapisywał co 2 s, więc filtr zostawia mu wszystkie zapisy; buildowi 1.7 — co czwarty.' },
    { title: 'Sprawdzian: liczba i długość sesji', code: SQL_PLACEBO },
  ],
  links: [
    { label: 'Próbkowanie adaptacyjne', lessonId: '5.11' },
    { label: 'Próbkowanie w czasie: częstość i aliasing', lessonId: '5.13' },
    { label: 'Trajektoria z próbek', lessonId: '5.14' },
    { label: 'Co klatkę czy co czas', lessonId: '5.15' },
    { label: 'Testy równoważności i „nie gorzej niż”', lessonId: '7.12' },
    { label: 'Lista zagrożeń porównania przed/po', lessonId: '11.4' },
    { label: 'Sprawdziany wiarygodności', lessonId: '11.14' },
    { label: 'Trajektorie', lessonId: '12.5' },
    { label: 'Raportowanie', lessonId: '13.3' },
    { label: 'Katalog typowych błędów', lessonId: '13.4' },
  ],
};

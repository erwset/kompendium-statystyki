import { fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ADOPTION, FAMILIES, LEVEL_MS, OUTAGE_DAYS, OUTAGE_MS, SHARES, STEP7_EFFECT, SWITCH_NAME, TREND_RATE, WINDOW, sharesAfter, STRONG_AFTER, FRAME_MS } from './model';

const after = sharesAfter(STRONG_AFTER);
const dShares = after.map((s, h) => s - SHARES[h]);
const compShift = dShares.reduce((a, d, h) => a + d * FRAME_MS[h], 0);
const compText = dShares.map((d, h) => `${h === 0 ? fmtFixed(d, 2) : `${d < 0 ? '−' : '+'} ${fmtFixed(Math.abs(d), 2)}`} × ${fmtInt(FRAME_MS[h])}`).join(' ');

const PY_SHIFTS = `import numpy as np

# przesunięcia wyniku przed/po przy zerowym prawdziwym efekcie (okna 14 + 14 dni)
dni = np.arange(-14, 14)
przed, po = dni < 0, dni >= 0
trend = -0.03 * dni                                     # ms na dzień
sklad = np.where(po, 0.10 * 25 + 0.35 * 20 + 0.55 * 16 - 20.05, 0)
pomiar = np.where(po, (16 + 24) / 2 - 2 / (1 / 16 + 1 / 24), 0)
for nazwa, s in [('trend', trend), ('skład', sklad), ('pomiar', pomiar)]:
    print(nazwa, round(s[po].mean() - s[przed].mean(), 2))
razem = trend + sklad + pomiar
print('razem', round(razem[po].mean() - razem[przed].mean(), 2))`;

const PY_COMPOSITION = `import numpy as np
import pandas as pd

rng = np.random.default_rng(7)
n = 1000                                                # sesji w każdym okresie
udzialy = {'przed': [0.25, 0.45, 0.30], 'po': [0.10, 0.35, 0.55]}
df = pd.DataFrame({
    'okres': np.repeat(['przed', 'po'], n),
    'klasa_sprzetu': np.concatenate([rng.choice(3, n, p=udzialy[o]) for o in ['przed', 'po']]),  # 0 słaby, 1 średni, 2 mocny
})
print(pd.crosstab(df.okres, df.klasa_sprzetu, normalize='index').round(3))`;

const PY_BY_DAY = `import numpy as np
import pandas as pd

rng = np.random.default_rng(7)
dzien = np.repeat(np.arange(14), 200)                   # 200 sesji dziennie po wdrożeniu
czas = 15.2 + 3 * 0.8 ** dzien + rng.normal(0, 4, dzien.size)
df = pd.DataFrame({'okres': 'po', 'dzien_od_wdrozenia': dzien, 'czas': czas})
print(df[df.okres == 'po'].groupby('dzien_od_wdrozenia').czas.mean().round(1).head(7))`;

const PY_ADOPTION = `import numpy as np
import pandas as pd

rng = np.random.default_rng(7)
n = 1000                                                # sesji w każdym okresie
po = np.repeat([False, True], n)
df = pd.DataFrame({
    'sesja_id': np.arange(2 * n),
    'okres': np.where(po, 'po', 'przed'),
    'dzien': np.tile(np.arange(10), 2 * n // 10),
    'build': np.where(po & (rng.random(2 * n) < 0.6), '1.6', '1.5'),
    'awaria': rng.random(2 * n) < np.where(po, 0.13, 0.03),
})
# odsetek przyjęcia: część sesji z nowym buildem, dzień po dniu
print(df[df.okres == 'po'].groupby('dzien').build.apply(lambda b: (b == '1.6').mean()).round(2).head(3))
# przeżywalność: liczba sesji i odsetek awarii przed/po
print(df.groupby('okres').agg(sesje=('sesja_id', 'nunique'), awarie=('awaria', 'mean')))`;

const WHERE = `WHERE strefa = 'arena' AND dzien BETWEEN DATE '2026-02-23' AND DATE '2026-03-22'`;
const OKRES = `IF(dzien >= DATE '2026-03-09', 'po', 'przed')`;

const SQL_COMPOSITION = `-- skład sprzętu w oknach 14 + 14 dni; build 1.6 od poniedziałku 2026-03-09
WITH s AS (
  SELECT ${OKRES} AS okres,
    klasa_sprzetu  -- 0 słaby, 1 średni, 2 mocny
  FROM \`projekt.stacja.sesje\`
  ${WHERE}
)
SELECT okres, klasa_sprzetu,
  COUNT(*) / SUM(COUNT(*)) OVER (PARTITION BY okres) AS udzial
FROM s
GROUP BY okres, klasa_sprzetu
ORDER BY okres, klasa_sprzetu;`;

const SQL_ADOPTION = `-- odsetek sesji z nowym buildem, dzień po dniu w oknie po
SELECT dzien, COUNTIF(build = '1.6') / COUNT(*) AS przyjecie
FROM \`projekt.stacja.sesje\`
WHERE strefa = 'arena' AND dzien BETWEEN DATE '2026-03-09' AND DATE '2026-03-22'
GROUP BY dzien
ORDER BY dzien;`;

const SQL_NEW = `-- nowi gracze (pierwsza sesja w Stacji) kontra weterani, przed i po
WITH pierwsza AS (
  SELECT uzytkownik, MIN(dzien) AS pierwszy_dzien
  FROM \`projekt.stacja.sesje\`
  GROUP BY uzytkownik
)
SELECT IF(s.dzien >= DATE '2026-03-09', 'po', 'przed') AS okres,
  s.dzien = p.pierwszy_dzien AS nowy_gracz,
  AVG(s.dlugosc_min) AS sredni_pobyt_min,
  COUNT(DISTINCT s.sesja_id) AS sesje
FROM \`projekt.stacja.sesje\` AS s
JOIN pierwsza AS p USING (uzytkownik)
WHERE s.strefa = 'arena' AND s.dzien BETWEEN DATE '2026-02-23' AND DATE '2026-03-22'
GROUP BY okres, nowy_gracz
ORDER BY okres, nowy_gracz;`;

const SQL_SURVIVAL = `-- przeżywalność: ile sesji, ile awarii i ile słabego sprzętu przed/po
SELECT ${OKRES} AS okres,
  COUNT(DISTINCT sesja_id) AS sesje,
  AVG(IF(awaria, 1, 0)) AS odsetek_awarii,
  COUNTIF(klasa_sprzetu = 0) / COUNT(*) AS udzial_slabego
FROM \`projekt.stacja.sesje\`
${WHERE}
GROUP BY okres;`;

export const sheet: Sheet = {
  words: [
    { name: 'wynik przed/po', formula: 'prawdziwy efekt + suma przesunięć od zagrożeń + szum' },
    { name: 'przesunięcie trendu', formula: 'tempo zmiany × odstęp środków okien', note: `${fmtFixed(TREND_RATE, 2)} × ${fmtInt(WINDOW)} = ${fmtSigned(TREND_RATE * WINDOW, 2)} ms` },
    { name: 'przesunięcie składu', formula: 'suma po grupach (zmiana udziału × średnia grupy)', note: `${compText} = ${fmtSigned(compShift, 2)} ms (wobec ${fmtFixed(LEVEL_MS, 2)} ms przed; dokładniej: lekcja 11.12)` },
    { name: 'przesunięcie od złego okresu', formula: '−(nadwyżka × dni złego okresu / dni okna przed)', note: `${fmtNum(OUTAGE_MS, 1)} × ${fmtInt(OUTAGE_DAYS)} / ${fmtInt(WINDOW)} = ${fmtFixed((OUTAGE_MS * OUTAGE_DAYS) / WINDOW, 2)} ms, więc wynik ${fmtSigned((-OUTAGE_MS * OUTAGE_DAYS) / WINDOW, 2)} ms` },
    { name: 'widoczny efekt przy niepełnym przyjęciu', formula: 'odsetek przyjęcia × prawdziwy efekt', note: `${fmtNum(ADOPTION, 1)} × (${fmtNum(STEP7_EFFECT, 1)}) = ${fmtSigned(ADOPTION * STEP7_EFFECT, 2)} ms` },
    { name: 'oczekiwany wynik najgorszych w następnym pomiarze', formula: 'środek + rzetelność × (pierwszy wynik − środek)', note: 'regresja do średniej, lekcja 9.7' },
    { name: 'rodziny zagrożeń', formula: FAMILIES.map((f) => `${f.name} (${f.members.map((id) => SWITCH_NAME[id]).join(', ')})`).join(' · ') },
  ],
  symbols: [
    { tex: '\\hat\\Delta = \\tau + \\sum_k b_k + \\varepsilon', words: 'wynik przed/po = prawdziwy efekt + suma przesunięć od zagrożeń + szum' },
  ],
  english: [
    { pl: 'zagrożenie porównania przed/po', en: 'threat to (internal) validity' },
    { pl: 'trend', en: 'history / maturation trend' },
    { pl: 'zdarzenie współbieżne', en: 'concurrent event (history threat)' },
    { pl: 'regresja do średniej', en: 'regression to the mean' },
    { pl: 'zmiana składu', en: 'composition change' },
    { pl: 'zmiana pomiaru', en: 'instrumentation change' },
    { pl: 'efekt nowości', en: 'novelty effect' },
    { pl: 'efekt uczenia się', en: 'learning effect (maturation)' },
    { pl: 'niepełne przyjęcie', en: 'incomplete adoption (non-compliance, dilution)' },
    { pl: 'przeżywalność', en: 'survivorship bias' },
  ],
  python: [
    { title: 'Przesunięcia od trzech zagrożeń (bez szumu)', code: PY_SHIFTS, note: 'Wydruk: `trend -0.42`, `skład -1.75`, `pomiar 0.8`, `razem -1.37`.' },
    { title: 'Tablica składu przed/po', code: PY_COMPOSITION, note: 'Wydruk (ziarno 7): `po 0.092 0.357 0.551`, `przed 0.257 0.446 0.297` — udziały słabego, średniego i mocnego.' },
    { title: 'Efekt według dnia od wdrożenia', code: PY_BY_DAY, note: 'Wydruk (ziarno 7), dni 0–6: `17.7 17.3 16.4 16.6 16.7 15.9 16.2` — dodatek nowości gaśnie z dniami.' },
    { title: 'Odsetek przyjęcia i awarie przed/po', code: PY_ADOPTION, note: 'Wydruk (ziarno 7): przyjęcie w dniach 0–2 `0.61 0.64 0.55`; awarie `po 0.122`, `przed 0.029` (po 1000 sesji w okresie).' },
  ],
  sql: [
    { title: 'Tablica składu przed/po', code: SQL_COMPOSITION },
    { title: 'Odsetek przyjęcia buildu dzień po dniu', code: SQL_ADOPTION },
    { title: 'Nowi gracze kontra weterani', code: SQL_NEW, note: 'Uczenie się widać tylko u weteranów; nowi gracze dopiero zaczynają.' },
    { title: 'Liczba sesji, awarie i słaby sprzęt przed/po', code: SQL_SURVIVAL, note: 'Mniej sesji słabego sprzętu po wdrożeniu przy większej liczbie awarii to ślad przeżywalności.' },
  ],
  links: [
    { label: 'Efekt składu', lessonId: '1.14' },
    { label: 'Próbkowanie adaptacyjne', lessonId: '5.11' },
    { label: 'Obciążenia doboru', lessonId: '5.12' },
    { label: 'Co klatkę czy co czas', lessonId: '5.15' },
    { label: 'Regresja do średniej', lessonId: '9.7' },
    { label: 'Higiena okien czasowych', lessonId: '10.8' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
    { label: 'Różnica w różnicach', lessonId: '11.8' },
    { label: 'Wyrównywanie składu', lessonId: '11.11' },
    { label: 'Rozkład zmiany metryki', lessonId: '11.12' },
    { label: 'Sprawdziany wiarygodności', lessonId: '11.14' },
    { label: 'Jakość danych', lessonId: '12.11' },
    { label: 'Analiza kohort', lessonId: '14.7' },
    { label: 'Efekt nowości i skutki długoterminowe', lessonId: '14.19' },
  ],
};

/**
 * Lekcja 2.10 — ściąga: wzory słowne, symbole, terminy PL–EN, Python (numpy) i SQL (BigQuery), odnośniki.
 *
 * Python uruchomiony w tej postaci (python 3 + numpy); liczby z rachunku w uwagach liczone w TypeScripcie z tych samych
 * stałych. SQL przejrzany pod składnię BigQuery, nieuruchamiany. Tabela `projekt.stacja.wejscia_strefa` (jeden wiersz
 * na wejście do strefy: `czas`, `uzytkownik`, `strefa`, `zasoby_ms`, `shadery_ms`) to założenie przykładu.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { A, B, DAY_SESSIONS, ENTRIES, EV, K_HALF, PROBS, VALUES, VAR, comboSd, sharedPart } from './model';

const py = (x: number): string => String(x);
const SD_HALF = comboSd(A.sd, B.sd, K_HALF);

export const sheet: Sheet = {
  words: [
    { name: 'wariancja zmiennej losowej', formula: 'suma (szansa × (wartość − wartość oczekiwana)²)', note: `Błędy na sesję z lekcji 2.9: ${fmtNum(VAR, 4)}; odchylenie standardowe to pierwiastek z wariancji, ${fmtFixed(Math.sqrt(VAR), 2)}.` },
    { name: 'średnia sumy', formula: 'suma średnich', note: 'Zawsze — bez względu na to, czy składniki są powiązane.' },
    { name: 'wariancja sumy (składniki niezależne)', formula: 'suma wariancji', note: `Zasoby i shadery: ${fmtInt(A.sd ** 2)} + ${fmtInt(B.sd ** 2)} = ${fmtInt(A.sd ** 2 + B.sd ** 2)}, odchylenie ${fmtNum(comboSd(A.sd, B.sd, 0), 1)} ms.` },
    {
      name: 'wariancja sumy dwóch składników',
      formula: 'wariancja 1 + wariancja 2 + 2 × odchylenie 1 × odchylenie 2 × korelacja',
      note: `Ostatni składnik to wkład wspólny (podwojona kowariancja). Przy korelacji ${fmtNum(K_HALF, 1)}: ${fmtInt(A.sd ** 2 + B.sd ** 2)} + ${fmtNum(sharedPart(A.sd, B.sd, K_HALF), 1)} = ${fmtNum(A.sd ** 2 + B.sd ** 2 + sharedPart(A.sd, B.sd, K_HALF), 1)}, odchylenie ${fmtNum(SD_HALF, 1)} ms.`,
    },
    { name: 'wariancja różnicy dwóch składników', formula: 'wariancja 1 + wariancja 2 − 2 × odchylenie 1 × odchylenie 2 × korelacja', note: 'Dla niezależnych tyle samo co wariancja sumy. Mniejszy rozrzut różnicy daje dopiero dodatnia korelacja (pomiary tych samych sesji).' },
    { name: 'odchylenie sumy n niezależnych jednakowych składników', formula: 'odchylenie jednego × √n', note: `${fmtInt(DAY_SESSIONS)} sesji dziennie: ${fmtFixed(Math.sqrt(VAR), 2)} × √${fmtInt(DAY_SESSIONS)} ≈ ${fmtInt(Math.sqrt(VAR * DAY_SESSIONS))} błędów.` },
  ],
  symbols: [
    { tex: '\\operatorname{Var}(X) = E\\big[(X - E[X])^2\\big]', words: 'wariancja X: oczekiwany kwadrat odległości od wartości oczekiwanej; Var — wariancja, E — wartość oczekiwana' },
    { tex: 'E[X + Y] = E[X] + E[Y]', words: 'wartość oczekiwana sumy = suma wartości oczekiwanych (zawsze)' },
    { tex: '\\operatorname{Var}(X + Y) = \\operatorname{Var}(X) + \\operatorname{Var}(Y) + 2\\operatorname{Cov}(X, Y)', words: 'wariancja sumy = wariancja X + wariancja Y + 2 × kowariancja; Cov — kowariancja' },
    { tex: '\\operatorname{Cov}(X, Y) = \\rho\\,\\sigma_X\\,\\sigma_Y', words: 'kowariancja = korelacja × odchylenie X × odchylenie Y; σ (sigma) — odchylenie standardowe, ρ (ro) — korelacja' },
    { tex: '\\sigma_{X_1 + \\dots + X_n} = \\sigma\\sqrt{n}', words: 'odchylenie sumy n niezależnych jednakowych składników = odchylenie jednego × pierwiastek z n' },
  ],
  english: [
    { pl: 'wariancja zmiennej losowej', en: 'variance of a random variable' },
    { pl: 'odchylenie standardowe', en: 'standard deviation' },
    { pl: 'wariancja sumy', en: 'variance of a sum' },
    { pl: 'kowariancja', en: 'covariance' },
    { pl: 'korelacja', en: 'correlation' },
    { pl: 'składniki niezależne', en: 'independent components' },
  ],
  python: [
    {
      title: 'Wariancja zmiennej z tabeli szans',
      code: `import numpy as np

wartosci = np.array([${VALUES.map(py).join(', ')}])           # błędy w sesji
szanse = np.array([${PROBS.map(py).join(', ')}])
ev = (wartosci * szanse).sum()                       # wartość oczekiwana
war = (szanse * (wartosci - ev) ** 2).sum()          # wariancja
print(f"wartość oczekiwana {ev:.2f}, wariancja {war:.4f}, odchylenie {np.sqrt(war):.4f}")

n = ${py(DAY_SESSIONS)}                                             # sesji dziennie, niezależnych
print(f"dzień: oczekiwanie {n * ev:.0f}, wariancja {n * war:.0f}, odchylenie {np.sqrt(n * war):.1f}")`,
      note: `Wynik: wartość oczekiwana ${fmtFixed(EV, 2)}, wariancja ${fmtFixed(VAR, 4)}, odchylenie ${fmtFixed(Math.sqrt(VAR), 4)}; dzień: oczekiwanie ${fmtInt(DAY_SESSIONS * EV)}, wariancja ${fmtInt(DAY_SESSIONS * VAR)}, odchylenie ${fmtFixed(Math.sqrt(DAY_SESSIONS * VAR), 1)}. (Python pisze kropkę dziesiętną.)`,
    },
    {
      title: 'Dwa składniki ze wspólnym czynnikiem: tożsamość wariancji sumy',
      code: `import numpy as np

rng = np.random.default_rng(7)
n, k = ${py(ENTRIES)}, ${py(K_HALF)}                          # liczba wejść, korelacja etapów
w = rng.standard_normal(n)                   # wspólny czynnik „wolny sprzęt”
z1 = rng.standard_normal(n)                  # własne zakłócenia etapów
z2 = rng.standard_normal(n)
zasoby = ${py(A.mu)} + ${py(A.sd)} * (np.sqrt(k) * w + np.sqrt(1 - k) * z1)
shadery = ${py(B.mu)} + ${py(B.sd)} * (np.sqrt(k) * w + np.sqrt(1 - k) * z2)
suma = zasoby + shadery

lewa = np.var(suma, ddof=1)
prawa = np.var(zasoby, ddof=1) + np.var(shadery, ddof=1) + 2 * np.cov(zasoby, shadery)[0, 1]
print(f"średnia sumy {suma.mean():.1f} ms")
print(f"wariancja sumy {lewa:.2f} = {prawa:.2f}")
print(f"korelacja z danych {np.corrcoef(zasoby, shadery)[0, 1]:.2f}")
print(f"odchylenie sumy {np.sqrt(lewa):.1f} ms, rachunek {np.sqrt(${py(A.sd ** 2)} + ${py(B.sd ** 2)} + 2 * k * ${py(A.sd)} * ${py(B.sd)}):.1f} ms")`,
      note: `Obie strony tożsamości wychodzą równe co do setnych: \`np.cov\` i \`np.var(…, ddof=1)\` dzielą przez n − 1, więc tożsamość zachodzi dokładnie także w danych. Średnia wychodzi blisko ${fmtInt(A.mu + B.mu)} ms, korelacja blisko ${fmtFixed(K_HALF, 2)}, odchylenie blisko rachunku ${fmtFixed(SD_HALF, 1)} ms. Wzór na składniki działa dla k od 0 do 1; dla ujemnego k przy \`w\` w shaderach daj znak minus.`,
    },
  ],
  sql: [
    {
      title: 'Wariancja sumy dwóch etapów i korelacja z logów wejść',
      code: "SELECT\n  COUNT(*) AS wejscia,\n  AVG(zasoby_ms + shadery_ms) AS srednia_sumy,\n  VAR_SAMP(zasoby_ms + shadery_ms) AS wariancja_sumy,\n  VAR_SAMP(zasoby_ms) + VAR_SAMP(shadery_ms)\n    + 2 * COVAR_SAMP(zasoby_ms, shadery_ms) AS wariancja_ze_skladnikow,\n  CORR(zasoby_ms, shadery_ms) AS korelacja,\n  STDDEV_SAMP(zasoby_ms + shadery_ms) AS odchylenie_sumy\nFROM `projekt.stacja.wejscia_strefa`\nWHERE strefa = 'arena'\n  AND zasoby_ms IS NOT NULL\n  AND shadery_ms IS NOT NULL\n  AND DATE(czas) BETWEEN DATE '2026-11-03' AND DATE '2026-11-09';",
      note: '`wariancja_sumy` i `wariancja_ze_skladnikow` wychodzą równe (wszystkie funkcje `_SAMP` dzielą przez n − 1). Warunki `IS NOT NULL` pilnują, żeby każda funkcja liczyła te same wiersze. `korelacja` rozstrzyga, której wersji odpowiedzi użyć.',
    },
    {
      title: 'Czy dzienna liczba błędów mieści się w rozrzucie niezależnych sesji',
      code: "WITH okres AS (\n  SELECT DATE(czas_startu) AS dzien, bledy\n  FROM `projekt.stacja.sesje`\n  WHERE DATE(czas_startu) BETWEEN DATE '2026-10-01' AND DATE '2026-10-30'\n),\njedna_sesja AS (\n  SELECT AVG(bledy) AS srednia, VAR_SAMP(bledy) AS wariancja FROM okres\n),\ndni AS (\n  SELECT dzien, COUNT(*) AS sesje, SUM(bledy) AS bledy FROM okres GROUP BY dzien\n)\nSELECT\n  d.dzien,\n  d.bledy,\n  d.sesje * j.srednia AS oczekiwane,\n  SQRT(d.sesje * j.wariancja) AS odchylenie,\n  SAFE_DIVIDE(d.bledy - d.sesje * j.srednia, SQRT(d.sesje * j.wariancja)) AS ile_odchylen\nFROM dni AS d\nCROSS JOIN jedna_sesja AS j\nORDER BY d.dzien;",
      note: 'Odchylenie dnia liczone z wariancji jednej sesji razy liczba sesji — tak jest tylko przy sesjach niezależnych. Dzień z `ile_odchylen > 3` to sygnał, że coś psuło wiele sesji naraz.',
    },
  ],
  links: [
    { label: 'Wariancja i odchylenie standardowe z danych', lessonId: '1.4' },
    { label: 'Kowariancja i korelacja', lessonId: '1.10' },
    { label: 'Zmienna losowa i wartość oczekiwana', lessonId: '2.9' },
    { label: 'Błąd standardowy: rozrzut średniej', lessonId: '6.2' },
    { label: 'Pary kontra grupy', lessonId: '8.C0' },
    { label: 'Pary i korekta pomiarem sprzed zmiany', lessonId: '11.13' },
  ],
};

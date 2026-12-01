import type { Sheet } from '../../engine/types';

const PY_ERLANG = `import numpy as np

def szansa_czekania(lam, mu, c):
    a = lam / mu                       # obciążenie
    rho = a / c                        # wykorzystanie (musi być < 1)
    B = 1.0
    for k in range(1, c + 1):          # rekurencja Erlanga B
        B = a * B / (k + a * B)
    return B / (1 - rho * (1 - B))

lam, mu = 30, 10                       # na minutę
for c in (4, 5, 6):
    C = szansa_czekania(lam, mu, c)
    p10 = C * np.exp(-(c * mu - lam) * 10 / 60)    # czeka dłużej niż 10 s
    print(c, round(C, 3), round(p10, 4))`;

const PY_DESIGN = `import numpy as np

rng = np.random.default_rng(7)
tempa = 30 * np.exp(0.15 * rng.standard_normal(560) - 0.15 ** 2 / 2)   # 140 dni × 4 godziny

p95 = np.percentile(tempa, 95)
projektowe = int(np.ceil(p95))         # w górę do pełnego gracza na minutę
print(round(p95, 1), projektowe)

def szansa_dluzej(lam, mu, c, t_s):
    a = lam / mu
    B = 1.0
    for k in range(1, c + 1):
        B = a * B / (k + a * B)
    C = B / (1 - a / c * (1 - B))
    return C * np.exp(-(c * mu - lam) * t_s / 60)

c = int(np.floor(projektowe / 10)) + 1   # pierwsza liczba serwerów przy wykorzystaniu poniżej 100%
while szansa_dluzej(projektowe, 10, c, 10) > 0.05:
    c += 1
print(c, round(szansa_dluzej(projektowe, 10, c, 10), 4))`;

const PY_SIM = `import heapq
import numpy as np

rng = np.random.default_rng(4)
lam, mu, c, n = 30, 10, 5, 20000       # napływ i obsługa na minutę
wolne = [0.0] * c                      # chwile zwolnienia serwerów
heapq.heapify(wolne)
t = 0.0
czekanie = np.empty(n)
for i in range(n):
    t += rng.exponential(1 / lam)      # kolejny gracz
    start = max(t, heapq.heappop(wolne))
    czekanie[i] = start - t
    heapq.heappush(wolne, start + rng.exponential(1 / mu))

dluzej = (czekanie[1000:] * 60 > 10).mean()    # bez rozgrzewki
print(round(dluzej, 4))`;

const PY_WALL = `czas_obslugi_s = 6
for u in (0.5, 0.8, 0.9, 0.95):
    print(u, round(czas_obslugi_s * u / (1 - u), 1))   # jeden serwer: czas × u / (1 − u)`;

const SQL_RATE = `-- tempo napływu w godzinach szczytu (19:00–22:59) i tempo projektowe jako percentyl 95
WITH godziny AS (
  SELECT
    DATE(czas, 'Europe/Warsaw') AS dzien,
    EXTRACT(HOUR FROM czas AT TIME ZONE 'Europe/Warsaw') AS godzina,
    COUNT(*) / 60 AS na_minute,
    AVG(TIMESTAMP_DIFF(koniec_obslugi, start_obslugi, MILLISECOND)) / 1000 AS obsluga_s
  FROM \`projekt.stacja.wejscia\`
  WHERE EXTRACT(HOUR FROM czas AT TIME ZONE 'Europe/Warsaw') BETWEEN 19 AND 22
  GROUP BY dzien, godzina
)
SELECT
  APPROX_QUANTILES(na_minute, 100)[OFFSET(95)] AS tempo_projektowe,   -- przybliżony percentyl 95
  AVG(na_minute) AS tempo_srednie,
  AVG(obsluga_s) AS sredni_czas_obslugi_s
FROM godziny;`;

const SQL_WAIT = `-- zmierzone czekanie: odsetek graczy, którzy czekali dłużej niż 10 s
SELECT COUNTIF(TIMESTAMP_DIFF(start_obslugi, czas, MILLISECOND) > 10000) / COUNT(*) AS odsetek_ponad_10_s
FROM \`projekt.stacja.wejscia\`
WHERE EXTRACT(HOUR FROM czas AT TIME ZONE 'Europe/Warsaw') BETWEEN 19 AND 22;`;

export const sheet: Sheet = {
  words: [
    { name: 'obciążenie', formula: 'napływ × czas obsługi', note: 'Napływ w graczach na minutę, czas obsługi w minutach. Wynik to liczba serwerów, które średnio pracują naraz.' },
    { name: 'tempo obsługi', formula: '60 / czas obsługi w sekundach', note: 'Ile wejść na minutę obsłuży jeden serwer wejścia.' },
    { name: 'wykorzystanie', formula: 'obciążenie / liczba serwerów', note: 'Przy 100% i więcej kolejka rośnie bez końca.' },
    { name: 'średnie czekanie przy jednym serwerze', formula: 'czas obsługi × wykorzystanie / (1 − wykorzystanie)' },
    { name: 'średnie czekanie przy c serwerach', formula: 'szansa czekania × czas obsługi / (c × (1 − wykorzystanie))', note: 'Szansę czekania daje wzór Erlanga C (w symbolach i w kodzie).' },
    { name: 'szansa czekania dłużej niż t', formula: 'szansa czekania × e^(−(c × tempo obsługi − napływ) × t)', note: 'Napływ i tempo obsługi na minutę, t w minutach (10 s to 10 / 60 minuty).' },
    { name: 'tempo projektowe', formula: 'percentyl 95 tempa szczytu z historii, zaokrąglony w górę', note: 'Albo górny koniec pasa prognozy ruchu.' },
  ],
  symbols: [
    { tex: '\\lambda', words: 'lambda: napływ, czyli ile graczy na minutę przychodzi' },
    { tex: '\\mu', words: 'mi: tempo obsługi jednego serwera, czyli ile wejść na minutę obsłuży (60 podzielone przez czas obsługi w sekundach)' },
    { tex: 'a = \\lambda / \\mu', words: 'obciążenie: ile serwerów średnio pracuje naraz' },
    { tex: '\\rho = a / c', words: 'ro: wykorzystanie, czyli obciążenie podzielone przez liczbę serwerów c' },
    { tex: 'C(c, a) = \\frac{\\frac{a^c}{c!} \\cdot \\frac{c}{c - a}}{\\sum_{k=0}^{c-1} \\frac{a^k}{k!} + \\frac{a^c}{c!} \\cdot \\frac{c}{c - a}}', words: 'szansa czekania (Erlang C): szansa, że gracz zastanie wszystkie c serwerów zajęte; a — obciążenie, silnia k to 1 × 2 × … × k, a suma idzie po k od 0 do c − 1' },
    { tex: 'W_q = C / (c\\mu - \\lambda)', words: 'średnie czekanie wszystkich graczy w minutach (ci, którzy nie czekają, liczą się jako zero)' },
    { tex: 'P(W_q > t) = C \\, e^{-(c\\mu - \\lambda) t}', words: 'szansa, że gracz czeka dłużej niż t minut; e to liczba Eulera, około 2,718' },
  ],
  english: [
    { pl: 'wykorzystanie serwera', en: 'utilization' },
    { pl: 'kolejka M/M/c', en: 'M/M/c queue' },
    { pl: 'szansa czekania (wzór Erlanga C)', en: 'probability of waiting (Erlang C formula)' },
    { pl: 'tempo projektowe', en: 'design arrival rate (peak capacity planning)' },
    { pl: 'obciążenie', en: 'offered load (erlangs)' },
    { pl: 'tempo obsługi', en: 'service rate' },
    { pl: 'czas obsługi', en: 'service time' },
    { pl: 'napływ', en: 'arrival rate' },
  ],
  python: [
    { title: 'Szansa czekania i czekanie ponad 10 s (Erlang C)', code: PY_ERLANG, note: 'Wydruk: `4 0.509 0.0962`, `5 0.236 0.0084`, `6 0.099 0.0007`.' },
    { title: 'Tempo projektowe z percentyla i liczba serwerów', code: PY_DESIGN, note: 'Dane to 560 godzin wylosowanych z rozkładu logarytmiczno-normalnego. Wydruk: `36.8 37`, potem `6 0.0047`.' },
    { title: 'Symulacja kolejki: 20 000 graczy, 5 serwerów', code: PY_SIM, note: 'Wydruk: `0.0084`. Kalkulator daje 0,0084. Symulacja to jedno losowanie, więc przy innym ziarnie wynik waha się wokół tej liczby (zwykle od 0,005 do 0,012). Gotowa biblioteka do kolejek to `simpy`.' },
    { title: 'Ściana: czekanie przy jednym serwerze', code: PY_WALL, note: 'Wydruk: `0.5 6.0`, `0.8 24.0`, `0.9 54.0`, `0.95 114.0`.' },
  ],
  sql: [
    { title: 'Tempo szczytu z logu wejść i tempo projektowe', code: SQL_RATE, note: 'APPROX_QUANTILES daje przybliżony percentyl. Na 560 godzinach różnica jest mała, a godziny liczone są w czasie warszawskim.' },
    { title: 'Zmierzone czekanie w kolejce', code: SQL_WAIT, note: 'Różnica liczona w milisekundach, bo w sekundach BigQuery ucina ułamki i 10,7 s wypadłoby jako 10 s.' },
  ],
  links: [
    { label: 'Proces Poissona w czasie i przestrzeni', lessonId: '3.6' },
    { label: 'Rozkład wykładniczy', lessonId: '3.10' },
    { label: 'Prognozowanie metryk', lessonId: '14.22' },
    { label: 'Ocena prognoz na historii', lessonId: '14.23' },
    { label: 'Najgorsze przypadki: wartości skrajne', lessonId: '14.17' },
    { label: 'Przedziały dla mediany i percentyli', lessonId: '6.7' },
  ],
};

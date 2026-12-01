import type { Sheet } from '../../engine/types';

const PY_THOMPSON = `import numpy as np

rng = np.random.default_rng(7)
prawda = np.array([0.10, 0.12])
s = np.zeros(2)  # kliknięcia w A i w B
f = np.zeros(2)  # brak kliknięć w A i w B
for _ in range(10_000):
    theta = rng.beta(1 + s, 1 + f)  # po jednym odsetku z przekonania o A i o B
    k = theta.argmax()  # wariant z wyższym wylosowanym odsetkiem
    y = rng.random() < prawda[k]
    s[k] += y
    f[k] += 1 - y

gracze = s + f
print(gracze)  # ilu graczy dostał A i B
print(round(gracze[0] * (prawda.max() - prawda[0]), 1))  # strata
szansa_b = (rng.beta(1 + s[1], 1 + f[1], 100_000) > rng.beta(1 + s[0], 1 + f[0], 100_000)).mean()
print(round(szansa_b, 3))  # szansa, że B jest najlepszy`;

const PY_HAND = `from scipy.stats import beta

# po 200 graczach: A 10 kliknięć na 100, B 14 na 100
a_A, b_A = 1 + 10, 1 + 90
a_B, b_B = 1 + 14, 1 + 86
print(a_A, b_A, a_B, b_B)
x = beta(a_A, b_A).rvs(200_000, random_state=1)
y = beta(a_B, b_B).rvs(200_000, random_state=2)
print(round((y > x).mean(), 2))  # szansa, że B jest najlepszy
print(beta(a_B, b_B).ppf([0.025, 0.975]).round(3))  # przedział wiarygodności 95% dla B`;

const PY_EQUAL = `import numpy as np

pA, pB, n = 0.10, 0.12, 10_000
print(round((n / 2) * (pB - pA), 1))  # strata równego podziału

# przedział 95% dla różnicy odsetków (równy podział, 5 000 graczy w każdym wariancie)
sA, nA, sB, nB = 500, 5000, 600, 5000
a, b = sA / nA, sB / nB
blad = np.sqrt(a * (1 - a) / nA + b * (1 - b) / nB)
print(round(100 * 2 * 1.96 * blad, 1), 'punktu procentowego')`;

const SQL_STATE = `SELECT
  wariant,
  1 + COUNTIF(kliknal) AS a,       -- pierwszy parametr beta: 1 + kliknięcia
  1 + COUNTIF(NOT kliknal) AS b    -- drugi parametr beta: 1 + brak kliknięć
FROM \`projekt.stacja.zaproszenia_hol\`
WHERE dzien BETWEEN @start_testu AND CURRENT_DATE()  -- cały test, nie tylko dziś
GROUP BY wariant;`;

export const sheet: Sheet = {
  words: [
    { name: 'strata', formula: 'suma po graczach (najlepszy prawdziwy odsetek − prawdziwy odsetek pokazanego wariantu)', note: 'To strata oczekiwana: liczymy z prawdziwych odsetków, bez szumu losowych kliknięć.' },
    { name: 'strata przy równym podziale', formula: 'połowa graczy × różnica odsetków' },
    { name: 'przekonanie o wariancie', formula: 'beta(1 + kliknięcia, 1 + brak kliknięć)' },
    { name: 'szansa przydziału do wariantu w losowaniu Thompsona', formula: 'szansa, że wariant jest najlepszy' },
    { name: 'szerokość przedziału 95% dla różnicy odsetków', formula: '2 × 1,96 × pierwiastek z (odsetek A × (1 − odsetek A) / gracze w A + odsetek B × (1 − odsetek B) / gracze w B)' },
  ],
  symbols: [
    { tex: 'R(T) = \\sum_{t=1}^{T} (p^{*} - p_{a_t})', words: 'R(T) to strata po T graczach, p* to najlepszy prawdziwy odsetek, a_t to wariant pokazany graczowi o numerze t, a p z indeksem a_t to prawdziwy odsetek tego wariantu' },
    { tex: '\\theta_k \\sim \\mathrm{Beta}(1 + s_k, 1 + f_k)', words: 'θ_k („theta”) to odsetek wylosowany z przekonania o wariancie k, a s_k i f_k to kliknięcia i ich brak w tym wariancie' },
  ],
  english: [
    { pl: 'bandyta', en: 'multi-armed bandit' },
    { pl: 'losowanie Thompsona', en: 'Thompson sampling' },
    { pl: 'strata z eksploracji', en: 'regret' },
    { pl: 'eksploracja i eksploatacja', en: 'exploration vs exploitation' },
    { pl: 'epsilon-zachłanny', en: 'epsilon-greedy' },
    { pl: 'przekonanie wstępne', en: 'prior' },
    { pl: 'przedział wiarygodności', en: 'credible interval' },
  ],
  python: [
    { title: 'Losowanie Thompsona dla dwóch wariantów', code: PY_THOMPSON, note: 'Wynik dla ziarna 7: A dostaje 1 067 graczy, B 8 933, strata wynosi 21,3, a szansa „B najlepszy” 0,955. Przy innym ziarnie liczby się zmienią.' },
    { title: 'Przekonania po 200 graczach i szansa „B najlepszy”', code: PY_HAND, note: 'Wynik: parametry 11, 91, 15 i 87, szansa 0,8, a przedział wiarygodności dla B to od 0,086 do 0,222.' },
    { title: 'Strata i przedział przy równym podziale', code: PY_EQUAL, note: 'Wynik: strata 100, szerokość przedziału 2,5 punktu procentowego.' },
  ],
  sql: [
    { title: 'Stan bandyty z logu zaproszeń', code: SQL_STATE, note: '@start_testu to data startu testu: przekonania obejmują wszystkie dni testu. Parametry beta (a, b) trafiają do usługi przydziału. Samo losowanie z rozkładu beta robi się poza SQL.' },
  ],
  links: [
    { label: 'Eksperyment A/B od początku do końca', lessonId: '14.18' },
    { label: 'Szansa, że zmiana jest poprawą', lessonId: '7.13' },
    { label: 'Rozkład beta', lessonId: '3.15' },
    { label: 'Przekonanie wstępne i zaktualizowane', lessonId: '6.12' },
    { label: 'Podglądanie wyników', lessonId: '7.10' },
    { label: 'Efekt nowości i skutki długoterminowe', lessonId: '14.19' },
  ],
};

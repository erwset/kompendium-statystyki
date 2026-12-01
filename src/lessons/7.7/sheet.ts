/**
 * Lekcja 7.7 — ściąga. Fragmenty Pythona uruchomione dokładnie w tej postaci (numpy, scipy); `note` = prawdziwy wydruk.
 * SQL przejrzany pod składnię BigQuery (lokalnie nie da się go uruchomić).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { normalQuantile } from '../../stats/dist';
import { EFFECT, PLAN0, SD, ceilN, mdeOf, multOf, nNeeded, nPropExact, round } from './model';

const ZC = fmtNum(round(normalQuantile(0.975), 2)), ZP = fmtNum(round(normalQuantile(0.8), 2));
const N0 = nNeeded(EFFECT, SD);

export const sheet: Sheet = {
  words: [
    { name: 'sesji na grupę', formula: '2 × (mnożnik progu + mnożnik mocy)² × odchylenie² / efekt²',
      note: `Mnożniki: ${ZC} i ${ZP} przy poziomie istotności 0,05 dwustronnie i mocy 80%; ${fmtNum(round(normalQuantile(0.995), 2))} zamiast ${ZC} przy 0,01; ${fmtNum(round(normalQuantile(0.9), 2))} zamiast ${ZP} przy mocy 90%. Przykład: efekt ${fmtNum(EFFECT, 3)} ms, odchylenie ${fmtFixed(SD, 2)} ms → ${fmtInt(N0)}. Zaokrąglaj w górę.` },
    { name: 'sesji na grupę (reguła 16)', formula: '16 × odchylenie² / efekt²', note: `Bo 2 × ${fmtFixed(multOf(PLAN0), 2)}² = ${fmtFixed(2 * multOf(PLAN0) ** 2, 1)}. Tylko dla 0,05 dwustronnie i mocy 80%.` },
    { name: 'najmniejszy wykrywalny efekt', formula: `(${ZC} + ${ZP}) × odchylenie × √(2 / sesje na grupę)`, note: `Przykład: 40 sesji na grupę → ${fmtFixed(mdeOf(SD, 40), 2)} ms.` },
    { name: 'sesji na grupę (odsetki)', formula: '(mnożnik progu + mnożnik mocy)² × (odsetek przed × (1 − odsetek przed) + odsetek po × (1 − odsetek po)) / (odsetek przed − odsetek po)²',
      note: `Przykład: 15% → 13% daje ${fmtInt(ceilN(nPropExact(0.15, 0.13)))} sesji na grupę.` },
    { name: 'próbek na grupę (próbki w sesjach)', formula: 'liczba z wzoru policzona z odchyleniem pojedynczej próbki × efekt schematu', note: 'Wzór z odchyleniem sesji daje od razu liczbę sesji; wtedy próbek trzeba sesje × próbki na sesję. Najprościej: licz sesje, nie próbki.' },
    { name: 'dni zbierania', formula: 'sesji na grupę / sesji dziennie', note: 'W górę do pełnych tygodni, po każdej stronie wdrożenia.' },
  ],
  symbols: [
    { tex: 'n = \\frac{2\\,(z_{1-\\alpha/2} + z_{1-\\beta})^2\\,\\sigma^2}{\\Delta^2}', words: 'liczebność na grupę: dwa razy kwadrat sumy mnożników razy wariancja przez kwadrat efektu' },
    { tex: 'z_{1-\\alpha/2}', words: `mnożnik progu (${ZC} przy α = 0,05 dwustronnie)` },
    { tex: 'z_{1-\\beta}', words: `mnożnik mocy (${ZP} przy mocy 80%)` },
    { tex: '\\sigma', words: 'odchylenie standardowe sesji' },
    { tex: '\\Delta', words: 'efekt, który chcemy wykryć' },
    { tex: '\\mathrm{MDE} = (z_{1-\\alpha/2} + z_{1-\\beta})\\,\\sigma\\,\\sqrt{2/n}', words: 'najmniejszy wykrywalny efekt: suma mnożników razy odchylenie razy pierwiastek z (2 / liczebność na grupę)' },
  ],
  english: [
    { pl: 'analiza mocy', en: 'power analysis' },
    { pl: 'najmniejszy wykrywalny efekt', en: 'minimum detectable effect (MDE)' },
    { pl: 'liczebność próby', en: 'sample size' },
    { pl: 'moc po fakcie', en: 'post-hoc (observed) power' },
    { pl: 'moc testu', en: 'statistical power' },
  ],
  python: [
    {
      title: 'Plan ze wzoru: sesje, dni, najmniejszy wykrywalny efekt',
      code: 'import numpy as np\nfrom scipy.stats import norm\n\nsrednia, odchylenie = 20.05, 3.88   # ms, Arena przed wdrożeniem\nefekt = 0.02 * srednia               # cel buildu: 2% średniej\nmnoznik = norm.ppf(1 - 0.05 / 2) + norm.ppf(0.80)   # próg + moc\nn = int(np.ceil(2 * mnoznik**2 * odchylenie**2 / efekt**2))\nprint(round(mnoznik, 4), n, round(n / 210, 1))\n\nmde_40 = mnoznik * odchylenie * np.sqrt(2 / 40)   # przy 40 sesjach na grupę\nprint(round(mde_40, 2))',
      note: `Wydruk: \`2.8016 1470 7.0\` i \`2.43\`. Z odchyleniem zaokrąglonym do 3,88 wychodzi ${fmtInt(1470)}; lekcja liczy z dokładnym ${fmtFixed(SD, 4)} i dostaje ${fmtInt(N0)}. Gotowa funkcja w statsmodels: \`NormalIndPower().solve_power(effect_size=efekt / odchylenie, power=0.8, alpha=0.05)\`.`,
    },
    {
      title: 'Plan dla odsetka awarii',
      code: 'import numpy as np\nfrom scipy.stats import norm\n\np_przed, p_po = 0.15, 0.13          # odsetek sesji z awarią\nmnoznik = norm.ppf(0.975) + norm.ppf(0.80)\nwariancje = p_przed * (1 - p_przed) + p_po * (1 - p_po)\nn = int(np.ceil(mnoznik**2 * wariancje / (p_przed - p_po) ** 2))\nprint(n)',
      note: 'Wydruk: `4722`. W statsmodels: `proportion_effectsize(0.15, 0.13)` i `NormalIndPower().solve_power(…)`; ta wersja mierzy efekt na innej skali („h Cohena”), wynik wychodzi bardzo podobny.',
    },
    {
      title: 'Sprawdzenie planu symulacją',
      code: 'import numpy as np\nfrom scipy.stats import norm\n\nrng = np.random.default_rng(7)\nn, efekt, odchylenie, eksperymenty = 1470, 0.401, 3.88, 200\nalarmy = 0\nfor _ in range(eksperymenty):\n    przed = rng.normal(20.05, odchylenie, n)\n    po = rng.normal(20.05 - efekt, odchylenie, n)\n    blad = np.sqrt(przed.var(ddof=1) / n + po.var(ddof=1) / n)\n    z = (przed.mean() - po.mean()) / blad\n    alarmy += 2 * norm.sf(abs(z)) < 0.05\nprint(alarmy, alarmy / eksperymenty)',
      note: 'Wydruk przy ziarnie 7: `152 0.76`. Moc ze wzoru to 80%; przy 200 eksperymentach typowy rozrzut częstości to ok. 2,8 punktu procentowego, więc 76% mieści się w szumie symulacji.',
    },
  ],
  sql: [
    {
      title: 'Dane do planu z okresu przed (cztery pełne tygodnie)',
      code: "SELECT\n  AVG(sredni_czas_klatki_ms) AS srednia,\n  STDDEV_SAMP(sredni_czas_klatki_ms) AS odchylenie,\n  COUNT(DISTINCT sesja_id) / COUNT(DISTINCT dzien) AS sesji_dziennie\nFROM `projekt.stacja.sesje`\nWHERE strefa = 'arena'\n  AND build = '1.5'\n  AND dzien BETWEEN '2026-10-05' AND '2026-11-01';",
      note: 'Od poniedziałku 5 października do niedzieli 1 listopada: 28 dni, każdy dzień tygodnia cztery razy. Odchylenie przez (liczba sesji − 1), bo szacujemy całość z próby.',
    },
  ],
  links: [
    { label: 'Efekt schematu', lessonId: '5.8' },
    { label: 'Ile próbek potrzeba', lessonId: '5.20' },
    { label: 'Bootstrap grupowy', lessonId: '6.9' },
    { label: 'Dwa rodzaje błędów i moc', lessonId: '7.3' },
    { label: 'Wielkość efektu i próg ważności', lessonId: '7.5' },
    { label: 'Podglądanie wyników', lessonId: '7.10' },
    { label: 'Wdrażanie w pełnych tygodniach', lessonId: '11.15' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
    { label: 'Plan analizy', lessonId: '13.2' },
  ],
};

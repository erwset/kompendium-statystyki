/**
 * Lekcja 4.4 — ściąga: wzory słowne, symbole, terminy PL–EN, kod Python i SQL (BigQuery), odnośniki.
 *
 * Fragmenty Pythona uruchomiono w tej postaci (Python 3, bez bibliotek spoza standardowej); liczby przepisu
 * wstawiane są z tych samych stałych co lekcja, a wyniki w notatkach liczone funkcjami z model.ts.
 * SQL sprawdzony pod składnię BigQuery (lokalnie nie da się go uruchomić).
 */
import { fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { A, BIG, C, C_BAD, FRIEND, M, R100, SEED0, bigPeriod, conditions, orbit, pairCounts, periodFrom } from './model';

const PAIRS = pairCounts();
const X1 = orbit(SEED0, A, C)[1];
const py = (n: number): string => String(n);
const tf = (b: boolean): string => (b ? 'True' : 'False');

export const sheet: Sheet = {
  words: [
    { name: 'nowy stan', formula: '(mnożnik × stan + przyrost) modulo zakres', note: `Lekcja: (${fmtInt(A)} × ${fmtInt(X1)} + ${fmtInt(C)}) modulo ${fmtInt(M)} = ${fmtInt(A * X1 + C)} modulo ${fmtInt(M)} = ${fmtInt((A * X1 + C) % M)}.` },
    { name: 'warunek 1', formula: 'przyrost i zakres nie mają wspólnego dzielnika (poza 1)' },
    { name: 'warunek 2', formula: 'mnożnik − 1 dzieli się przez każdą liczbę pierwszą, która dzieli zakres' },
    { name: 'warunek 3', formula: 'jeśli zakres dzieli się przez 4, to mnożnik − 1 też dzieli się przez 4' },
    { name: 'pełny okres', formula: 'wszystkie trzy warunki spełnione', note: 'Wtedy okres = zakres z każdego ziarna. Gdy choć jeden warunek zawodzi, okres jest krótszy i może zależeć od ziarna.' },
    { name: 'pełny okres przy zakresie 64, 128, 256… (potęga dwójki)', formula: 'przyrost nieparzysty i mnożnik = 4 × coś + 1', note: `Na zegarze ${fmtInt(M)}: ${fmtInt(PAIRS.full)} z ${fmtInt(PAIRS.pairs)} par (mnożnik, przyrost).` },
    { name: 'najdłuższy okres bez przyrostu przy zakresie 8, 16, 32… (potęga dwójki)', formula: 'zakres / 4', note: 'I to tylko z nieparzystego ziarna; ziarno 0 stoi w miejscu.' },
  ],
  symbols: [
    { tex: 'x_{n+1} = (a \\cdot x_n + c) \\bmod m', words: 'następny stan to a razy bieżący plus c, modulo m (a — mnożnik, c — przyrost, m — zakres)' },
    { tex: '\\gcd(c, m) = 1', words: 'c i m nie mają wspólnego dzielnika większego niż 1' },
    { tex: 'p \\mid (a - 1)', words: 'liczba p dzieli a − 1 bez reszty' },
  ],
  english: [
    { pl: 'generator liniowy kongruencyjny', en: 'linear congruential generator (LCG)' },
    { pl: 'mnożnik', en: 'multiplier' },
    { pl: 'przyrost', en: 'increment' },
    { pl: 'zakres generatora', en: 'modulus' },
    { pl: 'pełny okres', en: 'full period' },
    { pl: 'twierdzenie Hulla–Dobella', en: 'Hull–Dobell theorem' },
    { pl: 'generator multiplikatywny (bez przyrostu)', en: 'multiplicative (Lehmer) generator' },
  ],
  python: [
    {
      title: 'Przepis, okres i stanowiska botów',
      code: `def lcg(x, a=${py(A)}, c=${py(C)}, m=${py(M)}):
    return (a * x + c) % m

def okres(a, c, m=${py(M)}, ziarno=0):
    seen = {}
    x, krok = ziarno, 0
    while x not in seen:
        seen[x] = krok
        x, krok = lcg(x, a, c, m), krok + 1
    return krok - seen[x]

print(okres(${py(A)}, ${py(C)}), okres(${py(A)}, ${py(C_BAD)}), okres(${py(FRIEND.a)}, ${py(FRIEND.c)}, ziarno=${py(FRIEND.stuck)}))

# stanowiska dla ${py(M)} botów z ziarna 0
stan, stanowiska = 0, []
for bot in range(${py(M)}):
    stan = lcg(stan)
    stanowiska.append(stan)
print(len(set(stanowiska)))`,
      note: `Wypisuje ${fmtInt(periodFrom(SEED0, A, C))} ${fmtInt(periodFrom(SEED0, A, C_BAD))} ${fmtInt(periodFrom(FRIEND.stuck, FRIEND.a, FRIEND.c))}, a potem ${fmtInt(new Set(orbit(SEED0, A, C)).size)}: każdy bot dostaje inne stanowisko.`,
    },
    {
      title: `Trzy warunki i wszystkie pary zegara ${fmtInt(M)}`,
      code: `from math import gcd

def czynniki_pierwsze(m):
    p, wynik = 2, []
    while p * p <= m:
        if m % p == 0:
            wynik.append(p)
            while m % p == 0:
                m //= p
        p += 1
    if m > 1:
        wynik.append(m)
    return wynik

def pelny_okres(a, c, m):
    w1 = gcd(c, m) == 1
    w2 = all((a - 1) % p == 0 for p in czynniki_pierwsze(m))
    w3 = m % 4 != 0 or (a - 1) % 4 == 0
    return w1 and w2 and w3

print(pelny_okres(${py(R100.good.a)}, ${py(R100.good.c)}, ${py(R100.m)}), pelny_okres(${py(R100.bad.a)}, ${py(R100.bad.c)}, ${py(R100.m)}), pelny_okres(${py(BIG.a)}, ${py(BIG.c)}, ${py(BIG.m)}))

# sprawdzenie przejściem po pętli (funkcja okres z poprzedniego fragmentu)
pary = [(a, c) for a in range(${py(M)}) for c in range(${py(M)}) if okres(a, c) == ${py(M)}]
print(len(pary))`,
      note: `Wypisuje ${tf(conditions(R100.good.a, R100.good.c, R100.m).full)} ${tf(conditions(R100.bad.a, R100.bad.c, R100.m).full)} ${tf(conditions(BIG.a, BIG.c, BIG.m).full)}, a potem ${fmtInt(PAIRS.full)}. Okres przy zakresie milion i mnożniku ${fmtInt(BIG.a)}: ${fmtInt(bigPeriod(BIG.a))}. Zamiast własnej funkcji czynników można użyć \`sympy.primefactors(m)\`.`,
    },
  ],
  sql: [
    {
      title: 'Jeden krok przepisu dla ziaren botów',
      code: `SELECT
  bot_id,
  ziarno,
  MOD(${A} * ziarno + ${C}, ${M}) AS stanowisko
FROM \`projekt.stacja.boty_symulatora\`;`,
      note: '`MOD` zostawia resztę z dzielenia — to „modulo zakres” z przepisu.',
    },
    {
      title: 'Cały ciąg z jednego ziarna (ilustracja)',
      code: `WITH RECURSIVE ciag AS (
  SELECT 0 AS bot, 0 AS stan
  UNION ALL
  SELECT bot + 1, MOD(${A} * stan + ${C}, ${M})
  FROM ciag
  WHERE bot < ${M - 1}
)
SELECT COUNT(DISTINCT stan) AS rozne_stanowiska
FROM ciag;`,
      note: `Wynik: ${fmtInt(new Set(orbit(SEED0, A, C)).size)}. Tylko do kilkuset kroków i jako ilustracja — w BigQuery nie buduj własnego generatora; losowanie na wierszach opisują lekcje 4.12 i 4.20.`,
    },
    {
      title: `Ile par ma pełny okres (reguła dla zakresu ${fmtInt(M)})`,
      code: `SELECT COUNT(*) AS pary_z_pelnym_okresem
FROM UNNEST(GENERATE_ARRAY(0, ${M - 1})) AS a
CROSS JOIN UNNEST(GENERATE_ARRAY(0, ${M - 1})) AS c
WHERE MOD(c, 2) = 1 AND MOD(a, 4) = 1;`,
      note: `Wynik: ${fmtInt(PAIRS.full)} — przyrost nieparzysty i mnożnik z resztą 1 z dzielenia przez 4.`,
    },
  ],
  links: [
    { label: 'Losowość z maszyny: stan, przepis, okres', lessonId: '4.1' },
    { label: 'Arytmetyka zegarowa: modulo i wspólny dzielnik', lessonId: '4.3' },
    { label: 'Płaszczyzny RANDU: co zostaje przy pełnym okresie', lessonId: '4.5' },
    { label: 'Słabe niskie bity LCG', lessonId: '4.6' },
    { label: 'PCG: LCG z mieszaniem wyjścia', lessonId: '4.11' },
    { label: 'Jak się bada generator', lessonId: '4.19' },
  ],
};

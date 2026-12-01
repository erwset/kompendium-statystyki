import type { Sheet } from '../../engine/types';

export const sheet: Sheet = {
  words: [
    { name: 'odwrotność rodnikowa numeru', formula: 'zapisz numer w bazie b, odbij cyfry za przecinek i zsumuj cyfra / b do potęgi miejsca po przecinku' },
    { name: 'punkt Haltona', formula: '(odwrotność rodnikowa numeru w bazie 2, w bazie 3, w bazie 5)' },
    { name: 'współrzędna z drganiem', formula: '(numer kratki + losowa liczba od 0 do 1) / liczba kratek na osi' },
    { name: 'sonda dysku Poissona', formula: 'losowy kandydat, odrzucony, gdy leży bliżej niż promień od którejś postawionej sondy' },
    { name: 'objętość na sondę', formula: 'objętość hali / liczba sond' },
    { name: 'największa dziura', formula: 'największa odległość punktu hali od najbliższej sondy' },
    { name: 'typowy rozrzut częstości (błąd losowych punktów)', formula: 'pierwiastek z (odsetek × (1 − odsetek) / liczba punktów)' },
    { name: 'liczba losowych punktów dla żądanego błędu', formula: 'odsetek × (1 − odsetek) / (żądany błąd × żądany błąd)' },
    { name: 'typowy błąd oszacowania', formula: 'pierwiastek ze średniego kwadratu błędów z wielu powtórzeń' },
  ],
  symbols: [
    { tex: '\\varphi_b(i) = \\sum_k d_k \\, b^{-(k+1)}', words: 'odwrotność rodnikowa: suma po cyfrach numeru i w bazie b, gdzie d_k to cyfra numer k od końca, razy kolejne potęgi 1 / b' },
    { tex: 'D^*_n', words: 'rozbieżność gwiazdkowa układu n punktów: największa różnica między odsetkiem punktów w pudełku przy rogu a jego objętością' },
    { tex: 'n^{-1/2}', words: 'błąd punktów losowych maleje jak 1 / pierwiastek z liczby punktów n' },
    { tex: '(\\log n)^d / n', words: 'teoretyczne tempo ciągów o niskiej rozbieżności w d wymiarach; w praktyce błąd leży między tym a 1 / pierwiastek z n' },
  ],
  english: [
    { pl: 'ciąg o niskiej rozbieżności', en: 'low-discrepancy (quasi-random) sequence' },
    { pl: 'rozbieżność', en: 'discrepancy' },
    { pl: 'ciąg Haltona', en: 'Halton sequence' },
    { pl: 'ciąg Sobola', en: 'Sobol sequence' },
    { pl: 'odwrotność rodnikowa', en: 'radical inverse (van der Corput)' },
    { pl: 'warstwowo z drganiem', en: 'jittered (stratified) sampling' },
    { pl: 'dysk Poissona', en: 'Poisson disk sampling' },
    { pl: 'szum niebieski', en: 'blue noise' },
    { pl: 'przemieszanie', en: 'scrambling (randomized quasi-Monte Carlo)' },
  ],
  python: [
    {
      title: 'Odwrotność rodnikowa i punkty Haltona',
      code: `import numpy as np
from scipy.stats import qmc


def odwrotnosc_rodnikowa(numer, baza):
    wynik, waga = 0.0, 1 / baza
    while numer > 0:
        numer, cyfra = divmod(numer, baza)
        wynik += cyfra * waga
        waga /= baza
    return wynik


print(odwrotnosc_rodnikowa(6, 2))    # 0.375
print(odwrotnosc_rodnikowa(11, 2))   # 0.8125
halton = qmc.Halton(d=3, scramble=False).random(65)[1:]   # numery od 1 do 64 (bez rogu hali)
print(halton[:3].round(3).tolist())`,
      note: 'Python wypisze liczby z kropką dziesiętną; po polsku to 0,375 oraz 0,8125, a pierwsze punkty to (0,5; 0,333; 0,2), (0,25; 0,667; 0,4) i (0,75; 0,111; 0,6). Punkt numer 0 to róg (0, 0, 0), dlatego bierzemy numery od 1.',
    },
    {
      title: 'Pokrycie hali: najmniejszy odstęp i największa dziura',
      code: `import numpy as np
from scipy.spatial import cKDTree
from scipy.stats import qmc

hala = np.array([14, 6, 6])
siatka_probna = qmc.scale(np.stack(np.meshgrid(*[np.linspace(0, 1, 40)] * 3), -1).reshape(-1, 3), [0, 0, 0], hala)


def pokrycie(sondy):
    drzewo = cKDTree(sondy)
    najmniejszy_odstep = drzewo.query(sondy, k=2)[0][:, 1].min()   # k=2: pierwszy sąsiad to sam punkt
    najwieksza_dziura = drzewo.query(siatka_probna)[0].max()
    return round(float(najmniejszy_odstep), 2), round(float(najwieksza_dziura), 2)


def dysk_poissona(promien, ile, rng, max_porazek=4000):
    punkty, porazki = [], 0
    while len(punkty) < ile and porazki < max_porazek:
        kandydat = rng.random(3) * hala
        if all(np.linalg.norm(kandydat - p) >= promien for p in punkty):
            punkty.append(kandydat)
            porazki = 0
        else:
            porazki += 1
    return np.array(punkty)


rng = np.random.default_rng(1)
rozmieszczenia = {
    'losowe': rng.random((64, 3)) * hala,
    'Halton': qmc.scale(qmc.Halton(d=3, scramble=False).random(65)[1:], [0, 0, 0], hala),
    'Sobol': qmc.scale(qmc.Sobol(d=3, scramble=False).random_base2(m=6), [0, 0, 0], hala),
    'dysk Poissona': dysk_poissona(1.9, 64, rng),
}
for nazwa, sondy in rozmieszczenia.items():
    print(nazwa, len(sondy), pokrycie(sondy))`,
      note: 'Wydruk dla ziarna 1 (po polsku): losowe (0,26; 3,51), Halton (0,68; 3,38), Sobol (0,74; 2,7), dysk Poissona z 64 sondami (1,9; 2,4), każda para to najmniejszy odstęp i największa dziura w metrach. Halton i Sobol nie zależą od ziarna, wyniki losowe zmieniają się z ziarnem. Gotowy dysk Poissona w jednostkowym sześcianie daje qmc.PoissonDisk(d=3, radius=r, seed=1) (promień w jednostkach sześcianu, więc dla hali, która nie jest sześcianem, lepsza jest własna pętla jak wyżej).',
    },
    {
      title: 'Tempo zbiegania: losowe a Sobol przemieszany',
      code: `import numpy as np
from scipy.stats import qmc

hala = np.array([14, 6, 6])
prawda = 4 / 3 * np.pi * 3**3 / hala.prod()          # kula o promieniu 3 m wokół środka hali


def odsetek_w_kuli(punkty):
    return np.mean(np.sum((punkty * hala - hala / 2) ** 2, axis=1) <= 3**2)


rng = np.random.default_rng(1)
blad_losowe, blad_sobol = [], []
for powtorzenie in range(100):
    blad_losowe.append(odsetek_w_kuli(rng.random((256, 3))) - prawda)
    sobol = qmc.Sobol(d=3, scramble=True, seed=powtorzenie).random_base2(m=8)   # 256 punktów
    blad_sobol.append(odsetek_w_kuli(sobol) - prawda)
print('prawda', round(prawda, 4))
print('typowy błąd losowych', round(np.sqrt(np.mean(np.square(blad_losowe))), 4))
print('typowy błąd Sobola', round(np.sqrt(np.mean(np.square(blad_sobol))), 4))`,
      note: 'Wydruk po polsku: prawda 0,2244, typowy błąd losowych 0,0254 (wzór daje 0,0261), typowy błąd Sobola 0,0126. Przemieszanie w scipy (scramble=True) miesza cyfry; w lekcji wystarczyło losowe przesunięcie z zawinięciem.',
    },
  ],
  sql: [
    {
      title: 'Największa dziura: najdalszy punkt hali od najbliższej sondy',
      code: `-- projekt.stacja.punkty_probne: siatka punktów hali (punkt_id, x, y, z); projekt.stacja.sondy: sonda_id, strefa, x, y, z
WITH najblizsza AS (
  SELECT
    p.punkt_id,
    MIN(SQRT(POW(p.x - s.x, 2) + POW(p.y - s.y, 2) + POW(p.z - s.z, 2))) AS odleglosc_m
  FROM \`projekt.stacja.punkty_probne\` AS p
  CROSS JOIN \`projekt.stacja.sondy\` AS s
  WHERE s.strefa = 'arena'
  GROUP BY p.punkt_id
)
SELECT MAX(odleglosc_m) AS najwieksza_dziura_m
FROM najblizsza;`,
      note: 'Generowania ciągów w SQL nie robimy: punkty powstają poza bazą. Zapytanie ocenia pokrycie istniejących sond; przy 64 sondach i siatce 40 × 40 × 40 to ok. 4 mln par.',
    },
    {
      title: 'Najmniejszy odstęp sond',
      code: `SELECT MIN(SQRT(POW(a.x - b.x, 2) + POW(a.y - b.y, 2) + POW(a.z - b.z, 2))) AS najmniejszy_odstep_m
FROM \`projekt.stacja.sondy\` AS a
JOIN \`projekt.stacja.sondy\` AS b
  ON a.sonda_id < b.sonda_id
WHERE a.strefa = 'arena' AND b.strefa = 'arena';`,
      note: 'Warunek a.sonda_id < b.sonda_id bierze każdą parę raz i pomija sondę z samą sobą (odległość 0).',
    },
  ],
  links: [
    { label: 'Prawdopodobieństwo geometryczne', lessonId: '2.12' },
    { label: 'Paradoksy', lessonId: '2.15' },
    { label: 'Proces Poissona w czasie i przestrzeni', lessonId: '3.6' },
    { label: 'Bity od zera', lessonId: '4.7' },
    { label: 'Losowe punkty i kierunki w 3D', lessonId: '4.17' },
    { label: 'Próbkowanie systematyczne', lessonId: '5.4' },
    { label: 'Próbkowanie w przestrzeni 3D', lessonId: '5.17' },
    { label: 'Monte Carlo', lessonId: '5.24' },
    { label: 'Błąd standardowy', lessonId: '6.2' },
  ],
};

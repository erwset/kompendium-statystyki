# Kontrola merytoryczna — grupa 5: Część 8.D–J: katalog testów

# Recenzja merytoryczna — grupa 5 (sekcje D–J części 8: katalog testów)

Recenzja oparta na tekstach lekcji (sheet.ts, traps.ts, glossary.ts, lesson.ts, tasks.ts; zrzuty w .check/teksty) i obliczeniach kontrolnych w Pythonie (numpy, scipy); kod ze ściąg uruchamiany i porównywany z wydrukami w komentarzach.

## 8.D1 Jednoczynnikowa analiza wariancji — ok

## 8.D2 Analiza wariancji Welcha — ok

## 8.D3 Test Kruskala–Wallisa — ok

## 8.D4 Porównania po fakcie (Tukey, Games–Howell, Dunn) — ok

## 8.D5 Analiza wariancji dwuczynnikowa — ok

## 8.D6 Powtarzane pomiary i test Friedmana — ok

## 8.D7 Test Q Cochrana — ok

## 8.D8 Test chi-kwadrat niezależności (tabela dowolna) — ok

## 8.D9 Test trendu Cochrana–Armitage’a — ok

## 8.E1 Test chi-kwadrat zgodności — ok

## 8.E2 Test Kołmogorowa–Smirnowa dla jednej próby — ok

## 8.E3 Test Andersona–Darlinga — ok

## 8.E4 Testy Shapiro–Wilka i Lillieforsa — ok

## 8.F1 Test korelacji Pearsona — ok

## 8.F2 Testy Spearmana i Kendalla — ok

## 8.F3 Test permutacyjny zależności — ok

## 8.F4 Korelacja punktowo-dwuseryjna — ok

## 8.F5 Test Mantela — ok

## 8.G1 Test serii (Walda–Wolfowitza) — uwagi
- [sugestia] sheet.ts, wiersz dopisywany przez szablon („świat bez efektu i wartość p”) — „pole obu ogonów rozkładu bez efektu (losowa kolejność 16 P i 24 ·) za wynikiem” — krok 5 tej samej lekcji wyraźnie odróżnia sumę pól obu ogonów (0,0124 + 0,0060 = 0,0184) od przyjętej umowy „2 × ogon po stronie wyniku” (0,025), a wiersz „z” ściągi też mówi „Dwustronnie: 2 × ogon po stronie wyniku”; dwa wiersze ściągi opisują więc dwie różne liczby — poprawnie w tej karcie: „2 × pole ogona po stronie wyniku” — rozkład liczby serii przy 16/24 jest niesymetryczny (sprawdzone dokładnym rachunkiem: lewy ogon 0,01239, prawy od 28 serii 0,00600).
- [sugestia] lesson.ts, krok „Wartość p i dwie strony” — „Dzwon daje podobnie: 0,016” — przybliżenie normalne bez poprawki na ciągłość daje p o ponad jedną trzecią mniejsze od dokładnego (0,016 wobec 0,025), czyli jest zbyt optymistyczne; z poprawką: z = (13 + 0,5 − 20,2) / 2,99 = −2,24, p = 0,025, zgodnie z rachunkiem dokładnym — warto dopisać, że przy kilkudziesięciu wejściach dzwon wymaga poprawki o pół serii albo rachunku dokładnego. Pozostałe liczby lekcji (20,2; 8,96; −2,41; 0,0124; zakres 14–26; 16,3% dla serii ≥ 5; zadanie 1: −1,34 i 0,167; kod Pythona i wydruki) sprawdzone — zgodne.

## 8.G2 Test autokorelacji i test Ljunga–Boxa — uwagi
- [sugestia] traps.ts, pułapka 1 — „Pas to 5% fałszywych alarmów na każdy słupek… Ljung–Box z h = 20… alarmuje w ok. 8%” — obie liczby z symulacji są prawdziwe (sprawdzone: 41,2% i 8,4% dla 60 niezależnych minut), ale tekst nie mówi, że (1) przy 60 punktach pas ± 1,96 / pierwiastek z n jest dla dalszych opóźnień za szeroki (słupek 1 wystaje w 4,5%, słupek 20 w 1,5% szeregów), dlatego wychodzi 42%, a nie 1 − 0,95²⁰ = 64%; (2) 8% to ponad nominalne 5%: h = 20 przy 60 punktach łamie regułę z założenia (b) tej samej karty („ok. liczba punktów / 5” = 12) i test staje się zbyt skory do alarmu (przy h = 10: 6,5%) — warto dopisać jedno zdanie, żeby czytelnik nie uznał 8% za poziom nominalny. Pozostałe liczby (r₁ = 0,619; Q = 47,65; p = 7,2 · 10⁻⁷; efektywna liczebność 14,1; zadanie 1: 0,30, 0,416, Q = 0,86, p = 0,353; moc w pułapce 2; kod Pythona) sprawdzone — zgodne.

## 8.G3 Test Durbina–Watsona — uwagi
- [nieścisłość] tasks.ts, zadanie 2 (zdanie s1 i „poprawne rozumowanie”); lesson.ts, kroki „Skutek dla nachylenia” i „Odpowiedź” — „DW poniżej dolnej granicy oznacza, że przedział jest za wąski i trzeba go poszerzyć” — pamięć reszt zaniża błąd nachylenia tylko wtedy, gdy pamięć ma także cecha (tu liczba graczy); mnożnik wariancji nachylenia to w przybliżeniu (1 + pamięć cechy × pamięć reszt) / (1 − pamięć cechy × pamięć reszt). Symulacja kontrolna (40 punktów, 20 000 światów, pamięć szumu 0,7): przy pamięci graczy 0,8 rozrzut nachylenia / błąd ze wzoru = 1,80 i 27% fałszywych alarmów, przy pamięci graczy 0 — 1,02 i 5,1%, choć DW jest tak samo niskie. Piaskownica ma suwak „pamięć liczby graczy” i przy zerze pokaże mnożnik ok. 1 bez żadnego komentarza — poprawnie: „niskie DW znaczy, że błędowi ze wzoru nie można ufać; jest za mały, gdy cecha też zmienia się płynnie w czasie (w szeregach czasowych prawie zawsze), i tym bardziej, im silniejsza pamięć obu”.
- [sugestia] lesson.ts, krok „Odczyt z tablicy”; sheet.ts „odczyt z tablicy” — „tablica podaje dla 40 punktów, jednej cechy i poziomu 5% dwie granice… lustrzane granice dla naprzemienności to 2,46 i 2,56” — granice 1,44 i 1,54 (zgodne z tablicą Savina–White’a) to poziom 5% testu jednostronnego (pamięć dodatnia); czytanie tablicy z obu stron naraz daje test dwustronny o łącznym poziomie 10%, a podana obok wartość p z dzwonu jest dwustronna — warto dopisać „5% z każdej strony”. Rachunki sprawdzone: DW = 0,607, autokorelacja 0,688, z = 4,35, p = 1,3 · 10⁻⁵, zadanie 1 (0,511; 0,78; trzy pomyłki), kod Pythona (wydruk `0.239 0.607`; fragmentu ze statsmodels nie uruchamiałem — brak pakietu).

## 8.G4 Test Manna–Kendalla — ok

## 8.G5 Testy stacjonarności (ADF, KPSS) — ok

## 8.G6 Testy punktu zmiany: CUSUM i Pettitta — ok

## 8.G7 Test Chowa — ok

## 8.H1 Test zliczeń w komórkach — ok

## 8.H2 Test najbliższego sąsiada (Clarka–Evansa) — uwagi
- [błąd] tasks.ts, zadanie 2, wyjaśnienie zdania s1 — „Wzór nie zna ścian i zawyża oczekiwaną odległość.” — kierunek odwrócony: wzór bez ścian daje oczekiwaną odległość za małą (0,934 m), a w bryle ze ścianami czysty przypadek daje więcej (1,065 m w mojej symulacji 20 000 rozsiań; lekcja podaje 1,071) — poprawnie: „Wzór nie zna ścian i zaniża oczekiwaną odległość, więc R = 0,85 wygląda łagodniej niż naprawdę” — tak mówi sama lekcja w kroku 5 („jego oczekiwana odległość jest za mała… wzór zaniża skupienie”) i „poprawne rozumowanie” tego samego zadania; przy zawyżonej oczekiwanej R ze wzoru przesadzałoby skupienie, a nie je osłabiało, więc uzasadnienie w obecnym brzmieniu przeczy tezie zdania. Pozostałe liczby sprawdzone (stałe 0,554 i 0,363 z funkcji gamma; 0,792; 0,934; R = 0,85; z = −2,29; p = 0,011; zadanie 1: 0,56 i p = 0,006; zadanie 4: ok. 2 zdarzenia; kod Pythona z wydrukami) — zgodne.

## 8.H3 Funkcja K Ripleya z kopertą Monte Carlo — uwagi
- [błąd] lesson.ts, krok „Odczyt skali”; traps.ts, pułapka 1 („wiele-promieni”); tasks.ts, zadanie 2 (zdanie s1) — „Pod pasem leży 1 promień z 12: to pojedynczy wynik z wielu (pułapka 1), a nie dowód odpychania.” — zejście krzywej pod pas przy 3 m nie jest tu przypadkowym wyjściem jednego z 12 promieni, tylko stałą cechą takich danych. Sprawdzenie: (1) w 20 000 losowych rozsiań 60 punktów w bryle Warsztatu L(3) − 3 ≤ −0,23 wypada w 0,12% (przy 2,75 m dane też są nisko: 2,1%); nawet po pomnożeniu przez 12 promieni i dwie strony to 0,028, daleko poniżej 13% z pułapki; (2) w 2 000 światów z mechanizmu samej lekcji (po 12 punktów wokół czterech stołów, rozrzut 0,6 m, plus 12 losowych) średnie L − r przy 3 m to −0,21, a 70% światów leży pod 1-procentowym kwantylem losowych rozsiań, czyli pod dolnym brzegiem koperty; (3) w zrzutach dla trzech ziaren dane są pod pasem przy 3 m za każdym razem. Przyczyna: prawie wszystkie punkty siedzą w czterech skupiskach, których środki dzieli 3 m i więcej, a liczba wszystkich par jest stała — nadwyżkę par bliskich „spłaca” niedobór par na odległość ok. 3 m (między skupiskami jest pusto). — poprawnie: „Krzywa pod pasem przy dużym promieniu to druga strona skupiania: skupiska są od siebie oddzielone, więc par na odległość ok. 3 m jest mniej niż przy losowym rozsianiu. To nie dowód, że zdarzenia się odpychają, ale też nie przypadek”. Samo ostrzeżenie o 12 promieniach jest poprawne (moja symulacja: 13,9% światów bez struktury opuszcza kopertę z 99 rozsiań przy którymś z 12 promieni; pojedynczy promień 2%), tylko ten przykład go nie ilustruje — pułapce potrzebna jest inna „kusząca myśl” albo dane, w których wyjście pod pas rzeczywiście jest losowe.
- [sugestia] lesson.ts, krok „Świat bez efektu: koperta”, komentarz po błędnej predykcji — „przy dużych promieniach kula łapie wiele skupisk i niczym się nie wyróżnia od przypadku” — przy 2–2,75 m krzywa mieści się w pasie, ale dalej systematycznie schodzi pod zero (uwaga wyżej), więc „niczym się nie wyróżnia” jest prawdą tylko dla wąskiego zakresu promieni; bezpieczniej: „w skali większej niż skupisko nadwyżka sąsiadów znika”. Rachunki sprawdzone: estymator K z wagami przesunięciowymi zgodny ze standardowym, waga 1,39, K(1) = 17,00, L − r = 0,595, zadanie 1 (0,198 i trzy pomyłki), kod Pythona (wydruk krzywej oraz zakresy nad i pod kopertą).

## Uwagi przekrojowe
Sekcje 8.D1–8.F5 poprzedniego recenzenta nie zawierają żadnych uwag (same „ok”), więc nie ma tam ustaleń, z którymi moje sekcje mogłyby się kłócić; poniżej spójność w obrębie 8.G1–8.H3 i z lekcjami, do których te karty odsyłają.
- [sugestia] Poprawka na ciągłość — 8.G4 odejmuje od S jedynkę i tłumaczy to („S zmienia się zawsze o 2, więc dzwon przybliżamy od połowy kroku”), a 8.G1 dla liczby serii (zmienia się o 1) liczy z bez poprawki o pół serii; skutek widać w liczbach: w 8.G4 dzwon (0,0004) jest ostrożniejszy od rachunku dokładnego (0,00013), w 8.G1 dzwon (0,016) jest wyraźnie mniejszy od dokładnego (0,025). Warto stosować jedną zasadę w obu kartach.
- [sugestia] Wartość p z tasowań — 8.G2, 8.G3, 8.G4, 8.G6, 8.G7, 8.H2, 8.H3 i szablon ściągi liczą (skrajne + 1) / (tasowania + 1); 8.G1 w kroku „Świat losowej kolejności” i w kodzie Pythona liczy 117 / 10 000 = 0,0117 bez „+ 1”, a na scenie i w wierszu szablonu tej samej lekcji jest wersja z „+ 1”. Różnica liczbowa znikoma, ale reguła powinna być jedna.
- [sugestia] Wiersz szablonu „świat bez efektu i wartość p = pole obu ogonów … za wynikiem” (src/engine/testCard/card.ts, buildSheet) — pasuje do rozkładów symetrycznych (8.G3, 8.G4), ale w 8.G1 rozkład jest niesymetryczny i lekcja świadomie przyjmuje inną umowę (2 × ogon po stronie wyniku, tak samo 8.H1: „dwustronnie 2 × mniejszy ogon”); przy rozkładach niesymetrycznych szablon powinien mówić „2 × pole ogona po stronie wyniku”.
- [sugestia] Wskaźnik rozproszenia — 8.H1 dzieli wariancję przez (liczba wokseli − 1) (w kodzie `ddof=1`, w SQL `VAR_SAMP`), bo tylko wtedy chi-kwadrat = (liczba wokseli − 1) × wskaźnik; lekcje 3.5 i 3.6, na których 8.H1 się opiera (wymaga 3.6), liczą ten sam wskaźnik przez liczbę komórek (`ddof=0`, `VAR_POP`, „jak lekcja”). Przy 63 wokselach to 1,48 wobec 1,50. Lekcja 3.5 odnotowuje różnicę w uwadze do SQL; w 8.H1 przydałoby się jedno zdanie, że tu dzielnik jest inny niż w 3.6 i dlaczego.
- Zgodne między kartami (sprawdzone): definicja autokorelacji w 8.G2 i jej użycie w 8.G3 (DW ≈ 2 × (1 − autokorelacja)); wzór na efektywną liczebność w 8.G2 i w ściądze 10.2; wariancja S w 8.G4 i w 8.F2 (liczba × (liczba − 1) × (2 × liczba + 5) / 18); suma skumulowana w 8.G5 (KPSS) i 8.G6 (CUSUM); para „trend udaje skok” (8.G6, zadanie 3) i „skok udaje trend” (8.G4, pułapka 1); podział ról „data znana — Chow (8.G7), data nieznana — punkt zmiany (8.G6)”; efekt brzegu w 8.H2 (symulacja w tej samej bryle) i 8.H3 (wagi przesunięciowe plus koperta z tej samej bryły); we wszystkich kartach brak odrzucenia jest czytany jako brak dowodu, a nie dowód braku.
- Wspólny wzorzec dwóch najpoważniejszych uwag (8.G3 i 8.H3): zdanie prawdziwe „zwykle” zostało zapisane jako reguła bez warunku — niskie DW a za wąski przedział nachylenia (warunek: cecha też ma pamięć), jeden promień poza kopertą a przypadek (warunek: wyjście nie jest systematyczne). W obu miejscach piaskownica lub dane lekcji same pokazują przypadek, w którym reguła zawodzi.

# Recenzja merytoryczna — grupa 5b (lekcje 8.H4–8.J1: katalog testów, sekcje H–J)

Recenzja oparta na tekstach lekcji (sheet.ts, traps.ts, glossary.ts, lesson.ts, tasks.ts; zrzuty w .check/teksty zgodne datą ze źródłami, model.ts przy wątpliwościach) i obliczeniach kontrolnych w Pythonie (numpy, scipy); kod ze ściąg uruchamiany i porównywany z wydrukami w komentarzach.

## 8.H4 Test I Morana — uwagi
- [nieścisłość] lesson.ts, krok 8 „Wielkość efektu” (to samo w ściądze i w odczytach piaskownicy) — „liczba wokseli × (1 − I) / (1 + I) = 63 × 0,55 / 1,45 = 24 niezależne (… zgrubna reguła z lekcji 5.19)” — (a) lekcja 5.19 tej reguły nie podaje: liczy efektywną liczebność z efektu schematu 1 + (m − 1) × korelacja wewnątrzgrupowa; wzór n × (1 − r) / (1 + r) pochodzi z lekcji 10.2 i dotyczy szeregu czasowego, którego pamięć gaśnie jak potęgi jednej liczby (jeden wymiar, dwóch sąsiadów); (b) po podstawieniu I Morana z siatki 3D reguła mocno zawyża liczbę „niezależnych” sond, bo każdy woksel ma 3–6 sąsiadów i korelacja rozchodzi się w trzech kierunkach. — Poprawnie: albo odesłać do 10.2 i dopisać, że na siatce 2D/3D to tylko górne oszacowanie („co najwyżej ok. 24”), albo liczyć jak w 5.19: efektywna liczebność = liczba miejsc² / suma korelacji wszystkich par miejsc. — Obliczenie kontrolne (siatka 7 × 3 × 3, pole normalne z korelacją r^odległość po krokach siatki, 4 000 map): przy r = 0,6 średnie I = 0,48, reguła daje 22, a prawdziwa efektywna liczebność średniej (63² / suma macierzy korelacji) wynosi 5,1; przy r = 0,5: I = 0,41, reguła 26,5, naprawdę 7,7.

Sprawdzone bez uwag: I jako nachylenie prostej przez zero (= Σ odchylenie × średnie odchylenie sąsiadów / Σ kwadratów; zgodne z n/S₀ · ΣΣ w z z / Σ z² przy wagach wierszowych), E(I) = −1/(n − 1), wariancja przy losowym przestawianiu (wzór z S₁, S₂ i kurtozą w model.ts), p dwustronne liczone od środka −1/62, zadanie 1 (I = 0,25; pomyłki 0,5 i 0,8333), kod Pythona (wydruk 0.452 −0.016 0.082 0.0001 — zgodny; 138 par, rozkład liczby sąsiadów 8/28/22/5 — zgodny), SQL.

## 8.H5 Test Getisa–Orda — ok

## 8.H6 Porównanie dwóch map gęstości — uwagi
- [sugestia] glossary.ts, hasło „przesunięty ruch” — „Połowa sumy różnic udziałów dwóch map” — suma zwykłych różnic udziałów zawsze wynosi 0 (obie mapy sumują się do 100%); chodzi o wartości bezwzględne. — Poprawnie: „połowa sumy różnic udziałów bez znaku (wartości bezwzględnych)”, tak jak w kroku 3, ściądze i przy „masie skupiska”. — Definicja odległości całkowitej zmienności: ½ Σ|p − q|.

Sprawdzone bez uwag: odległość całkowitej zmienności i jej odczyt, tasowanie całych sesji (jednostka analizy), liczba podziałów C(24, 12) = 2 704 156, p dokładne 44 558 / 2 704 156 = 0,0165 (przeliczone pełnym przeglądem; średnia 8,0%), poprawka maksimum (13 524 i 54 160 podziałów — zgodne), poprawka skupiskowa, chi-kwadrat 65,4 przy 5 st. swobody (p = 9 × 10⁻¹³), zadanie 1 (25%; 2 z 6 podziałów), oba kody Pythona (wydruki zgodne: 0.1431 0.08 0.0155; różnice i p_max; 9.6), SQL.

## 8.H7 Dwie próby wielowymiarowe: test Hotellinga i odległość energetyczna — ok

## 8.H8 Test Rayleigha (kierunki) — ok

## 8.I1 Krzywa Kaplana–Meiera — ok

## 8.I2 Test log-rank — ok

## 8.I3 Model Coxa — uwagi
- [nieścisłość] tasks.ts, zadanie 2, fragment s4 (oceniony jako poprawny) oraz traps.ts, pułapka 2 — „czy krzywe v1.5 i v1.6 przy tym samym sprzęcie są w przybliżeniu równoległe” — przy proporcjonalnych ryzykach krzywe przetrwania NIE są równoległe: obie startują od 100%, rozchodzą się, a potem znów zbliżają, bo obie dążą do 0 (S grupy = S odniesienia do potęgi ilorazu — wzór z tej samej lekcji). Kto sprawdzi „równoległość” na zwykłym wykresie przetrwania, odrzuci założenie prawie zawsze; a opisany w pułapce 2 objaw złamania („po tygodniu krzywe zbliżają się do siebie”) występuje też przy stałym ilorazie. — Poprawnie: krzywe przetrwania nie powinny się krzyżować, a równoległe mają być krzywe na skali log(−log przetrwania) (równoważnie: stosunek skumulowanych ryzyk stały w czasie); w lifelines robi to `check_assumptions` z kodu ściągi (reszty Schoenfelda). — Rachunek: iloraz 0,67; gdy w grupie odniesienia zostaje 100% / 50% / 10% / 1%, w drugiej zostaje 100% / 62,8% / 21,4% / 4,6%, czyli odstęp 0 → 12,8 → 11,4 → 3,6 pp przy idealnie proporcjonalnych ryzykach.
- [nieścisłość] sheet.ts, SQL „Tabela dla modelu: jeden wiersz na gracza” — „inaczej obserwacja urwana w dniu eksportu” — sprzeczne ze ściągami 8.I1 i 8.I2, które dla tej samej definicji odejścia (7 dni bez powrotu) liczą urwanego do ostatniej sesji i tłumaczą dlaczego („o dniach po niej nic nie wiemy”). Liczenie urwanego do dnia eksportu dopisuje mu do 7 dni „przetrwanych”, w których mógł już odejść (jego odejście, gdy się potwierdzi, będzie datowane na ostatnią sesję), więc zawyża czas narażenia urwanych. — Poprawnie: `DATE_DIFF(ostatni, start, DAY) AS dni` dla wszystkich graczy, jak w 8.I1 i 8.I2 (albo ujednolicić wszystkie trzy ściągi i uzasadnić wybór). — Spójność między lekcjami; te same dane dałyby inną krzywą w 8.I1 i inną tabelę wejściową w 8.I3.

Sprawdzone bez uwag: iloraz ryzyk = e^współczynnik, przedział e^(współczynnik ∓ 1,96 × błąd) (0,49–0,93), przetrwanie grupy = przetrwanie odniesienia^iloraz (0,30^2,08 = 0,08; 0,6² = 0,36), stosunek odsetków odeszłych ≠ iloraz (1,31; 1,33; 1,05; 1,60 — przeliczone), zgodność modelu z samym buildem z log-rankiem (p 0,413 i 0,412), odczyt „przy tym samym sprzęcie, w każdym dniu”, uśredniony iloraz przy zanikającym wpływie, kod numpy (wydruk 0.67 0.49 0.93 i 0.36 1.6 — zgodny). Kodu lifelines/statsmodels nie dało się uruchomić (brak bibliotek; ściąga sama to zaznacza).

## 8.J1 Test Grubbsa — uwagi
- [sugestia] sheet.ts, wzór słowny „wartość p testu Grubbsa” i lesson.ts, krok 4 („przy 100 sesjach … G przekracza 3 w ok. 22% światów bez awarii”) — wzór 2 × liczba wartości × ogon rozkładu t to ograniczenie z góry (suma szans wszystkich wartości), dokładne tylko dla dużych G, gdy dwie wartości nie mogą przekroczyć progu naraz; dla umiarkowanych G przy dużej liczbie wartości lekko zawyża. — Warto dopisać w uwadze do wzoru „dokładnie dla dużych G, poza tym trochę za dużo (bezpieczna strona)”, a w kroku 4 podać „ok. 20%” albo „do ok. 22%”. — Symulacja 200 000 światów po 100 wartości z rozkładu normalnego: G > 3 w 20,4% światów; wzór daje 21,8%. Przy 12 sesjach różnicy nie ma (G ≥ 2,60: symulacja 0,0131, wzór 0,0131).

Sprawdzone bez uwag: G = 4,15 / 1,594 = 2,60, sufit (n − 1)/√n = 3,18, przeliczenie G na t (4,53; 10 stopni swobody), p = 0,013, granice 1,887 / 2,41 / 3,38 (n = 6 / 12 / 100; zgodne z tablicami testu dwustronnego), 2,8% dla jednej z góry wybranej sesji i ok. 33% dla najdalszej z dwunastu (symulacja 33,4%), maskowanie po dołożeniu 17,0 ms (G 1,98; największe G 2,03; p = 0,344; odporne z 3,63 i 3,71), zadanie 1 (1,96; p = 0,014; pomyłki 2,148 / 1,923 / 5,171), reguły z kroku 1 (2,72; płotek 15,16; odporny wynik z 4,24), kod Pythona (wydruk zgodny), SQL.

## Uwagi przekrojowe (8.H4–8.J1)
- Czas urwanego gracza w SQL: 8.I1 i 8.I2 liczą go do ostatniej sesji i uzasadniają to wprost, 8.I3 — do dnia eksportu (szczegóły w sekcji 8.I3). Trzy ściągi opisują tę samą tabelę wejściową i tę samą definicję odejścia, więc powinny liczyć ją tak samo.
- Proporcjonalne ryzyka: 8.I2 (krok 8, słownik) mówi poprawnie „krzywe się nie krzyżują”, 8.I3 każe sprawdzać „równoległość” krzywych przetrwania (pułapka 2, zadanie 2). To dwa różne kryteria; poprawne jest pierwsze, a równoległość dotyczy skali log(−log) (szczegóły w sekcji 8.I3).
- Efektywna liczebność: 8.H4 przypisuje regułę n × (1 − I) / (1 + I) lekcji 5.19, która liczy efektywną liczebność z efektu schematu; reguła pochodzi z 10.2 (szereg czasowy) i na siatce 3D zawyża wynik kilkakrotnie (szczegóły w sekcji 8.H4). Hasło słownika „efektywna liczebność” jest w obu lekcjach zgodne — rozjeżdża się tylko wzór i odsyłacz.
- Cenzurowanie nieinformatywne: 8.I1 (krok 6, krok 9, pułapka 1, zadanie 3) i 8.I2 (krok 8) podają to założenie wprost i pokazują skutek złamania. Raport grupy 6 zgłasza jego brak w 12.6 i 12.10 — tam wystarczy odsyłacz do 8.I1.
- Poprawka skupiskowa: w 8.H6 (kroki 8–9: „przyrost skupia się na południowym końcu Tarasu… skupisko, p = 0,0020”) obowiązuje to samo zastrzeżenie, które grupa 6 zgłosiła do 12.4 — wartość p dotyczy skupiska jako całości, a nie każdej jego komórki ani jego granic [sugestia; jedno zdanie w kroku 8]. Poza tym 8.H6 i 12.4 są zgodne (ta sama miara, to samo tasowanie całych jednostek, poprawka maksimum); 8.H6 poprawnie zastrzega, że „udział z sumy = średnia udziałów sesji” tylko przy równych sesjach.
- Wspólne elementy kart są spójne we wszystkich dziewięciu lekcjach: wartość p z symulacji = (co najmniej tak skrajne + 1) / (losowania + 1); rozróżnienie wartości p i wielkości efektu (I Morana, nadwyżka w ms, przesunięty ruch i różnice stref, odległość Mahalanobisa, R̄, odsetki z krzywych i O/E, iloraz ryzyk, nadwyżka w ms); „brak dowodu to nie dowód braku” (8.H7, 8.I2); jednostka analizy (sesja w 8.H6, gracz w 8.H7, 8.H8, 8.I1–8.I3, średnia sesji w 8.J1). Dane i przykład Tunelu wspólne dla 8.H4 i 8.H5 dają zgodne liczby (średnia 16,368; 138 par; odcinki 18–18 ms). R̄ w 8.H8 zgodne z definicją w 12.9.
- Wszystkie kody Pythona ze ściąg, które dało się uruchomić (8.H4–8.H8, 8.I1, 8.I2, część numpy z 8.I3, 8.J1), dają wydruki zgodne z komentarzami.

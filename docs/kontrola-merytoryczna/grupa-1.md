# Kontrola merytoryczna — grupa 1: Części 0–2: start, opisowa, prawdopodobieństwo

# Recenzja merytoryczna — grupa 1 (części 0, 1, 2)

Metoda: treść każdej lekcji (kroki, pułapki, zadania, ściąga, słownik) wyrenderowana ze stanu przy ziarnie domyślnym i przeczytana w całości; liczby i kod sprawdzane obliczeniem w Pythonie tam, gdzie była wątpliwość.

## 0.1 Jak czytać to kompendium — ok

## 0.2 Rodzaje danych — ok

## 0.3 Co jest jednym wierszem — ok

## 0.4 Histogram — ok

## 0.5 Skala liniowa i logarytmiczna — ok

## 1.1 Średnia — ok

## 1.2 Mediana i percentyle — ok

## 1.3 Średnia kontra mediana — ok

## 1.4 Rozrzut: rozstęp, IQR, wariancja, odchylenie standardowe, MAD — uwagi
- [nieścisłość] sheet.ts, `symbols` (pierwszy i drugi wpis) oraz glossary.ts (hasła „wariancja”, „odchylenie standardowe”) — „s^2 = \frac{1}{n}\sum_{i=1}^{n} (x_i-\bar{x})^2” — symbol s² jest tu przypisany do wzoru z dzieleniem przez n, a w lekcji 1.5 (sheet.ts, `symbols`) ten sam symbol s² oznacza wzór z dzieleniem przez n − 1; dwie sąsiednie ściągi definiują ten sam symbol dwoma różnymi wzorami — poprawna wersja: w 1.4 zapisać wariancję „przez n” innym symbolem (np. `s_n^2` albo `\sigma^2` z dopiskiem „gdy dane to całość”) albo dopisać w `words`, że s² w tej lekcji dzieli przez n, a od lekcji 1.5 s² znaczy wersję „przez n − 1” — uzasadnienie: w standardowej notacji s² to wariancja z próby z dzielnikiem n − 1 (tak też w 1.5 i dalej w 1.9/1.10, gdzie s liczy się z n − 1 lub wprost zaznacza dzielnik); treść słowna lekcji jest poprawna (wyraźnie mówi „dzielimy przez liczbę sesji”), kłóci się tylko widok „w symbolach”.

## 1.5 Dlaczego dzielimy przez n − 1 — ok

## 1.6 Które pomiary odstają — i co z nimi zrobić? — ok

## 1.7 Co ukrywa jedna średnia czasu klatki? — uwagi
- [sugestia] glossary.ts, hasło „rozkład prawoskośny” — „długi ogon ciągnie w prawo; średnia stoi wtedy na prawo od mediany” — podane jako reguła bez wyjątku, a to tylko typowy przypadek — poprawna wersja: „średnia stoi wtedy zwykle na prawo od mediany” — uzasadnienie: dodatnia skośność nie gwarantuje średnia > mediana (kontrprzykład: wartości 1, 1, 3, 3, 6 mają skośność +0,69, a średnią 2,8 poniżej mediany 3; reguła zawodzi zwłaszcza przy rozkładach dyskretnych i wielogarbnych); w krokach lekcji zdanie pada wyłącznie o konkretnych danych (b), więc tam jest poprawne.

## 1.8 Średnia ta sama — czy build naprawdę nic nie zmienił? — ok

## 1.9 Co było bardziej nietypowe: klatka czy ładowanie? — ok

## 1.10 Czy więcej obiektów w kadrze znaczy wolniejszą klatkę? — ok

## 1.11 Zależność jest pewna, a korelacja tylko 0,58? — ok

## 1.12 Połowa przycięć to średni sprzęt — więc to jego trzeba naprawiać? — ok

## 1.13 Trzy zespoły, jedne dane, trzy średnie — kto się pomylił? — ok

## 1.14 Lepiej na każdym sprzęcie, gorzej razem? — uwagi
- [sugestia] tasks.ts, zadanie 3 etap 3 (1.14-z3c), opcja „staly”, uzasadnienie — „wyłącza zmianę proporcji sprzętu, więc zostaje sam wpływ buildu” — wyrównanie składu po jednej zmiennej usuwa tylko wpływ zmiany tej jednej proporcji; „sam wpływ buildu” zostaje wyłącznie przy założeniu, że między okresami nie zmieniło się nic innego (pora, ruch, inne grupy graczy) — poprawna wersja: „…więc zmiana proporcji sprzętu nie miesza się już z wpływem buildu (o ile między okresami nie zmieniło się nic innego — lekcja 11.4)” — uzasadnienie: porównanie przed/po przy stałym składzie to standaryzacja względem jednej zmiennej, a nie eksperyment; lekcja sama odsyła do listy zagrożeń (krok 9, lekcja 11.4), ale w tym zdaniu i w kroku 9 („zmiana w klasach (−1,0 ms) jako efekt buildu”) zastrzeżenia brakuje.

## 1.15 Gdzie w Arenie naprawdę stoją gracze? — ok

## 1.16 Jak wygładzić wykres, żeby zostało to, co ważne? — ok

## 2.1 Co to znaczy 30% szans? — ok

## 2.2 Czy dwa awatary wystartują razem? — ok

## 2.3 Ile sesji miało jakikolwiek problem? — ok

## 2.4 Zawężanie świata — ok

## 2.5 Skąd się bierze ogólny odsetek awarii? — ok

## 2.6 Czy będzie dzień bez błędu? — ok

## 2.7 Alarm zadzwonił — ok

## 2.8 Ile jest sposobów, żeby przetasować sesje? — ok

## 2.9 Ile błędów średnio na sesję? — ok

## 2.10 Czy rozrzuty się dodają? — uwagi
- [sugestia] lesson.ts, krok 4 „Gdy składniki są powiązane”, pole „Co robimy” (wariant dla korelacji 0) — „korelacja wynosi 0, więc chmura kropek nie jest pochylona — etapy są niezależne” — zdanie wyprowadza niezależność z zerowej korelacji; w tym generatorze to prawda, ale ogólnie korelacja 0 nie oznacza niezależności (uczy tego pułapka 2 lekcji 1.10 i lekcja 2.13) — poprawna wersja: „korelacja wynosi 0, chmura kropek nie jest pochylona — to świat z kroku 3, w którym etapy losujemy niezależnie” (albo „etapy są nieskorelowane”) — uzasadnienie: do wzoru „wariancja sumy = suma wariancji” wystarcza brak korelacji (kowariancja 0), a niezależność jest warunkiem mocniejszym; kontrprzykład: zależność w kształcie U z lekcji 1.10 ma korelację 0 przy pełnej zależności.

## 2.11 Jaka jest szansa klatki dokładnie 20 ms? — ok

## 2.12 Gdzie trafi losowa sonda? — ok

## 2.13 Czy tłum spowalnia klatkę? — ok



## 2.14 Prawo wielkich liczb — i jego granice — ok

## 2.15 Paradoksy — uwagi
- [nieścisłość] sandbox.ts, `intro` piaskownicy, część (d) — „odsetki awarii w pasach rozjeżdżają się zawsze, gdy zgłoszenie zależy od wad” — „zawsze” jest fałszywe: gdy szansa zgłoszenia rozkłada się na iloczyn (tu: szansa dla sesji bez wad = kwadrat szansy dla sesji z jedną wadą, bo sesja z obiema wadami jest zgłaszana na pewno), filtr zależy od obu wad, a odsetki awarii w obu pasach wychodzą równe; takie ustawienia są osiągalne suwakami: 20% i 4%, 10% i 1%, 30% i 9% — poprawna wersja: „odsetki awarii w pasach zwykle się rozjeżdżają, gdy zgłoszenie zależy od obu wad; wyjątek: szansa dla sesji bez wad równa kwadratowi szansy dla jednej wady (np. 20% i 4%) — wtedy oba pasy mają ten sam odsetek, choć inny niż w całej Stacji” — uzasadnienie: obliczenie dla 20% i 4%: z przycięciem 0,1 × 1 / (0,1 × 1 + 0,9 × 0,2) = 0,357, bez przycięcia 0,1 × 0,2 / (0,1 × 0,2 + 0,9 × 0,04) = 0,357; dobór, którego szansa jest iloczynem „czynnik od przycięcia × czynnik od awarii”, zachowuje niezależność cech. Dodatkowo powyżej tej granicy (np. 20% i 10%: 35,7% z przycięciem, 18,2% bez) zależność wychodzi dodatnia, nie ujemna — zdanie z kroku 6 o „ujemnej zależności” dotyczy tylko czystego filtra „lub” i tam jest poprawne.
- [sugestia] glossary.ts, hasło „zagadka Monty'ego Halla” — „Gdy ten, kto odsłania informację, wie, gdzie jest nagroda, odsłona zmienia szanse pozostałych możliwości” — hasło nie mówi, na czym polega zagadka ani jaki jest wynik, a sugerowany kontrast („wie → szanse się zmieniają”) jest mylący: przy grze, która wie, szansa pierwszego wyboru się NIE zmienia (zostaje 1/3, całe 2/3 przechodzi na drugą zamkniętą skrzynię), natomiast przy grze losowej odsłona pustej skrzyni też zmienia szanse (obie zamknięte: z 1/3 na 1/2) — poprawna wersja: „Gracz wybiera jedną z trzech skrzyń, prowadzący, który wie, gdzie jest nagroda, zawsze odsłania pustą spośród pozostałych; zmiana wyboru wygrywa wtedy z szansą 2/3, a nie 1/2. Gdy odsłona jest losowa, wychodzi 1/2” — uzasadnienie: standardowe sformułowanie problemu; kroki 3–4 i zadanie 2 lekcji mówią to poprawnie, tylko hasło słownika jest nieostre.
- [sugestia] sheet.ts, `words`, wzór „szansa wygranej przy zmianie (gra wie)” — „= szansa chybionego pierwszego wyboru = (skrzynie − 1) / skrzynie” — wzór dla dowolnej liczby skrzyń jest prawdziwy tylko wtedy, gdy gra otwiera wszystkie pozostałe skrzynie poza jedną (tak działa piaskownica: „gra otwiera k − 2 skrzyń”); w ściądze tego warunku brak — poprawna wersja: dopisać w uwadze „gra otwiera wszystkie pozostałe skrzynie poza jedną; przy 3 skrzyniach: 2/3” — uzasadnienie: gdyby przy k skrzyniach gra otwierała jedną pustą, zmiana na losową z pozostałych wygrywałaby z szansą (k − 1) / (k × (k − 2)), np. przy 10 skrzyniach 9/80 ≈ 0,11, a nie 0,9.

## 2.16 Błądzenie losowe i łańcuchy Markowa — uwagi
- [nieścisłość] glossary.ts, hasło „rozkład stacjonarny”; sheet.ts, `words`, uwaga do wzoru „rozkład stacjonarny” („Nie zależy od startu.”); lesson.ts, krok 4, pole „Po co” i wyjaśnienie predykcji 2.16-p-start („Łańcuch zapomina start…”) — „długofalowy udział stanów, niezależny od startu” — podane jako własność każdego łańcucha, a to prawda tylko pod warunkami: (1) z każdego stanu da się dojść do każdego (wtedy rozkład stacjonarny jest jeden i długofalowy udział wizyt nie zależy od startu), (2) łańcuch nie krąży w stałym rytmie (wtedy także rozkład po k krokach do niego zbiega) — poprawna wersja: „…długofalowy udział stanów; nie zależy od startu, o ile z każdej strefy da się dojść do każdej. Rozkład po wielu krokach zbliża się do niego, jeśli ruch nie jest sztywno naprzemienny (w tej Stacji zapewnia to pętla z 5 przejść)” — uzasadnienie: kontrprzykłady: strefa bez wyjścia albo dwa skrzydła bez przejścia między sobą — rozkładów stacjonarnych jest wiele i długofalowy udział zależy od startu; ruch ściśle naprzemienny — rozkład nigdy się nie ustala. Drugi przypadek da się ustawić w piaskownicy tej lekcji: Hol → Taras = 1,00 daje po 60 krokach (start: Hol) Hol 1,000 i Taras 0,000, a po 59 krokach odwrotnie, przy rozkładzie stacjonarnym 50% / 50% (sprawdzone obliczeniem). Dla tabeli domyślnej wszystkie liczby lekcji są poprawne (rozkład stacjonarny, kroki 26 i 27, różnica 0,0012 po 30 krokach, udziały czasu, zmiany +6,3 / +16,3, zadania 2 i 3 — przeliczone w numpy).
- [nieścisłość] glossary.ts, hasło „błądzenie losowe”, oraz lesson.ts, krok 1, pole „Co robimy” — „Ruch, w którym każdy następny stan losujemy na podstawie bieżącego” — to jest definicja łańcucha Markowa (hasło obok mówi to samo innymi słowami), a nie błądzenia losowego; do tego hasło jest wspólne dla całego kompendium i lekcja 10.4 odsyła do niego w innym znaczeniu: „każdy dzień to wczoraj plus losowa zmiana, bez poziomu, do którego szereg wraca” (podobnie 8.G5: „każda zmiana zostaje w nim na stałe, jak w błądzeniu losowym”). Według definicji z 2.16 błądzeniem byłby też szereg wracający do poziomu, a sam łańcuch z tej lekcji zachowuje się odwrotnie niż błądzenie z 10.4 („zapomina start”) — poprawna wersja: „Ruch złożony z kolejnych losowych kroków: nowe położenie = poprzednie położenie + losowy krok. Na planie Stacji: przejście losowo wybranymi drzwiami do sąsiedniej strefy; w szeregu czasowym: wczorajsza wartość plus losowa zmiana (lekcja 10.4). Błądzenie po strefach według tabeli przejść jest przykładem łańcucha Markowa” — uzasadnienie: standardowo random walk to proces sum kolejnych losowych przyrostów (albo wędrówka po grafie do losowego sąsiada); cecha „następny stan zależy tylko od bieżącego” definiuje szerszą klasę — łańcuchy Markowa — i nie odróżnia błądzenia od procesów z powrotem do poziomu.

## Uwagi przekrojowe
Zakres: sekcje 0.1–2.13 przejrzane w tym raporcie (bez ponownej recenzji tamtych lekcji), lekcje 2.14–2.16 sprawdzone w całości (teksty wyrenderowane przy ziarnie domyślnym, kod Pythona ze ściąg uruchomiony — wszystkie wydruki w uwagach zgadzają się z wynikami), do tego hasła słownika części 0–2, do których odsyłają lekcje 2.14–2.16.

- Zależność, niezależność, dobór — trzy uwagi grupy dotyczą tego samego miejsca: zbyt mocnego zdania o (nie)zależności. 2.10 wyprowadza niezależność z korelacji 0 (sugestia poprzedniego recenzenta), 2.15 w piaskownicy twierdzi, że dobór zależny od wad „zawsze” rozjeżdża odsetki, 2.16 podaje „nie zależy od startu” bez warunku. Same definicje są spójne: niezależność (2.1, 2.4, 2.13), obciążenie doboru (2.4) i paradoks Berksona (2.15) nie przeczą sobie, a krok 6 lekcji 2.15 poprawnie mówi o ujemnej zależności przy czystym filtrze „lub”. Warto ujednolicić sformułowania: „korelacja 0” ≠ „niezależne”; dobór tworzy zależność zwykle, nie zawsze.
- Prawo wielkich liczb — hasło bazowe (src/content/glossary.ts, lekcja 2.1) mówi tylko o częstości („tym bliżej prawdziwej szansy leży częstość”), a lekcja 2.14 odsyła do niego przy średniej i dodaje warunek istnienia wartości oczekiwanej. Sprzeczności nie ma (częstość to średnia z zer i jedynek — 2.14 mówi to wprost), ale [sugestia] hasło warto uzupełnić: „to samo dotyczy średniej z pomiarów, o ile wartość oczekiwana istnieje (lekcja 2.14)” i dopisać 2.14 do listy lekcji. Przy okazji: „im więcej…, tym bliżej” (hasło z 2.1 i krok 1 lekcji 2.14) opisuje tendencję, nie każdy pojedynczy przebieg — krok 3 lekcji 2.14 sam pokazuje średnią, która po kolejnym pomiarze odskakuje od prawdy; bezpieczniejsze jest „zwykle tym bliżej”. Tempo 1/√n jest podawane spójnie (2.12: liczba punktów a błąd; 2.14: lejek 10 razy węższy przy 100 razy większej próbie).
- „Ciężki ogon” — [sugestia] lekcja 2.14 pisze „ciężki ogon (heavy tail, lekcja 1.7)”, a komentarz w jej glossary.ts zakłada, że pojęcie wprowadza 1.7. Lekcja 1.7 ma jednak hasło „ciężkość ogona”: miarę opisową (p99 − mediana) / IQR „w porównaniu z dzwonem”, według której ogon „cięższy niż w dzwonie” mają też czasy ładowania (4,8) — a ich średnia stabilizuje się szybko. W 2.14 „ciężki ogon” znaczy coś mocniejszego: pojedynczy pomiar niesie procenty sumy, średnia nie stabilizuje się nawet przy 100 000 pomiarów albo nie istnieje. Warto dodać w 2.14 jedno zdanie rozróżniające („miara z 1.7 mówi, że ogon jest dłuższy niż w dzwonie; tutaj sprawdzamy udział największego pomiaru w sumie”) albo hasło „ciężki ogon” w słowniku.
- Symbole — poza rozbieżnością s² między 1.4 a 1.5 (zgłoszoną wyżej) notacja części 0–2 jest spójna: średnia z próby x̄ / X̄_n, częstość p̂_n → p (2.1) i X̄_n → E[X] (2.14), P(A | B) (2.4, 2.15), E[X] (2.9, 2.14, 2.15), tabela przejść P i π = πP (2.16).
- Średnia, mediana, ucinanie — spójne między 1.3, 1.6 i 2.14: „średnia ucinana” w 1.3 ucina obie strony, a 2.14 konsekwentnie nazywa jednostronne ucięcie „średnią bez górnego 0,1%” i zaznacza, że `stats.trim_mean` ucina z obu stron; pułapka 2 lekcji 2.14 (ucięcie zmienia mierzoną wielkość) zgadza się z zasadą z 1.6 („usunąć czy zostawić”).
- Ważenie czasem — to samo zjawisko jest opisane zgodnie w 2.15 (średnia z losowej chwili = suma kwadratów długości / suma długości) i w 2.16 (udział czasu = udział wizyt × średni czas / suma iloczynów); oba wzory sprawdzone obliczeniem. Reguły z lekcji 2.3–2.8 (dodawanie, reguła łańcuchowa, prawdopodobieństwo całkowite, „co najmniej raz”, liczba par) są w 2.15 i 2.16 użyte zgodnie z definicjami ze słownika.
- Poza grupą — hasło „błądzenie losowe” z 2.16 jest wspólne z częścią 10 (10.4, 8.G5) i tam znaczy co innego niż w definicji; poprawka opisana w sekcji 2.16 usuwa tę rozbieżność.

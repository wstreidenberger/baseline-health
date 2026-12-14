# Play Store listing (Polski)

Status: maschinell übersetzt aus listing-en.md (03.11.2026, Version 1.2). Nicht von Muttersprachlern geprüft; vor der Veröffentlichung gegenlesen lassen. Fachbegriffe nach src/i18n/glossar.md, Anrede wie in der App. Limits: Titel 30, Kurzbeschreibung 80, Beschreibung 4000 (`node store/check-listings.mjs`). Regeln: Wellness und Information, keine Diagnose-, Heil- oder Therapieversprechen; Aniva nur als gekennzeichneter Empfehlungslink.

## Title
Baseline: Długowieczność

## Short description
Krew, trening, sen, długowieczność: lokalnie, własna AI, raport dla lekarza

## Full description
Baseline to twój osobisty dziennik zdrowia do biohackingu i długowieczności: wyniki badań krwi, trening, sen, odżywianie, suplementy, samopoczucie i pomiary w jednym miejscu. Domyślnie twoje dane zostają na urządzeniu: bez konta, bez reklam, bez śledzenia.

ZACZNIJ OD BASELINE CHECK

Baseline Check prowadzi cię przez twoje wartości wyjściowe: profil, startowy panel badań krwi, testy sprawności (szacunek VO2max, siła chwytu, test wstawania, stanie na jednej nodze), pomiary ciała i pierwszy plan treningowy.

CO ROBI BASELINE

Badania krwi: zapisuj wyniki z laboratorium, śledź każdy marker w czasie, zakresy referencyjne, przeliczanie jednostek, wiek biologiczny.
Trening: plany z rotacją, serie, timer przerw, rekordy, animowane sekwencje ruchu z mapą ciała.
Sen i regeneracja: fazy snu, tętno spoczynkowe, HRV, strefy tętna, wskaźnik regeneracji z twojego urządzenia noszonego.
Długowieczność: VO2max na tle opublikowanej tabeli norm, siła chwytu, skład ciała, dzienna krzywa glukozy z twojego CGM ze wskaźnikami.
Przyjmowanie i iniekcje: dzienne pakiety do odhaczania, regularność w czasie, dziennik iniekcji z rotacją miejsc.
Samopoczucie i eksperymenty: codzienny check-in; porównaj dwa okresy swoich serii pomiarów (tylko statystyka, bez interpretacji).
Odżywianie: kalorie i białko, własna baza produktów.

TWOJA WŁASNA AI

Coach działa z twoim własnym kluczem API (Anthropic lub zgodny dostawca). Na życzenie od razu zapisuje posiłki, samopoczucie, przyjmowane preparaty, pomiary i serie treningowe, a każdy wpis możesz cofnąć w ciągu 24 godzin. Zmiany i importy (wyniki, etykiety, plany) pokazuje najpierw jako propozycję. Bez klucza i zgody aplikacja niczego nie wysyła.

Opcjonalnie połączysz Baseline z własnym kontem Claude lub ChatGPT: po twojej wyraźnej zgodzie aplikacja przesyła w tym celu podsumowania na serwer (Cloudflare, UE), który możesz usunąć w dowolnej chwili. Claude i ChatGPT mogą tylko czytać i składać propozycje.

NA WIZYTĘ U LEKARZA

Raport dla lekarza zbiera dane wprowadzone przez ciebie (wyniki krwi, leki, parametry życiowe, trening, samopoczucie, twoje pytania) w pliku PDF, na życzenie także w pliku FHIR. Nie zawiera żadnej oceny. To ty decydujesz, kto go otrzyma.

PRYWATNOŚĆ

Blokada aplikacji odciskiem palca lub kodem PIN urządzenia, eksport szyfrowany własnym hasłem, kilka lokalnych profili, brak SDK analitycznych. Dziesięć języków, wszystkie poza niemieckim i angielskim tłumaczone maszynowo.

HEALTH CONNECT

Jeśli na to pozwolisz, Baseline odczytuje kroki, tętno, tętno spoczynkowe, HRV, sen, saturację tlenem, częstość oddechów, wagę, tkankę tłuszczową, ciśnienie krwi, kalorie, VO2max, glukozę we krwi i wzrost. Niczego nie zapisuje z powrotem; każdą zgodę możesz w dowolnej chwili cofnąć.

WAŻNE INFORMACJE

Baseline nie jest wyrobem medycznym i służy do informacji. Aplikacja nie stawia diagnoz ani nie udziela zaleceń dotyczących leczenia czy dawkowania; zakresy referencyjne mają charakter orientacyjny. Raporty i odpowiedzi coacha AI nie zastępują porady lekarskiej i mogą zawierać błędy. W razie dolegliwości lub nagłego wypadku skontaktuj się z lekarzem albo zadzwoń pod numer alarmowy 112.

Informacja reklamowa: w badaniach krwi i w Baseline Check Baseline odsyła do dostawcy testów krwi (Aniva). To link polecający, oznaczony jako rekomendacja; przy zakupie twórca może otrzymać prowizję. Aplikacja działa także bez niego.

Na Androida 8.0 lub nowszego. Wszystkie funkcje są w tej wersji bezpłatne.

## Screenshots
Vorgaben und Aufnahmen wie in `store/listing-en.md` (1080 x 1920, dieselben acht Ansichten). Bildunterschriften in dieser Sprache:

| Nr. | Bildunterschrift |
|---|---|
| 1 | Twój dzień w skrócie |
| 2 | Trening z sekwencją ruchu |
| 3 | Sen i regeneracja |
| 4 | Badania krwi w czasie |
| 5 | Coach z własnym kluczem |
| 6 | Twoje wskaźniki długowieczności |
| 7 | Raport dla lekarza na wizytę |
| 8 | Twoje dane zostają u ciebie |

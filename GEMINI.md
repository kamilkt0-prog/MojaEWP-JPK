# GEMINI.md — Stałe zasady projektu MojaEWP-JPK

Ten dokument zawiera nadrzędne, stałe zasady obowiązujące na każdym etapie tworzenia i rozwijania aplikacji **MojaEWP-JPK**. Każda zmiana w kodzie, testach lub dokumentacji musi być zgodna z poniższymi regułami.

---

## 1. Cel projektu i zasady komunikacji

- **Cel:** Aplikacja typu **Local-First PWA** do bieżącego prowadzenia Ewidencji Przychodów (ryczałt od przychodów ewidencjonowanych 2027+) oraz generowania plików XML zgodnych ze strukturą **`JPK_EWP(4)` v1-0** Ministerstwa Finansów.
- **Planowany stos technologiczny:** React 19, TypeScript (tryb `strict`), Vite, Tailwind CSS, `vite-plugin-pwa`, IndexedDB (`Dexie.js`), `Zod`, `Vitest`.
- **Zakres MVP (v1):** Zgodnie z rozporządzeniem MFiG z 10 grudnia 2026 r. (**Dz.U. 2026 poz. 1697**) ryczałtowcy są zwolnieni z obowiązku prowadzenia w programie komputerowym i wysyłania pliku `JPK_ST(1)` za lata **2026–2028**. W wersji v1 **nie budujemy** generatora XML `JPK_ST(1)`.
- **Język projektu — wszystko po polsku:** Cały interfejs użytkownika (UI), komunikaty błędów, podpowiedzi, etykiety, testy opisowe, dokumentacja, raporty oraz komunikacja muszą być w języku polskim.
- **Styl współpracy:** Właściciel projektu nie jest programistą. Ważne decyzje, pojęcia techniczne i kroki pracy należy tłumaczyć prostym, zrozumiałym językiem, prowadząc proces krok po kroku. Nie wolno wprowadzać ukrytych zmian ani wykraczać poza ustalony etap bez zgody użytkownika.

### 1.1. Zakres wersji v1 i uniwersalny profil ustawień

- **Zasada „prosta na start, uniwersalna po jednym kliknięciu w Ustawieniach”:** Aplikacja działa lokalnie (*Local-First*), z osobną bazą danych na urządzeniu każdego użytkownika (bez centralnego serwera i bez kont). Krótki kreator pierwszego uruchomienia oraz zakładka *Ustawienia* pozwalają każdemu ryczałtowcowi dopasować interfejs do swojej firmy:
  - **Typ podmiotu:** JDG / osoba fizyczna (`OsobaFizyczna`) **lub** spółka cywilna / jawna (`OsobaNiefizyczna`).
  - **Częstotliwość rozliczania ryczałtu:** miesięcznie **lub** kwartalnie.
  - **Ulubione stawki ryczałtu:** wybór głównych stawek z 9 urzędowych (`17%`, `15%`, `14%`, `12,5%`, `12%`, `10%`, `8,5%`, `5,5%`, `3%`), które są widoczne na wierzchu (domyślnie dla właściciela projektu: **`5,5%`**); pozostałe stawki oraz rozbicie faktury na kilka stawek są dostępne pod przyciskiem **„Inna stawka / rozbij”**.
  - **Moduły opcjonalne (domyślnie wyłączone, włączane w Ustawieniach):**
    - *Kasa fiskalna* — pokazuje kafelek *Raport z kasy*, automatycznie blokuje pola `K_5`–`K_7` oraz ostrzega przed podwójnym ujęciem faktury do paragonu.
    - *Waluty obce i kursy NBP* — odblokowuje wybór waluty i przeliczanie na PLN według średniego kursu NBP z ostatniego dnia roboczego przed `K_3` (z bezpłatnego API NBP lub ręcznie offline).
    - *Kasowy PIT* — dodaje znacznik `<Kasowy_PIT>1</Kasowy_PIT>` w pliku XML oraz pole daty otrzymania zapłaty.
- **Funkcje wchodzące do wersji v1:**
  - **Dodawanie wpisów:** ręczny formularz (faktura KSeF, faktura poza KSeF / zagraniczna / dla osoby prywatnej bez NIP, faktura korygująca z kwotami ujemnymi, dowód wewnętrzny oraz opcjonalnie raport z kasy) **oraz** import pliku XML faktury KSeF (`FA(3)`) metodą „przeciągnij i upuść”.
  - **Dwutrybowa Ewidencja Przychodów:** przejrzysty widok nowoczesny oraz urzędowa tabela 17-kolumnowa z możliwością wydruku / zapisu do PDF.
  - **Pulpit kontrolny:** kalkulator ryczałtu do zapłaty do 20. dnia miesiąca, pasek progów składki zdrowotnej (**60 000 zł** / **300 000 zł**) oraz status gotowości pliku `JPK_EWP(4)`.
  - **Centrum `JPK_EWP(4)`:** audyt przedwysyłkowy, zestawienie przychodów pod PIT-28, eksport XML zgodnego z XSD dla celów `0`, `1` i `2` oraz Sejf UPO (archiwum potwierdzeń wysyłki).
  - **Niezawodność i wygoda:** działanie offline jako PWA na komputerze i telefonie, 1-klikowa kopia zapasowa JSON do pliku lub wybranego folderu na dysku (współpracująca też z folderem Dysku Google / OneDrive), opcjonalne szyfrowanie kopii własnym hasłem (AES-256), opcjonalne bezpośrednie połączenie z Dyskiem Google (Google Drive API, minimalny zakres `drive.file`) oraz niezmienny dziennik zmian (`AuditLog`).
- **Poza zakresem v1 (odłożone na później):** skanowanie PDF/zdjęć przez AI (OCR) oraz generator XML `JPK_ST(1)` (zwolnienie ustawowe za lata 2026–2028).

### 1.2. Uzgodniony plan budowy w 4 etapach

Każdy etap kończy się testami automatycznymi, punktem zapisu w Git oraz działającą funkcją w przeglądarce do samodzielnego sprawdzenia przez właściciela projektu:

1. **Etap 1 — Fundament, Profil firmy i silnik `JPK_EWP(4)`:** szkielet aplikacji (React + TypeScript + Tailwind + lokalna baza `IndexedDB`), 1-minutowy kreator startowy i ekran *Ustawienia* (typ firmy, miesięcznie/kwartalnie, ulubione stawki z domyślnym `5,5%`, wyszukiwarka `KodUrzedu`, 3 przełączniki modułów), deterministyczny silnik księgowy w groszach i generator XML `JPK_EWP(4)` z testami zgodności względem XSD.
2. **Etap 2 — Codzienna Ewidencja Przychodów, Szybki wpis i Import KSeF XML:** ekran „+ Dodaj przychód” dopasowany do ustawień (opcjonalnie *Raport z kasy* i *Waluty obce / NBP*), import faktur XML z KSeF (`FA(3)`) metodą „przeciągnij i upuść”, aktywne strażniki podatkowe, dwutrybowa Ewidencja (widok codzienny + tabela 17-kolumnowa) oraz dziennik zmian (`AuditLog`).
3. **Etap 3 — Pulpit kontrolny, Wydruk PDF i Centrum `JPK_EWP(4)` z Sejfem UPO:** kalkulator ryczałtu do 20. dnia miesiąca, pasek progów składki zdrowotnej (`60 000 zł` / `300 000 zł`), status gotowości JPK, audyt przedwysyłkowy z przyciskiem „Napraw wpis”, zestawienie pod PIT-28, eksport XML (cele `0`, `1`, `2`), Sejf UPO oraz wydruk / zapis do PDF tabeli 17-kolumnowej.
4. **Etap 4 — Kopia zapasowa (plik/folder + szyfrowanie + Dysk Google), Tryb Offline (PWA) i Finalne QA:**
   - **1-klikowa kopia zapasowa JSON:** zapis całej ewidencji, ustawień i Sejfu UPO do pliku lub wybranego folderu na dysku (współpracuje też z lokalnym folderem Dysku Google / OneDrive) oraz bezpieczne odtwarzanie kopii,
   - **Opcjonalne szyfrowanie kopii hasłem (AES-256)** — zabezpieczenie danych podatkowych w chmurze przed odczytem przez osoby trzecie,
   - **Opcjonalny przycisk „Połącz z Dyskiem Google”** (Google Drive API, minimalne uprawnienie `drive.file` — dostęp wyłącznie do plików utworzonych przez aplikację, bez dostępu do reszty Dysku),
   - **Tryb Offline PWA** (komputer i telefon) oraz końcowe testy jakości (desktop + mobile + walidacja XML).

---

## 2. Pliki referencyjne (jedyne źródło prawdy)

Aktualnie wszystkie 4 dokumenty referencyjne znajdują się bezpośrednio w katalogu głównym repozytorium (docelowo mogą zostać przeniesione do podfolderu `materialy/`):

1. `projekt_aplikacji_jpk_ewp.md` — pełny projekt merytoryczny, architektoniczny i UX aplikacji.
2. `Broszura_informacyjna_dot_JPK_EWP_(4).pdf` — oficjalna broszura informacyjna Ministerstwa Finansów (październik 2025).
3. `Struktura_Schemat_JPK_EWP(4)_v1-0.xsd` — oficjalny schemat XML Schema Definition (XSD) dla `JPK_EWP(4)` v1-0.
4. `Struktura_Schemat_JPK_EWP(4)_v1-0.pdf` — dokumentacja schematu XMLSpy, zawierająca również pełne słowniki `etd:TKodKraju` oraz `kus:TKodUS`.

W razie jakiejkolwiek rozbieżności między opisem w projekcie a oficjalnym plikiem `.xsd`, **rozstrzygający jest schemat `Struktura_Schemat_JPK_EWP(4)_v1-0.xsd`**.

---

## 3. Zasada 1 — Arytmetyka finansowa (wyłącznie grosze jako liczby całkowite)

- Wszystkie kwoty w PLN w bazie danych, obliczeniach wewnętrznych, kalkulatorach podatkowych i generatorze XML muszą być przechowywane i liczone **wyłącznie jako liczby całkowite (`integer`) w groszach** (np. `58706` oznacza `587.06 PLN`).
- **Całkowity zakaz** wykonywania sumowania przychodów, podatków lub wyliczania `EWPCtrl/SumaPrzychodow` na liczbach zmiennoprzecinkowych (`float`). Eliminuje to błędy zaokrągleń typu `0.1 + 0.2 !== 0.3`.
- **Formatowanie kwot do XML (`tns:TKwotowy`):**
  - wyłącznie ciąg cyfr z kropką (`.`) jako separatorem dziesiętnym,
  - dokładnie 2 miejsca po kropce (np. `1123.45`, `0.00` nie jest emitowane jako wiersz),
  - bez separatorów tysięcy (bez spacji i przecinków),
  - maksymalnie 18 cyfr łącznie (`totalDigits="18"`, `fractionDigits="2"`),
  - dopuszczalne wartości ujemne dla faktur korygujących.
- **Waluty obce:** przeliczenie na PLN następuje według średniego kursu NBP z **ostatniego dnia roboczego poprzedzającego dzień uzyskania przychodu (`K_3`)**, z deterministycznym zaokrągleniem wyniku do pełnego grosza. Numer tabeli NBP, kurs i data kursu są zapisywane w metadanych wpisu.

---

## 4. Zasada 2 — 100% zgodność ze schematem XSD `JPK_EWP(4)` v1-0

Każdy wygenerowany plik XML musi być w 100% zgodny z `Struktura_Schemat_JPK_EWP(4)_v1-0.xsd`.

### 4.1. Przestrzenie nazw i kodowanie
- Kodowanie pliku: **`UTF-8`**.
- Obowiązkowe escapowanie znaków specjalnych XML: `&`, `<`, `>`, `"`, `'`.
- `targetNamespace`: `http://jpk.mf.gov.pl/wzor/2024/10/30/10301/`
- `elementFormDefault="qualified"`, `attributeFormDefault="unqualified"`.
- Przestrzenie pomocnicze:
  - `xmlns:etd="http://crd.gov.pl/xml/schematy/dziedzinowe/mf/2022/01/05/eD/DefinicjeTypy/"`
  - `xmlns:kus="http://crd.gov.pl/xml/schematy/dziedzinowe/mf/2022/01/05/eD/KodyUrzedowSkarbowych/"`

### 4.2. Węzeł `Naglowek`
- `KodFormularza`: atrybuty `kodSystemowy="JPK_EWP (4)"` i `wersjaSchemy="1-0"`, tekst `JPK_EWP`.
- `WariantFormularza`: stała wartość `4`.
- `CelZlozenia`: wyłącznie `0` (złożenie na żądanie), `1` (złożenie po raz pierwszy) lub `2` (korekta).
- `DataWytworzeniaJPK`: format `RRRR-MM-DDTGG:MM:SSZ` (lub bez `Z` dla czasu lokalnego).
- `DataOd` i `DataDo`: format `RRRR-MM-DD` (zakres od `1900-01-01` do `2050-12-31`).
- `KodUrzedu`: 4-cyfrowy kod ze słownika MF `kus:TKodUS` — **zawsze urząd właściwy dla PIT** (miejsce zamieszkania).

### 4.3. Węzeł `Podmiot1`
- Wymagany atrybut `rola="Podatnik"`.
- Wariant **`OsobaFizyczna`** (uwaga na prefiksy przestrzeni nazw!):
  - `etd:NIP` (10 cyfr bez kresek i spacji),
  - `etd:ImiePierwsze` (max 30 znaków),
  - `etd:Nazwisko` (max 81 znaków),
  - `etd:DataUrodzenia` (`RRRR-MM-DD`),
  - opcjonalnie `Email` (3–255 znaków, wzorzec `(.)+@(.)+`) i `Telefon` (1–16 znaków) — w domyślnej przestrzeni nazw (`tns`).
- Wariant **`OsobaNiefizyczna`** (wszystkie elementy w domyślnej przestrzeni nazw `tns`):
  - `NIP` (10 cyfr bez kresek i spacji),
  - `PelnaNazwa` (1–240 znaków),
  - opcjonalnie `Email`, `Telefon`.
- Opcjonalny element `<Kasowy_PIT>1</Kasowy_PIT>` (`etd:TWybor1`) — emitowany **wyłącznie** dla podatnika rozliczającego PIT metodą kasową; w przeciwnym razie element jest całkowicie pomijany.

### 4.4. Węzeł `EWPWiersz` (`K_1`–`K_10`)
- **Rozdzielenie modelu od XML:** Jeden logiczny dokument (`RevenueEntry`) wyświetla się jako 1 wiersz w tabeli 17-kolumnowej. Przy eksporcie do XML dokument wielostawkowy jest automatycznie rozwijany do wielu węzłów `<EWPWiersz>` z powielonymi polami `K_1`–`K_7` i `K_10` oraz odrębnymi parami `(K_8, K_9)`.
- `K_1` (`tns:TNaturalnyJPK`): liczba naturalna `> 0`, max 14 cyfr (ciągła numeracja w roku).
- `K_2` i `K_3` (`etd:TData`): daty w formacie `RRRR-MM-DD` (data wpisu i data uzyskania przychodu).
- `K_4` (`tns:TZnakowyJPK`): numer dowodu (1–256 znaków).
- `K_5` (opcjonalny numer KSeF, `tns:TNumerKSeF`): jeśli podany, musi pasować do wzorca XSD:
  `([1-9]((\d[1-9])|([1-9]\d))\d{7}|M\d{9}|[A-Z]{3}\d{7})-(20[2-9][0-9]|2[1-9][0-9]{2}|[3-9][0-9]{3})(0[1-9]|1[0-2])(0[1-9]|[1-2][0-9]|3[0-1])-([0-9A-F]{6})-?([0-9A-F]{6})-([0-9A-F]{2})`
- `K_6` (opcjonalny, `etd:TKodKraju`): dwuliterowy kod kraju ze słownika MF.
- `K_7` (opcjonalny, `etd:TNrIdentyfikacjiPodatkowej`): NIP kontrahenta bez kresek (1–50 znaków), **nigdy PESEL**.
- **Ważna reguła dla kasy fiskalnej i dowodów wewnętrznych:** Dla raportów okresowych/dobowych z kasy fiskalnej oraz dowodów wewnętrznych pola `K_5`, `K_6` i `K_7` muszą pozostać puste (elementy są pomijane w XML).
- `K_8` (`tns:TKwotowy`): kwota przychodu w PLN sformatowana z kropką i 2 miejscami po kropce.
- `K_9` (`tns:TStawkaPodatku`): wyłącznie jedna z 9 wartości ze słownika (zawsze z kropką):
  `'17' | '15' | '14' | '12.5' | '12' | '10' | '8.5' | '5.5' | '3'`
- `K_10` (opcjonalne Uwagi, `tns:TZnakowyJPK`): 1–256 znaków.
- **Zakaz wierszy anulowanych i zerowych:** Anulowane dokumenty oraz pozycje z kwotą `K_8 = 0.00` nie mogą tworzyć węzła `<EWPWiersz>`.

### 4.5. Węzeł `EWPCtrl` (sumy kontrolne)
- `LiczbaWierszy` (`tns:TNaturalnyJPK`): dokładna liczba wyemitowanych węzłów `<EWPWiersz>` (uwaga na pułapkę XSD: typ wymaga wartości `> 0`, dlatego eksport pustej ewidencji bez żadnego wiersza musi zostać zablokowany czytelnym komunikatem dla użytkownika).
- `SumaPrzychodow` (`tns:TKwotowy`): dokładna suma wszystkich wyemitowanych wartości `K_8`, obliczona wyłącznie w groszach.

---

## 5. Zasada 3 — Zero halucynacji AI w obliczeniach i księgowości

- Cała logika finansowa i podatkowa (obliczanie ryczałtu, progi składki zdrowotnej **60 000 zł** i **300 000 zł**, przeliczniki kursów NBP, walidacje danych oraz serializacja XML) musi być w **100% deterministycznym kodem TypeScript** w katalogu `src/domain/`.
- **AI nigdy nie liczy kwot, sum, podatków ani sum kontrolnych.**
- Ewentualne przyszłe funkcje AI (np. odczyt faktur z PDF lub zdjęć) mogą służyć wyłącznie do wstępnego podpowiadania pól formularza — zawsze z obowiązkiem ręcznego sprawdzenia i zatwierdzenia przez użytkownika. Klucze API nigdy nie mogą trafiać do kodu działającego w przeglądarce.

---

## 6. Zasada 4 — Obowiązkowe testy automatyczne (logika i XML)

- Każda część logiki domenowej (`src/domain/`) musi być pokryta testami automatycznymi w **Vitest**.
- **Obowiązkowe scenariusze testowe:**
  1. Brak błędów zaokrągleń groszowych (testy sumowania wielu kwot z groszami).
  2. Rozwijanie faktur wielostawkowych na odpowiednią liczbę węzłów `<EWPWiersz>` i zgodność `LiczbaWierszy`.
  3. Poprawna obsługa korekt z kwotami ujemnymi.
  4. Pomijanie wpisów anulowanych i wierszy zerowych (`K_8 = 0.00`).
  5. Blokada wpisywania numeru PESEL w pole `K_7` oraz sprawdzanie formatu NIP i KSeF (`K_5`).
  6. Pomijanie `K_5`, `K_6`, `K_7` dla raportów z kasy fiskalnej i dowodów wewnętrznych.
  7. Poprawne prefiksy przestrzeni nazw (`etd:` w `OsobaFizyczna` vs domyślna przestrzeń `tns` w `OsobaNiefizyczna`, obecność/brak `Kasowy_PIT`).
  8. Poprawne escapowanie znaków specjalnych XML oraz obsługa polskich znaków UTF-8.
  9. Dokładna zgodność sum kontrolnych `EWPCtrl` (`LiczbaWierszy` i `SumaPrzychodow`).
  10. Walidacja wygenerowanego XML względem oficjalnego pliku `Struktura_Schemat_JPK_EWP(4)_v1-0.xsd`.
- **Definicja ukończenia etapu:** Etap uznajemy za gotowy wyłącznie wtedy, gdy przechodzą wszystkie testy automatyczne oraz sprawdzanie typów TypeScript (`strict`).

---

## 7. Zasada 5 — Prywatność, strażniki podatkowe i praca z Git

- **Local-First i bezpieczeństwo:** Dane księgowe pozostają lokalnie na urządzeniu użytkownika (`IndexedDB`). Aplikacja musi wspierać eksport/import kopii zapasowej JSON (do pliku lub wybranego folderu, z opcjonalnym szyfrowaniem hasłem AES-256 oraz opcjonalnym zapisem na Dysku Google wyłącznie w zakresie plików utworzonych przez aplikację — `drive.file`) oraz prowadzić niezmienny dziennik zmian (`AuditLog`) dla zachowania rzetelności ewidencji.
- **Strażniki merytoryczne (Guardrails):** Aplikacja aktywnie chroni użytkownika przed typowymi błędami:
  - ostrzega przed duplikatami numerów dowodów (w tym przed podwójnym ujęciem faktury do paragonu),
  - przypomina, że faktura zaliczkowa nie tworzy przychodu na ryczałcie (przychód powstaje z faktury końcowej),
  - wykrywa wpisanie PESEL-u zamiast NIP,
  - pilnuje numeru KSeF dla faktur KSeF oraz blokuje pola `K_5`–`K_7` dla kasy fiskalnej i DW,
  - przypomina o terminie **20. dnia miesiąca** (zarówno na zapłatę ryczałtu, jak i uzupełnienie ewidencji za poprzedni miesiąc).
- **Praca z Git (punkty zapisu):** Pracujemy etapami. Po każdym zakończonym i zweryfikowanym kroku tworzymy punkt zapisu (commit) w Git z jasnym opisem po polsku. Nie tworzymy kodu aplikacji bez wyraźnego przejścia do kolejnego etapu za zgodą użytkownika.

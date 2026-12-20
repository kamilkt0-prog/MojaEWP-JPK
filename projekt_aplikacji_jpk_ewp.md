# Projekt aplikacji do Ewidencji Przychodów i generowania `JPK_EWP(4)` (Ryczałt 2027)

> [!IMPORTANT]
> **Stan prawny zweryfikowany na grudzień 2026 r.** (źródła: `podatki.gov.pl`, Dziennik Ustaw, oficjalna broszura MF dla `JPK_EWP(4)`). Dokument ma charakter techniczno-architektoniczny i nie zastępuje indywidualnej porady podatkowej.

---

## 1. Wnioski z analizy załączników i Deep Research (źródła Ministerstwa Finansów)

### 1.1. Porównanie trzech źródeł: stary arkusz vs nowy wzór (2025/2026) vs XML `JPK_EWP(4)`

Zestawienie [pasted.png](file:///home/antigravity/upload/a812708d-ce31-40e3-aa5b-b1e9022d40b5/pasted.png), [Zrzut_ekranu_2026-12-20_110100.png](file:///home/antigravity/upload/a812708d-ce31-40e3-aa5b-b1e9022d40b5/Zrzut_ekranu_2026-12-20_110100.png) oraz [Broszura_informacyjna_dot_JPK_EWP_(4)_ocred_(1).pdf](file:///home/antigravity/upload/a812708d-ce31-40e3-aa5b-b1e9022d40b5/Broszura_informacyjna_dot_JPK_EWP_(4)_ocred_(1).pdf) pokazuje kluczową zmianę, którą musi obsłużyć Twoja aplikacja:

| Cecha | Stary wzór ([pasted.png](file:///home/antigravity/upload/a812708d-ce31-40e3-aa5b-b1e9022d40b5/pasted.png), 2022) | Nowy wzór urzędowy ([Zrzut_ekranu_2026-12-20_110100.png](file:///home/antigravity/upload/a812708d-ce31-40e3-aa5b-b1e9022d40b5/Zrzut_ekranu_2026-12-20_110100.png), Dz.U. 2025 poz. 1294) | Struktura XML `JPK_EWP(4)` (v1-0, od 01.01.2026) |
| :--- | :--- | :--- | :--- |
| Liczba kolumn / pól wiersza | 15 kolumn (przestarzałe) | **17 kolumn** (obowiązuje od 01.01.2026) | **10 pól** (`K_1`–`K_10`) w węźle `EWPWiersz` |
| Numer KSeF faktury | Brak | **Kolumna 4** (*numer identyfikujący fakturę w KSeF*) | **`K_5`** (opcjonalne w XSD, merytorycznie wymagane dla faktur KSeF) |
| Identyfikator kontrahenta | Brak | **Kolumna 6** (*Identyfikator podatkowy kontrahenta* z kodem kraju) | Rozbite na **`K_6`** (kod kraju ISO) i **`K_7`** (NIP kontrahenta) |
| Stawki ryczałtu | 9 osobnych kolumn (5–13) | 9 osobnych kolumn (7–15): `17%, 15%, 14%, 12,5%, 12%, 10%, 8,5%, 5,5%, 3%` | Jedna para pól na wiersz: **`K_8`** (kwota) + **`K_9`** (stawka ze słownika) |
| Faktura z kilkoma stawkami | Jeden wiersz, kwoty w kilku kolumnach | Jeden wiersz, kwoty w kilku kolumnach | **Wiele wierszy `EWPWiersz`** (wyjaśnienia MF z marca 2026 r.: powiela się `K_1`–`K_7` i `K_10`, podając odrębne `K_8` i `K_9`) |
| Metoda kasowa PIT | Brak | Ewidencja uzupełniająca | **`Podmiot1/Kasowy_PIT`** (`1` = TAK, brak elementu = NIE) |
| Podsumowania | Kolumna 14 + sumy ręczne | Kolumna 16 + podsumowanie strony / przeniesienie / narastająco | Węzeł **`EWPCtrl`** (`LiczbaWierszy`, `SumaPrzychodow`) |

> [!NOTE]
> Ciekawostka z [pasted.png](file:///home/antigravity/upload/a812708d-ce31-40e3-aa5b-b1e9022d40b5/pasted.png): przykładowy arkusz ma błąd merytoryczny w nagłówku (*ALFA sp. z o.o.*) — spółki z o.o. podlegają pod CIT i nie rozliczają się ryczałtem od przychodów ewidencjonowanych PIT (z ryczałtu korzystają JDG, przedsiębiorstwa w spadku oraz spółki cywilne/jawne osób fizycznych).

---

### 1.2. Kluczowe ustalenia prawne z Deep Research (stan na 20 grudnia 2026 r.)

1. **Harmonogram `JPK_EWP(4)` — bez odroczenia dla zwolnionych z VAT i kwartalnych (`JPK_V7K`):**
   - Od **1 stycznia 2026 r.** obowiązek dotyczy ryczałtowców składających miesięczne `JPK_V7M` (pierwszy plik za 2026 r. do **30 kwietnia 2027 r.**).
   - Od **1 stycznia 2027 r.** obowiązek obejmuje **wszystkich pozostałych ryczałtowców** (rozliczających VAT kwartalnie `JPK_V7K` oraz zwolnionych z VAT). Mimo sierpniowych projektów MF resort wycofał się w listopadzie 2026 r. z odroczenia dla firm zwolnionych z VAT.
   - **Pierwsza wysyłka za 2027 r.:** do **2 maja 2028 r.** (ponieważ 30 kwietnia 2028 r. to niedziela, a 1 maja to święto; termin jest powiązany z PIT-28 — art. 15 ust. 12 w zw. z art. 21 ust. 2 pkt 2 ustawy o ryczałcie). *Uwaga:* nowelizacja z 15 maja 2026 r. (Dz.U. poz. 779), która wydłużyła termin do 31 lipca, dotyczy **wyłącznie ksiąg rachunkowych**, nie ryczałtu!
   - **Jeden plik na cały rok + tryb na żądanie:** rocznego `JPK_EWP(4)` nie dzieli się na miesiące (`CelZlozenia = 1`, korekta `= 2`). Natomiast urząd skarbowy może w trakcie roku zażądać ewidencji za wybrany okres (`CelZlozenia = 0`, art. 193a Ordynacji podatkowej) — aplikacja musi więc umieć wygenerować plik zarówno za cały rok, jak i za dowolny przedział dat!

2. **Świeża zmiana z 15 grudnia 2026 r. — zwolnienie z `JPK_ST(1)` na lata 2026–2028:**
   - Rozporządzeniem Ministra Finansów i Gospodarki z 10 grudnia 2026 r. (**Dz.U. 2026 poz. 1697**, obowiązującym od **16 grudnia 2026 r.**) ryczałtowcy zostali **zwolnieni z obowiązku prowadzenia w programie komputerowym i przesyłania pliku `JPK_ST(1)`** (wykazu środków trwałych oraz WNiP) za lata **2026–2028**.
   - **Co to oznacza dla Twojej aplikacji:** w wersji v1 (na 2027 r.) **nie musisz budować generatora XML `JPK_ST(1)`**, co drastycznie upraszcza MVP. Sam wykaz środków trwałych nadal jednak trzeba prowadzić (np. w prostej zakładce lub osobno), bo obowiązek wysyłki `JPK_ST` wraca od 2029 r.

3. **Bieżące prowadzenie ewidencji i rygor terminu 20. dnia miesiąca:**
   - Zgodnie z rozporządzeniem MFiG z 6 września 2025 r. (**Dz.U. 2025 poz. 1294**, § 6) zapisy w ewidencji przychodów należy wprowadzać **na bieżąco — najpóźniej do 20. dnia każdego miesiąca za miesiąc poprzedni**. Przepisywanie zeszytu w kwietniu kolejnego roku narusza wymóg elektronicznego prowadzenia księgi.
   - Ewidencja musi być **rzetelna i niewadliwa** (§ 3) — aplikacja powinna prowadzić **dziennik zmian (audit log)**, aby chronologia wpisów i ewentualne korekty były w pełni przejrzyste.

4. **Pułapki merytoryczne, przed którymi aplikacja powinna chronić użytkownika:**
   - **KSeF od 1 stycznia 2027 r.:** najmniejsze firmy (dotychczas korzystające z progu wyłączenia do 10 000 zł/mies. w 2026 r.) wchodzą w obowiązkowy KSeF właśnie 1 stycznia 2027 r. Numer KSeF musi trafić do pola **`K_5`**, a numer faktury wystawcy do **`K_4`**.
   - **NIP zamiast PESEL:** według stanowiska MF z lutego 2026 r. w polu `K_7` wpisuje się **NIP kontrahenta (firmy)**, **nie PESEL** osoby fizycznej nieprowadzącej działalności. Dla sprzedaży na podstawie **dowodu wewnętrznego** lub **raportu z kasy fiskalnej** pól `K_6` i `K_7` **nie wypełnia się** (przypis 1 do wzoru Dz.U. 2025 poz. 1294).
   - **Zakaz podwójnego ujmowania faktury do paragonu (§ 4 ust. 6):** sprzedaż nabita na kasę fiskalną, do której wystawiono fakturę, nie może zostać wpisana drugi raz z faktury.
   - **Faktury zaliczkowe:** zaliczka nie jest przychodem na ryczałcie — przychód powstaje z faktury końcowej/rozliczeniowej (w pełnej kwocie zamówienia, nie tylko w kwocie pozostałej do dopłaty).
   - **Waluty obce:** przeliczenie na PLN według **średniego kursu NBP z ostatniego dnia roboczego poprzedzającego dzień uzyskania przychodu (`K_3`)** (często inny niż kurs dla VAT!).
   - **Kod urzędu skarbowego (`KodUrzedu`):** zawsze urząd właściwy dla **PIT (miejsce zamieszkania)**, nawet jeśli VAT rozliczasz w innym urzędzie.
   - **Brak wierszy zerowych:** anulowana faktura nie powinna tworzyć `EWPWiersz` z `K_8 = 0.00`.
   - **Wysyłka i UPO:** gotowy, zwalidowany plik XML (limit w Klient JPK WEB: **100 MB**) przesyła się bezpłatnie przez oficjalną aplikację MF **Klient JPK WEB** (`e-mikrofirma.mf.gov.pl/jpk-client`) i podpisuje **Profilem Zaufanym**, **danymi autoryzującymi** (dla JDG — kwota przychodu z PIT sprzed 2 lat) lub **podpisem kwalifikowanym**, po czym pobiera się i archiwizuje **UPO** (jedyny prawny dowód złożenia).

---

## 2. Architektura aplikacji i model danych

### 2.1. Założenia architektoniczne (dlaczego taka konstrukcja)

Dla małego przedsiębiorcy na ryczałcie najlepszy jest model **Local-First PWA** (aplikacja webowa uruchamiana na komputerze i telefonie jak natywny program, z danymi bezpiecznie zapisywanymi lokalnie i opcjonalnym szyfrowanym backupem / synchronizacją):
- **Prywatność danych finansowych:** dane o przychodach i kontrahentach nie muszą opuszczać urządzenia użytkownika.
- **100% deterministyczne obliczenia i XML:** wszystkie sumy, podatki, kursy NBP i generowanie XML są liczone czystym, przetestowanym kodem TypeScript — **zero halucynacji LLM w księgowości**.
- **Wygoda desktop + mobile:** księgowanie i eksport XML są najwygodniejsze na dużym ekranie (desktop/tablet), a szybki podgląd podatku do zapłaty do 20. dnia miesiąca, progu składki zdrowotnej (60 tys. / 300 tys. zł) czy dodanie zdjęcia/numeru dowodu w biegu świetnie sprawdza się jako PWA na telefonie.

```mermaid
flowchart TD
    subgraph UI["Warstwa UI (React + TypeScript + Tailwind, Responsive PWA)"]
        Dash["Pulpit i Terminarz (Podatek, Progi ZUS, Termin 20.)"]
        Ledger["Ewidencja Przychodów (Widok nowoczesny + Tabela 17-kol.)"]
        QuickAdd["Szybki wpis / Import KSeF XML / OCR AI"]
        Export["Centrum JPK_EWP(4) (Walidator + Eksport XML + Archiwum UPO)"]
        Settings["Profil Podatnika, Stawki, Backup JSON"]
    end

    subgraph Domain["Silnik Domenowy (Czysty TypeScript + testy Vitest)"]
        Calc["Kalkulator Ryczałtu i Progów Zdrowotnych (Decimal/Grosze)"]
        Rules["Reguły Podatkowe (Duplikaty, KSeF, Paragon, Zaliczki, Chronologia)"]
        NbpSvc["Przelicznik Walut (Tabela A NBP: dzień roboczy przed K_3)"]
        XmlGen["Generator XML JPK_EWP(4) v1-0 (Rozwijanie wielostawkowych wierszy)"]
        XsdVal["Walidator Reguł XSD + Sumy Kontrolne EWPCtrl"]
    end

    subgraph Storage["Warstwa Danych (Local-First)"]
        IDB[("IndexedDB (Dexie.js): Wpisy, Kontrahenci, AuditLog, Archiwum JPK/UPO")]
        Backup["Eksport / Import Szyfrowanego Backupu JSON"]
    end

    subgraph External["Integracje Zewnętrzne (Opcjonalne / v1.5–v2)"]
        NBP["API NBP (api.nbp.pl — kursy średnie)"]
        GUS["Biała Lista VAT / API MF (uzupełnianie po NIP)"]
        KSeF["Import faktur KSeF (XML FA(3) lub API KSeF)"]
        Gemini["Gemini API Proxy (opcjonalny OCR/parsowanie PDF — nigdy do sumowania!)"]
        MF["Klient JPK WEB (MF) — Podpis i Wysyłka -> UPO"]
    end

    UI --> Domain
    Domain --> Storage
    NbpSvc -.-> NBP
    QuickAdd -.-> GUS
    QuickAdd -.-> KSeF
    QuickAdd -.-> Gemini
    Export -->|"Gotowy JPK_EWP_2027.xml"| MF
    MF -.->|"Zapisz potwierdzenie UPO"| IDB
```

### 2.2. Rekomendowany stos technologiczny
- **Frontend & PWA:** `React 19` + `TypeScript` (tryb `strict`) + `Vite` + `Tailwind CSS` + `vite-plugin-pwa`.
- **Arytmetyka finansowa:** wszystkie kwoty w bazie i obliczeniach trzymane jako **liczby całkowite w groszach (`integer`, np. `58706` = `587.06 PLN`)** albo przez bibliotekę `decimal.js` — eliminuje błędy zmiennoprzecinkowe JavaScript (`0.1 + 0.2 !== 0.3`), które potrafią zepsuć sumę kontrolną `EWPCtrl/SumaPrzychodow` o 1 grosz!
- **Baza danych (Local-First):** `IndexedDB` przez `Dexie.js` (obsługuje indeksy po datach `K_3`, wyszukiwanie po NIP/numerze dowodu, przechowywanie plików UPO PDF/XML oraz niezmiennego logu audytowego `auditLog`).
- **Walidacja danych i XML:** `Zod` (walidacja formularzy i modeli domenowych) + deterministyczny serializer XML z pełnym escapowaniem znaków (`&`, `<`, `>`, `"`, `'`) i kodowaniem UTF-8 + wbudowany walidator zgodności ze schematem `JPK_EWP(4)_v1-0.xsd` (np. `libxml2-wasm` działający lokalnie w przeglądarce bez wysyłania pliku na żaden serwer!).
- **Wydruk urzędowy PDF:** czysty widok `@media print` (lub generator PDF po stronie klienta) generujący dokładnie 17-kolumnową tabelę z Dz.U. 2025 poz. 1294 z podsumowaniem strony, przeniesieniem i sumą narastającą — przydatne jako czytelny podgląd lub wydruk archiwalny.

---

### 2.3. Kluczowy model danych (jak pogodzić tabelę 17-kolumnową z XML `JPK_EWP(4)`)

Sercem aplikacji jest **rozdzielenie logicznego dokumentu przychodu od jego technicznej projekcji do XML**:

```typescript
// Stawki ze słownika JPK_EWP(4) (zawsze kropka jako separator dziesiętny)
type RyczaltRate = '17' | '15' | '14' | '12.5' | '12' | '10' | '8.5' | '5.5' | '3';

type DocumentType =
  | 'INVOICE_KSEF'      // Faktura ustrukturyzowana KSeF (wymaga K_5 + K_6/K_7 dla B2B)
  | 'INVOICE_NON_KSEF'  // Faktura spoza KSeF (np. zagraniczna, B2C)
  | 'FISCAL_REPORT'     // Raport okresowy/dobowy z kasy (K_6 i K_7 puste!)
  | 'INTERNAL_DOC'      // Dowód wewnętrzny (K_6 i K_7 puste!)
  | 'CORRECTION';       // Faktura korygująca (kwota może być ujemna)

interface RevenueLine {
  rate: RyczaltRate;        // -> K_9
  amountGrosze: number;     // Kwota przychodu w PLN w groszach -> K_8 (np. 112345 -> "1123.45")
  description?: string;     // Roboczy opis pozycji (np. "Usługi IT", "Sprzedaż towaru")
}

interface RevenueEntry {
  id: string;
  lp: number;                     // -> K_1 (ciągła numeracja w roku podatkowym)
  entryDate: string;              // -> K_2 (YYYY-MM-DD, data wpisu)
  revenueDate: string;            // -> K_3 (YYYY-MM-DD, data uzyskania przychodu)
  documentNumber: string;         // -> K_4 (max 256 znaków)
  documentType: DocumentType;
  ksefNumber?: string;            // -> K_5 (np. "1234567890-20270115-...")
  contractorCountryCode?: string; // -> K_6 (np. "PL", puste dla kasy/DW/B2C bez NIP)
  contractorTaxId?: string;       // -> K_7 (NIP bez kresek, nigdy PESEL!)
  contractorName?: string;        // Pole pomocnicze UI (nie trafia do XML)
  currency?: {                    // Opcjonalnie dla faktur walutowych
    code: 'EUR' | 'USD' | 'GBP' | string;
    foreignAmountCents: number;
    nbpRate: number;
    nbpTableNumber: string;
    nbpRateDate: string;          // Ostatni dzień roboczy przed revenueDate
  };
  lines: RevenueLine[];           // 1 lub więcej stawek!
  notes?: string;                 // -> K_10 (Uwagi, max 256 znaków)
  paymentReceivedDate?: string;   // Dla Kasowego PIT / rozliczeń kwartalnych
  status: 'ACTIVE' | 'CANCELLED'; // Anulowane nigdy nie trafiają jako K_8 = 0 do XML!
  createdAt: string;              // Audit trail (ISO timestamp)
  updatedAt: string;
}
```

#### Dlaczego ten model jest taki mocny:
1. **W widoku tabelarycznym (17 kolumn)** jeden obiekt `RevenueEntry` wyświetla się dokładnie jako **jeden wiersz** z kwotami rozłożonymi na kolumny `17%`…`3%` i kolumną `Ogółem`.
2. **Przy eksporcie XML `JPK_EWP(4)`** serializer automatycznie rozwija tablicę `lines` zgodnie z wytycznymi MF z marca 2026 r.:
   - jeśli `lines.length === 1` → 1 węzeł `<EWPWiersz>`,
   - jeśli `lines.length > 1` → `N` węzłów `<EWPWiersz>` z powielonymi `K_1`–`K_7` i `K_10` oraz właściwymi parami `(K_8, K_9)`,
   - węzeł `<EWPCtrl>` wylicza `LiczbaWierszy` jako liczbę wyemitowanych węzłów `<EWPWiersz>`, a `SumaPrzychodow` jako dokładną sumę wszystkich `K_8` (w groszach, sformatowaną z kropką).

### 2.4. Jak dokładnie wygląda generowany plik XML `JPK_EWP(4)`

Aplikacja generuje plik w kodowaniu `UTF-8` o strukturze zgodnej z broszurą MF:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<JPK xmlns="...oficjalny namespace ze schematu JPK_EWP(4)_v1-0.xsd..."
     xmlns:etd="http://crd.gov.pl/xml/schematy/dziedzinowe/mf/2022/01/05/eD/DefinicjeTypy/">
  <Naglowek>
    <KodFormularza kodSystemowy="JPK_EWP (4)" wersjaSchemy="1-0">JPK_EWP</KodFormularza>
    <WariantFormularza>4</WariantFormularza>
    <CelZlozenia>1</CelZlozenia>
    <DataWytworzeniaJPK>2028-04-10T10:15:00Z</DataWytworzeniaJPK>
    <DataOd>2027-01-01</DataOd>
    <DataDo>2027-12-31</DataDo>
    <KodUrzedu>0802</KodUrzedu>
  </Naglowek>
  <Podmiot1 rola="Podatnik">
    <OsobaFizyczna>
      <etd:NIP>1234567890</etd:NIP>
      <etd:ImiePierwsze>Jan</etd:ImiePierwsze>
      <etd:Nazwisko>Kowalski</etd:Nazwisko>
      <etd:DataUrodzenia>1985-05-10</etd:DataUrodzenia>
      <Email>jan@firma.pl</Email>
    </OsobaFizyczna>
    <!-- <Kasowy_PIT>1</Kasowy_PIT> tylko gdy wybrano metodę kasową -->
  </Podmiot1>
  <EWPWiersz>
    <K_1>1</K_1>
    <K_2>2027-01-15</K_2>
    <K_3>2027-01-15</K_3>
    <K_4>FV 001/01/2027</K_4>
    <K_5>1234567890-20270115-ABC123DEF456-01</K_5>
    <K_6>PL</K_6>
    <K_7>9876543210</K_7>
    <K_8>4500.00</K_8>
    <K_9>12</K_9>
  </EWPWiersz>
  <EWPCtrl>
    <LiczbaWierszy>1</LiczbaWierszy>
    <SumaPrzychodow>4500.00</SumaPrzychodow>
  </EWPCtrl>
</JPK>
```

> [!WARNING]
> **Kluczowy krok przy implementacji:** przed wdrożeniem generatora należy pobrać z oficjalnej strony `podatki.gov.pl` (sekcja *JPK_PD → Pliki do pobrania*) plik **`JPK_EWP(4)_v1-0.xsd`** oraz powiązane schematy słownikowe (`TKodUS`, `TKodKraju`, `TStawkaPodatku`) i wpiąć je bezpośrednio do testów automatycznych aplikacji! Gwarantuje to 100% zgodności `targetNamespace`, prefiksów i słowników z bramką Ministerstwa Finansów.

---

## 3. Nowoczesny UX/UI — od „zielonego arkusza” do spokojnej aplikacji księgowej

Stary wzór z [pasted.png](file:///home/antigravity/upload/a812708d-ce31-40e3-aa5b-b1e9022d40b5/pasted.png) zmusza użytkownika do przewijania 15–17 wąskich kolumn, z których 7 lub 8 jest przez cały rok puste (większość mikrofirm używa 1–2 stawek ryczałtu!). Nowoczesna aplikacja powinna odwrócić ten paradygmat: **codzienna praca w czystym, kontekstowym interfejsie**, a **widok 17-kolumnowej tabeli i XML generowany jednym kliknięciem na żądanie**.

### 3.1. Kierunek wizualny i ergonomia
- **Estetyka „Spokojny Fintech”:** jasne, czyste tło (`#F8FAFC`), białe karty z subtelnym obramowaniem, głęboki granat lub ciemna zieleń jako kolor główny (nawiązanie do zaufania i finansów, ale bez „urzędowej” ciężkości), **cyfry zawsze w kroju `tabular-nums`** (wyrównane kolumnowo do grosza).
- **Adaptacyjny układ:**
  - **Desktop (≥ 1024 px):** smukły lewy pasek nawigacji + szeroki obszar roboczy + wysuwany prawy panel boczny (*drawer*) do dodawania/edycji wpisu bez gubienia widoku tabeli.
  - **Mobile (PWA na telefonie):** dolna nawigacja (jak w FitRadek) z centralnym przyciskiem **`+ Dodaj przychód`**, czytelne karty zamiast szerokiej tabeli.
- **Inteligentne uproszczenie stawek:** w ustawieniach wybierasz „Moje ulubione stawki” (np. `8,5%` i `12%`). W formularzu szybkiego wpisu widzisz je jako **duże przyciski-pigułki (1 klik)**, a pozostałe 7 stawek jest schowane pod „Więcej stawek”.

### 3.2. Architektura 5 głównych ekranów

#### Ekran 1: **Pulpit (Dashboard) — „Czy mam wszystko pod kontrolą?”**
- **Karta bieżącego okresu (miesiąc / kwartał):**
  - Przychód w okresie, wyliczony **ryczałt do zapłaty** (z uwzględnieniem odliczenia składek ZUS społecznych i 50% składki zdrowotnej — jako pomocniczy kalkulator), oraz **odliczanie dni do 20. dnia następnego miesiąca** (termin zarówno zapłaty ryczałtu, jak i zamknięcia wpisów w ewidencji!).
- **Pasek progów składki zdrowotnej (roczny przychód narastająco):**
  - Wizualny wskaźnik postępu wobec progów **60 000 zł** i **300 000 zł** (oraz limitu ryczałtu kwartalnego / Kasowego PIT) — natychmiast widzisz, kiedy zbliżasz się do wyższego progu zdrowotnej!
- **Status gotowości `JPK_EWP(4)`:**
  - Zielona plakietka: *„Wszystkie 48 wpisów za 2027 r. spełnia wymogi XSD”* albo bursztynowy alert z bezpośrednim linkiem: *„2 wpisy wymagają uwagi (brak numeru KSeF / błędny format NIP)”*.

#### Ekran 2: **Ewidencja Przychodów (Dwutrybowy widok)**
Przełącznik w prawym górnym rogu: **`Widok nowoczesny`** | **`Widok urzędowy (17 kolumn)`**:
- **Widok nowoczesny:** przejrzysta lista/tabela bez pustych kolumn — w wierszu widać: `Lp.`, `Data przychodu (K_3)`, `Nr dowodu (K_4)` + plakietka `KSeF ✓` (z podglądem `K_5`), `Kontrahent + NIP`, **kolorowy badge stawki** (np. `12%`, albo `12% + 3%` dla wielostawkowych), `Kwota PLN`, `Status`.
- **Widok urzędowy (17 kolumn):** dokładne odwzorowanie załącznika z Dz.U. 2025 poz. 1294 z podsumowaniem miesiąca i przyciskiem **`Drukuj / Zapisz PDF`**.
- **Filtry jednym kliknięciem:** miesiąc, stawka, typ dokumentu (KSeF / Kasa / DW), „Tylko z ostrzeżeniami”.

#### Ekran 3: **Szybki wpis i inteligentny import (`+ Dodaj przychód`)**
Projektowany tak, aby dodanie typowej faktury trwało **poniżej 15 sekund**:
1. **Import z pliku XML faktury KSeF (`FA(3)`) (przeciągnij i upuść):** aplikacja sama wyczyta numer faktury (`K_4`), numer KSeF (`K_5`), datę sprzedaży (`K_3`), NIP i kod kraju nabywcy (`K_6`, `K_7`) oraz kwotę netto — Tobie zostaje tylko kliknięcie stawki ryczałtu (z zapamiętaną domyślną stawką dla danego kontrahenta!).
2. **Formularz ręczny z aktywnymi strażnikami (Guardrails):**
   - Wybór typu dokumentu na górze (4 kafelki: *Faktura KSeF*, *Faktura poza KSeF*, *Raport z kasy*, *Dowód wewnętrzny*).
   - Gdy wybierzesz *Raport z kasy* lub *Dowód wewnętrzny* → aplikacja **automatycznie ukrywa i blokuje pola `K_5`, `K_6`, `K_7`** (zgodnie z przypisem 1 do rozporządzenia!).
   - Gdy wpiszesz 11-cyfrowy numer w pole NIP → natychmiastowy komunikat: *„To wygląda na PESEL. W JPK_EWP podajemy tylko NIP firmy — dla konsumenta zostaw pole puste”*.
   - Gdy wybierzesz walutę obcą (np. `EUR`) → przycisk *„Pobierz kurs NBP”* automatycznie pobiera średni kurs z ostatniego dnia roboczego przed `K_3` i zapisuje numer tabeli NBP w notatce/metadanych.
   - Przycisk *„+ Rozbij na kolejną stawkę”* pozwala łatwo dodać drugą stawkę na tej samej fakturze (a aplikacja sama rozwinie ją na 2 wiersze w XML).
   - Ostrzeżenie przy próbie wpisania faktury z tym samym numerem co już istniejący (ochrona przed duplikatem i fakturą do paragonu).
3. *(Opcjonalnie w v1.5 — rola modeli Gemini)*: **„Wczytaj fakturę PDF / zdjęcie”** przez `gemini-3.8-flash` (Structured Outputs) — model wypełnia formularz roboczo, podświetlając pola na żółto do Twojego kliknięcia **„Zatwierdź”** (nigdy nie księguje w ciemno).

#### Ekran 4: **Centrum `JPK_EWP(4)` (Eksport, Walidacja, Archiwum UPO)**
Przejrzysty 4-krokowy kreator bez stresu:
1. **Zakres i cel złożenia:**
   - Domyślnie: *Roczna wysyłka obowiązkowa (`CelZlozenia = 1`, `2027-01-01` → `2027-12-31`)*,
   - Opcja: *Korekta roczna (`CelZlozenia = 2`)*,
   - Opcja: *Na żądanie urzędu skarbowego (`CelZlozenia = 0`, dowolny zakres dat)*.
2. **Automatyczny Audyt Przedwysyłkowy (Pre-flight Check):**
   - Walidacja techniczna XSD (wszystkie formaty, słowniki, kodowanie UTF-8),
   - Sprawdzenie sum kontrolnych `EWPCtrl` co do grosza,
   - Kontrole merytoryczne (luki w chronologii, powtórzone dowody, brakujące numery KSeF dla faktur B2B, daty `K_3` spoza wybranego okresu, kod US właściwy dla PIT).
   - Każdy błąd ma przycisk **„Napraw wpis”**, który przenosi dokładnie do problematycznego wiersza.
3. **Pobranie XML + Instrukcja wysyłki (1-2-3):**
   - Podgląd statystyk pliku (liczba wierszy XML, rozbicie przychodu wg stawek gotowe do przepisania do **PIT-28**!),
   - Przycisk **`Pobierz JPK_EWP_2027.xml`**,
   - Bezpośredni link do **Klient JPK WEB** (`e-mikrofirma.mf.gov.pl/jpk-client`) z krótką checklistą podpisu (Profil Zaufany / dane autoryzujące).
4. **Sejf UPO i Historia:**
   - Po wysłaniu przeciągasz pobrany z MF plik **UPO** do aplikacji — zostaje trwale powiązany z konkretną wersją pliku XML (z sumą kontrolną SHA-256), a rok podatkowy otrzymuje status **`Wysłano i zamknięto ✓`**.

#### Ekran 5: **Ustawienia, Profil Podatnika i Bezpieczeństwo**
- Dane do węzła `Podmiot1` (osoba fizyczna / spółka, NIP z walidacją sumy kontrolnej, data urodzenia, wyszukiwarka 4-cyfrowego `KodUrzedu` ze słownika MF, przełącznik **Kasowy PIT**).
- Ulubione stawki ryczałtu + lista stałych kontrahentów (z przypisaną domyślną stawką).
- **Kopia zapasowa:** 1-klikowy eksport całej bazy do pliku JSON (z przypomnieniem co miesiąc po zamknięciu okresu) oraz podgląd **Dziennika zmian (Audit Log)**.
- *(W zakładce dodatkowej na przyszłość)*: prosty **Wykaz Środków Trwałych** (bez wysyłki JPK_ST w latach 2026–2028, ale gotowy na 2029 r.).

---

## 4. Plan budowy tej aplikacji w Antigravity z modelami Gemini

| Etap | Zakres prac | Zalecany model w Antigravity | Kryterium ukończenia („Done”) |
| :--- | :--- | :--- | :--- |
| **Faza 1: Fundament i XSD** | Inicjalizacja PWA (React + TS + Vite + Tailwind + `vite-plugin-pwa`), plik `GEMINI.md`, pobranie oficjalnego `JPK_EWP(4)_v1-0.xsd` i słowników (`KodUrzedu`, `KodKraju`), czysty silnik domenowy + serializer XML w `src/domain/`. | **Orchestrator** (Gemini 4 Neon + Helium) lub Gemini 4 Neon (High) | 100% testów jednostkowych Vitest (w tym wielostawkowe faktury, korekty ujemne, zaokrąglenia groszowe, walidacja wygenerowanego XML przeciwko oficjalnemu XSD). |
| **Faza 2: Baza i Ewidencja** | Warstwa `IndexedDB` (`Dexie.js`) + `AuditLog` + Backup JSON, Ekran *Ewidencja* (widok nowoczesny + 17-kolumnowy), *Szybki wpis* ze strażnikami (NIP vs PESEL, kasa/DW, waluty z API NBP, wielostawkowość). | **Orchestrator** (Neon + Helium) | Dodanie, edycja, korekta i filtracja wpisów działają płynnie offline; wyliczenia zgadzają się co do grosza. |
| **Faza 3: Pulpit i Centrum JPK** | *Pulpit* (podatek do 20., progi składki zdrowotnej 60k/300k, status JPK), *Centrum JPK_EWP(4)* (pre-flight check, podsumowanie pod PIT-28, eksport XML, sejf UPO), druk PDF 17 kolumn. | **Orchestrator** / Gemini 4 Helium | Wygenerowanie pełnego pliku XML za testowy rok i pozytywna walidacja w przeglądarce oraz w zewnętrznym walidatorze XSD / Klient JPK WEB. |
| **Faza 4: Automatyzacja KSeF / AI** *(opcjonalnie)* | Drag & drop importu faktur XML z KSeF (`FA(3)`), pobieranie danych kontrahenta po NIP (Biała Lista VAT) oraz opcjonalny skaner PDF/zdjęć przez proxy do **`gemini-3.8-flash`** (Structured Outputs). | **Orchestrator** | Import faktury KSeF wypełnia `K_3`, `K_4`, `K_5`, `K_6`, `K_7` i kwotę w 2 sekundy; klucz API nigdy nie trafia do frontendu. |
| **Faza 5: QA i Wdrożenie** | Testy E2E na desktopie i widoku mobilnym (390×844), audyt Lighthouse PWA, publikacja na HTTPS (np. Cloudflare Pages / Vercel / Firebase Hosting) i instalacja na telefonie/komputerze. | Gemini 4 Helium | Działająca aplikacja gotowa przed **1 stycznia 2027 r.** |

---

## 5. Źródła oficjalne użyte w analizie
- **Załączone dokumenty:** [Broszura_informacyjna_dot_JPK_EWP_(4)_ocred_(1).pdf](file:///home/antigravity/upload/a812708d-ce31-40e3-aa5b-b1e9022d40b5/Broszura_informacyjna_dot_JPK_EWP_(4)_ocred_(1).pdf) (MF, październik 2025), [Zrzut_ekranu_2026-12-20_110100.png](file:///home/antigravity/upload/a812708d-ce31-40e3-aa5b-b1e9022d40b5/Zrzut_ekranu_2026-12-20_110100.png) (Dz.U. 2025 poz. 1294), [pasted.png](file:///home/antigravity/upload/a812708d-ce31-40e3-aa5b-b1e9022d40b5/pasted.png).
- **Serwis Ministerstwa Finansów (`podatki.gov.pl`):** [JPK_PD – informacje podstawowe](https://podatki.gov.pl/podatki-firmowe/jednolity-plik-kontrolny/jpk_pd/jpk_pd), [Pliki do pobrania JPK_PD](https://podatki.gov.pl/podatki-firmowe/jednolity-plik-kontrolny/jpk_pd/pliki-do-pobrania-jpk_pd), [Bezpłatne narzędzia MF (Klient JPK WEB)](https://podatki.gov.pl/podatki-firmowe/jednolity-plik-kontrolny/jpk_pd/bezplatne-narzedzia).
- **Akty prawne:** Ustawa o zryczałtowanym podatku dochodowym (t.j. Dz.U. 2025 poz. 843 z późn. zm.), Rozporządzenie MFiG z 6 września 2025 r. w sprawie prowadzenia ewidencji przychodów (Dz.U. 2025 poz. 1294), Ustawa z 15 maja 2026 r. dot. UPL-1 dla JPK_PD (Dz.U. 2026 poz. 779), Rozporządzenie MFiG z 10 grudnia 2026 r. zwalniające ryczałt z `JPK_ST` za lata 2026–2028 (Dz.U. 2026 poz. 1697).

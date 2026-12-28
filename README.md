# MojaEWP-JPK

**Darmowa aplikacja PWA (*Local-First*) do prowadzenia Ewidencji Przychodów na ryczałcie, Wykazu Środków Trwałych i WNiP oraz generowania urzędowych plików XML (`JPK_EWP(4)` i `JPK_ST(1)`) i tabel PDF — bez rejestracji, bez serwera i bez abonamentu.**

[![Aplikacja na żywo](https://img.shields.io/badge/Uruchom_aplikacj%C4%99-Cloudflare_Pages-F38020?logo=cloudflarepages&logoColor=white)](https://mojaewp-jpk.pages.dev/)
[![Architektura](https://img.shields.io/badge/Architektura-Local--First_PWA-0F2942)](#dlaczego-local-first-prywatność-i-brak-serwera)
[![JPK_EWP(4)](https://img.shields.io/badge/JPK__EWP(4)-v1--0_XSD-0D9488)](#najważniejsze-funkcje)
[![JPK_ST(1)](https://img.shields.io/badge/JPK__ST(1)-v1--2_EWP-0D9488)](#najważniejsze-funkcje)
[![Testy](https://img.shields.io/badge/Testy_Vitest-100%2F100_przesz%C5%82o-16A34A)](#architektura-i-bezpieczeństwo-obliczeń)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](#uruchomienie-lokalne-i-własna-publikacja)

> **Otwórz aplikację od razu w przeglądarce (komputer i telefon):**
> 👉 **[https://mojaewp-jpk.pages.dev/](https://mojaewp-jpk.pages.dev/)**

---

## Spis treści

1. [Dla kogo jest ta aplikacja?](#dla-kogo-jest-ta-aplikacja)
2. [Dlaczego Local-First? Prywatność i brak serwera](#dlaczego-local-first-prywatność-i-brak-serwera)
3. [Najważniejsze funkcje](#najważniejsze-funkcje)
4. [Instrukcja obsługi krok po kroku](#instrukcja-obsługi-krok-po-kroku)
5. [Instalacja na telefonie i praca offline (PWA)](#instalacja-na-telefonie-i-praca-offline-pwa)
6. [Kopia zapasowa i bezpieczeństwo danych](#kopia-zapasowa-i-bezpieczeństwo-danych)
7. [Architektura i bezpieczeństwo obliczeń](#architektura-i-bezpieczeństwo-obliczeń)
8. [Uruchomienie lokalne i własna publikacja](#uruchomienie-lokalne-i-własna-publikacja)
9. [Nota prawna (Disclaimer)](#nota-prawna-disclaimer)

---

## Dla kogo jest ta aplikacja?

**MojaEWP-JPK** powstała dla polskich przedsiębiorców rozliczających się **ryczałtem od przychodów ewidencjonowanych** — zarówno jednoosobowych działalności gospodarczych (**JDG**), jak i **spółek cywilnych oraz jawnych**.

Aplikacja działa według zasady **„prosta na start, uniwersalna po jednym kliknięciu w Ustawieniach”**: na co dzień pokazuje tylko to, czego potrzebujesz (np. Twoją główną stawkę ryczałtu), a opcjonalne funkcje (kasa fiskalna, waluty obce i kursy NBP, Kasowy PIT) włączasz tylko wtedy, gdy ich używasz.

---

## Dlaczego Local-First? Prywatność i brak serwera

> [!IMPORTANT]
> **Twoje dane księgowe nigdy nie opuszczają Twojego urządzenia.**
> Aplikacja nie ma centralnego serwera, nie wymaga zakładania konta i nie zbiera żadnych danych o Twoich przychodach, kontrahentach ani NIP.

- **Pełna prywatność:** Cała baza danych (ewidencja przychodów, wykaz środków trwałych, ustawienia firmy, Sejf UPO i dziennik zmian) jest zapisywana wyłącznie lokalnie w pamięci Twojej przeglądarki (`IndexedDB`).
- **Model udostępnienia „bezobsługowego”:** Host aplikacji (np. Cloudflare Pages) serwuje wyłącznie sam kod programu. Nawet jeśli z tego samego linku korzysta 10 000 przedsiębiorców, każdy ma swoją odizolowaną bazę na własnym urządzeniu.
- **Brak ryzyka wycieku bazy klientów:** Ponieważ aplikacja nie posiada serwerowej bazy danych użytkowników, Twoje faktury nie są nigdzie przesyłane ani przechowywane w chmurze dostawcy.

> [!WARNING]
> **Pamiętaj o regularnej kopii zapasowej (JSON)!**
> Wyczyszczenie danych przeglądarki, zmiana komputera lub zgubienie telefonu usuwa lokalną bazę. Raz w miesiącu (lub po większych zmianach) kliknij **Ustawienia → Eksportuj kopię zapasową JSON** — możesz ją zapisać na dysku, zaszyfrować własnym hasłem (AES-256) lub wysłać bezpośrednio na własny Dysk Google.

---

## Najważniejsze funkcje

| Moduł | Co potrafi |
|---|---|
| **Pulpit kontrolny** | Roczny przychód dla bieżącego roku, pasek progów składki zdrowotnej (**60 000 zł** / **300 000 zł**), kalkulator **szacowanego ryczałtu** za poprzedni miesiąc/kwartał (z odliczeniem 100% składek społecznych i 50% składki zdrowotnej ZUS), najbliższy termin 20. dnia miesiąca z automatycznym przesunięciem wg **art. 12 § 5 OP** (weekendy + polskie święta) oraz status gotowości JPK. |
| **Szybki wpis + Import KSeF** | Ręczne dodawanie dokumentów (faktura KSeF, faktura poza KSeF / zagraniczna / B2C bez NIP, korekta na minus, dowód wewnętrzny, opcjonalnie raport z kasy), **import XML faktur KSeF (`FA(2)` / `FA(3)`) metodą przeciągnij i upuść**, rozbicie jednej faktury na kilka stawek ryczałtu, pobieranie średniego kursu NBP z ostatniego dnia roboczego przed datą przychodu (`K_3`) oraz aktywne strażniki błędów (m.in. blokada PESEL w polu NIP i ostrzeżenie o duplikatach). |
| **Ewidencja Przychodów** | Dwa widoki: **nowoczesna lista** oraz **urzędowa tabela 17-kolumnowa** (zgodna z Dz.U. 2025 poz. 1294). Filtrowanie po **Roku** (obsługa wieloletnia 2026–2028+), **Miesiącu**, typie dokumentu i stawce; pełna edycja wpisu z podglądem zmian, anulowanie/przywracanie, wydruk oraz eksport gotowego pliku **PDF (A4 poziomo, UTF-8)**. |
| **Środki trwałe i WNiP (`JPK_ST(1)`)** | Prowadzenie wykazu środków trwałych oraz wartości niematerialnych i prawnych (węzeł `EWP`, pola `F_1`–`F_16`, obsługa ulepszeń i zbyć/likwidacji z wielokrotnymi numerami KSeF `F_15`), eksport XML zgodnego ze schematem **`JPK_ST(1)` v1-2** oraz pobranie **urzędowej tabeli PDF (11 kolumn)**.* |
| **Centrum JPK i Sejf UPO** | Wybór roku podatkowego i trybu wysyłki (`1` — roczne, `2` — korekta, `0` — na żądanie US za dowolny okres), **audyt przedwysyłkowy** z przyciskiem *„Napraw wpis”*, gotowe **zestawienie stawek pod PIT-28**, eksport plików XML zgodnych w 100% z oficjalnymi schematami XSD MF (z automatycznym rozwijaniem faktur wielostawkowych na osobne węzły `<EWPWiersz>`) oraz **Sejf UPO** z sumą kontrolną SHA-256. |
| **Kopia zapasowa i Dziennik zmian** | 1-klikowy eksport/import kopii JSON (do pliku lub wybranego folderu na dysku), opcjonalne **szyfrowanie kopii hasłem (AES-256-GCM)**, opcjonalne połączenie z własnym **Dyskiem Google** (`drive.file` — dostęp wyłącznie do plików utworzonych przez aplikację) oraz Dziennik zmian (*Audit Log*). |

*\*Zgodnie z rozporządzeniem MFiG z 10 grudnia 2026 r. (Dz.U. 2026 poz. 1697) ryczałtowcy są zwolnieni z obowiązku wysyłki pliku `JPK_ST(1)` za lata 2026–2028, jednak sam obowiązek bieżącego prowadzenia wykazu pozostaje w mocy — stąd pełne wsparcie XML i PDF w aplikacji.*

---

## Instrukcja obsługi krok po kroku

### Krok 1: Pierwsze uruchomienie i wyczyszczenie danych przykładowych
1. Otwórz aplikację pod adresem **[https://mojaewp-jpk.pages.dev/](https://mojaewp-jpk.pages.dev/)**.
2. Na start zobaczysz kilka **przykładowych wpisów testowych** (z żółtym paskiem informacyjnym u góry), abyś mógł bezpiecznie obejrzeć wygląd pulpitu, tabel i raportów PDF.
3. Gdy będziesz gotowy do wprowadzania prawdziwych danych swojej firmy, wejdź w **Ustawienia** → na dole w sekcji kopii zapasowej kliknij **„Wyczyść wszystkie wpisy”** (usuwa dane testowe z Ewidencji, Środków trwałych i Dziennika zmian).

### Krok 2: Konfiguracja profilu firmy (Kreator — 1 minuta)
1. Kliknij przycisk **„Kreator firmy”** w górnym pasku (lub **Ustawienia → Uruchom kreator**).
2. Wybierz i uzupełnij po kolei:
   - **Formę działalności:** `JDG (osoba fizyczna)` albo `Spółka cywilna / jawna`.
   - **Profil firmy:** NIP (z automatyczną kontrolą poprawności), imię, nazwisko i datę urodzenia (lub nazwę spółki), opcjonalny e-mail/telefon oraz **Urząd Skarbowy właściwy dla PIT** (wyszukiwarka po mieście lub 4-cyfrowym kodzie `KodUrzedu`).
   - **Częstotliwość rozliczania ryczałtu:** miesięcznie lub kwartalnie.
   - **Główne stawki ryczałtu:** zaznacz te, których używasz najczęściej (pozostałe są zawsze pod ręką w formularzu).
   - **Dodatkowe moduły** *(opcjonalnie)*: Kasa fiskalna, Waluty obce i kursy NBP, Kasowy PIT.
3. *(Opcjonalnie)* W zakładce **Ustawienia** w sekcji **Odliczenie ZUS** wpisz miesięczne kwoty swoich składek społecznych i składki zdrowotnej — Pulpit zacznie automatycznie pokazywać szacowany ryczałt już po ustawowych odliczeniach.

### Krok 3: Dodawanie przychodów (ręcznie lub z pliku XML KSeF)
1. Kliknij **„+ Dodaj przychód”** (zakładka *Szybki wpis*).
2. **Sposób A — Import z KSeF:** przeciągnij i upuść plik XML faktury z KSeF (`FA(2)` / `FA(3)`). Aplikacja sama uzupełni numer faktury, daty, NIP, numer KSeF i kwotę — pozostaje Ci wybrać stawkę ryczałtu i kliknąć **Zapisz**.
3. **Sposób B — Wpis ręczny:** wybierz typ dokumentu (faktura KSeF, poza KSeF, korekta na minus, dowód wewnętrzny lub raport z kasy), wpisz datę przychodu (`K_3`), numer dowodu i kwotę. Jeśli faktura obejmuje kilka stawek ryczałtu, kliknij **„Dodaj kolejną stawkę”** — w tabeli będzie to 1 wiersz, a przy eksporcie XML aplikacja sama rozwinie go zgodnie z wymogami MF.
4. Dla faktur w walucie obcej (po włączeniu modułu w Ustawieniach) kliknij **„Pobierz kurs NBP”**, aby przeliczyć kwotę według oficjalnego średniego kursu z ostatniego dnia roboczego przed `K_3`.

### Krok 4: Przeglądanie Ewidencji, wydruk i pobieranie PDF
1. Wejdź w zakładkę **Ewidencja**.
2. Wybierz z list rozwijanych **Rok** oraz **Miesiąc** (albo *Cały rok*).
3. Możesz przełączać się między **Widokiem nowoczesnym** a **Tabelą urzędową (17 kol.)**, edytować lub anulować błędny wpis (anulowane pozycje nie wchodzą do sum, PDF ani XML).
4. Kliknij **„Drukuj”** lub **„Pobierz PDF (17 kol.)”**, aby zapisać gotową urzędową tabelę A4 poziomo za wybrany miesiąc lub cały rok.

### Krok 5: Kontrola podatku i progów na Pulpicie
- **Przychód \<ROK\>:** łączny przychód aktywnych dokumentów w bieżącym roku + pasek postępu do progów składki zdrowotnej (**60 000 zł** i **300 000 zł**).
- **Szacowany ryczałt:** automatycznie liczy podatek wyłącznie za miesiąc (lub kwartał) poprzedzający najbliższy termin 20. dnia kolejnego miesiąca — z uwzględnieniem korekt, anulowań i opcjonalnego odliczenia ZUS.
- **Najbliższy termin:** pokazuje dokładną datę zapłaty podatku po przesunięciu z weekendów i świąt (art. 12 § 5 Ordynacji podatkowej).

### Krok 6: Prowadzenie Wykazu Środków Trwałych i WNiP
1. Wejdź w zakładkę **Środki trwałe (ST)** (na telefonie: *Majątek ST*).
2. Dodaj składniki majątku (środek trwały `ST` lub `WNiP`), podając datę nabycia, datę przyjęcia, sposób nabycia, stawkę amortyzacji i wartość początkową. W razie ulepszenia lub sprzedaży/likwidacji zaktualizuj wpis (w tym numery KSeF zbycia).
3. W dowolnym momencie pobierz urzędowy plik **PDF (11 kolumn)** lub wygeneruj XML **`JPK_ST(1)`** w Centrum JPK.

### Krok 7: Generowanie pliku XML do Urzędu Skarbowego i Sejf UPO
1. Wejdź w **Centrum JPK**, wybierz strukturę (**`JPK_EWP(4)`** albo **`JPK_ST(1)`**), **Rok podatkowy** oraz **Cel złożenia** (`1` — roczne, `2` — korekta, `0` — na żądanie US).
2. Sprawdź sekcję **Audyt przedwysyłkowy**. Jeśli aplikacja wykryje brakujące pole lub błąd formatu (np. błędny numer KSeF), kliknij **„Napraw wpis”**, aby od razu przejść do poprawy.
3. Skopiuj gotowe kwoty z **Zestawienia pod PIT-28** i kliknij **„Pobierz XML”**.
4. Po wysłaniu pliku do Ministerstwa Finansów i pobraniu potwierdzenia **UPO**, zapisz je w **Sejfie UPO** na dole ekranu — aplikacja powiąże UPO ze skrótem SHA-256 wysłanego pliku XML.

---

## Instalacja na telefonie i praca offline (PWA)

Aplikacja działa jak natywna aplikacja mobilna i po pierwszym otwarciu **działa w pełni offline** (poza opcjonalnym pobieraniem kursów NBP i synchronizacją z Dyskiem Google):

- **iPhone / iPad (Safari):** otwórz link aplikacji → stuknij ikonę *Udostępnij* (kwadrat ze strzałką w górę) → **Do ekranu początkowego**.
- **Android (Chrome):** otwórz link aplikacji → menu `⋮` → **Zainstaluj aplikację** / **Dodaj do ekranu głównego**.
- **Komputer (Chrome / Edge):** kliknij ikonę instalacji w prawym rogu paska adresu przeglądarki.

---

## Kopia zapasowa i bezpieczeństwo danych

W zakładce **Ustawienia → Kopia zapasowa** dostępne są 3 sposoby zabezpieczenia całej bazy (przychody, środki trwałe, ustawienia, Sejf UPO i dziennik zmian):

1. **Plik JSON na dysku:** szybkie pobranie jednego pliku `.json` i odtworzenie go w dowolnej przeglądarce (z pełną walidacją struktury przez `Zod`).
2. **Zapis do wybranego folderu:** 1-klikowy zapis prosto do wybranego folderu na komputerze (np. lokalnego folderu synchronizowanego z Google Drive lub OneDrive).
3. **Szyfrowanie hasłem (AES-256-GCM) i opcjonalny Dysk Google:** przed zapisem możesz zaszyfrować kopię własnym hasłem (Web Crypto API) lub podpiąć własny Dysk Google z minimalnym uprawnieniem `drive.file`.

---

## Architektura i bezpieczeństwo obliczeń

- **Zero błędów zaokrągleń (`float`):** wszystkie kwoty PLN w bazie, kalkulatorach, PDF i XML są przechowywane i liczone wyłącznie jako **liczby całkowite (`integer`) w groszach** (z użyciem `BigInt` przy stawkach procentowych i kursach walut). Stawki amortyzacji `F_9` są liczone w setnych procenta (`0–10000`).
- **100% deterministyczna logika (`src/domain/`):** obliczenia podatkowe, zaokrąglenia i generowanie XML są w pełni deterministycznym kodem TypeScript — bez użycia AI do liczenia kwot.
- **Zgodność z XSD potwierdzona testami:** 13 zestawów testów (**100 testów automatycznych w Vitest**), w tym weryfikacja generowanych plików XML bezpośrednio względem oficjalnych schematów Ministerstwa Finansów:
  - `Struktura_Schemat_JPK_EWP(4)_v1-0.xsd`
  - `Struktura_Schemat_JPK_ST(1)_v1-2.xsd`
- **Spójność XML ↔ PDF:** urzędowe tabele PDF korzystają dokładnie z tego samego silnika obliczeniowego w groszach co generator XML (100% zgodności co do grosza).

<details>
<summary><strong>Stos technologiczny i struktura katalogów</strong></summary>

- **Frontend & PWA:** React 19, TypeScript (`strict`), Vite 6, Tailwind CSS 4, `vite-plugin-pwa`, Lucide Icons
- **Baza i walidacja:** IndexedDB (`Dexie.js` v4), `Zod`, `fast-xml-parser`, `pdfmake`
- **Testy:** Vitest 3

```text
src/
├── components/     # Layout aplikacji (desktop + mobile) i Kreator firmy
├── db/             # Lokalna baza IndexedDB (Dexie v4: settings, entries, fixedAssets, auditLogs, upoVault)
├── domain/         # Czysta logika finansowa, terminy OP, walidatory, generatory XML JPK i PDF
│   └── __tests__/  # 13 plików testowych (100 testów jednostkowych i walidacja XSD)
├── pages/          # Ekrany: Pulpit, Ewidencja, Środki trwałe, Szybki wpis, Centrum JPK, Ustawienia
└── utils/          # Eksport PDF, kopia do folderu (File System Access API), Google Drive API
```

</details>

---

## Uruchomienie lokalne i własna publikacja

Wymagania: **Node.js 20+** (zalecane **Node.js 22**).

```bash
# 1. Pobranie repozytorium
git clone https://github.com/kamilkt0-prog/MojaEWP-JPK.git
cd MojaEWP-JPK

# 2. Instalacja zależności
npm install

# 3. Uruchomienie lokalnego podglądu (domyślnie http://localhost:5173)
npm run dev
```

Przydatne komendy:

```bash
npm run typecheck   # Sprawdzanie typów TypeScript (tryb strict)
npm test            # Uruchomienie 100 testów automatycznych (Vitest)
npm run build       # Budowanie wersji produkcyjnej PWA do katalogu dist/
```

### Darmowa publikacja na Cloudflare Pages (z GitHuba)
1. Połącz repozytorium w **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
2. Ustaw konfigurację budowania:
   - **Production branch:** `main`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Zmienna środowiskowa (zalecana):** `NODE_VERSION = 22`
3. Po kliknięciu **Save and Deploy** aplikacja jest dostępna pod darmowym adresem HTTPS `*.pages.dev` (z możliwością podpięcia własnej domeny) i aktualizuje się automatycznie przy każdym `git push`.

---

## Nota prawna (Disclaimer)

> [!CAUTION]
> **MojaEWP-JPK jest narzędziem pomocniczym** wspierającym bieżące prowadzenie ewidencji przychodów, wykazu środków trwałych oraz przygotowywanie plików w formatach `JPK_EWP(4)` i `JPK_ST(1)`.
>
> - Aplikacja **nie stanowi porady podatkowej, księgowej ani prawnej** w rozumieniu przepisów prawa.
> - **Pełną odpowiedzialność** za prawidłowość zakwalifikowania przychodów, dobór właściwych stawek ryczałtu, kwoty odliczeń ZUS oraz weryfikację wygenerowanych plików XML przed ich wysyłką do Urzędu Skarbowego ponosi wyłącznie przedsiębiorca.
> - Aplikacja jest udostępniana w stanie „tak jak jest” (*AS IS*), bez gwarancji jakiegokolwiek rodzaju — w razie wątpliwości podatkowych skonsultuj rozliczenie z doradcą podatkowym lub biurem rachunkowym.

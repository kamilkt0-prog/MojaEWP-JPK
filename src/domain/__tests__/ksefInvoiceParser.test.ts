import { describe, expect, it } from 'vitest';
import { parseKsefInvoiceXml } from '../ksefInvoiceParser';

describe('Parser faktur XML KSeF (FA(2) / FA(3))', () => {
  it('poprawnie odczytuje standardową fakturę FA(3) w PLN z prefiksami przestrzeni nazw i KSeF z nazwy pliku', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<fa:Faktura xmlns:fa="http://crd.gov.pl/wzor/2025/06/25/13775/">
  <fa:Naglowek>
    <fa:KodFormularza kodSystemowy="FA (3)" wersjaSchemy="1-0E">FA</fa:KodFormularza>
  </fa:Naglowek>
  <fa:Podmiot2>
    <fa:DaneIdentyfikacyjne>
      <fa:NIP>7740001454</fa:NIP>
      <fa:Nazwa>Bud-Instal Sp. z o.o.</fa:Nazwa>
    </fa:DaneIdentyfikacyjne>
    <fa:Adres>
      <fa:KodKraju>PL</fa:KodKraju>
    </fa:Adres>
  </fa:Podmiot2>
  <fa:Fa>
    <fa:KodWaluty>PLN</fa:KodWaluty>
    <fa:P_1>2027-03-10</fa:P_1>
    <fa:P_2>FV/15/2027</fa:P_2>
    <fa:P_6>2027-03-08</fa:P_6>
    <fa:P_13_1>12500.00</fa:P_13_1>
    <fa:P_15>15375.00</fa:P_15>
    <fa:RodzajFaktury>VAT</fa:RodzajFaktury>
    <fa:FaWiersz>
      <fa:NrWierszaFa>1</fa:NrWierszaFa>
      <fa:P_7>Roboty instalacyjne</fa:P_7>
      <fa:P_11>12500.00</fa:P_11>
    </fa:FaWiersz>
  </fa:Fa>
</fa:Faktura>`;

    const res = parseKsefInvoiceXml(
      xml,
      '5261040828-20270308-A1B2C3-D4E5F6-01.xml',
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.documentNumber).toBe('FV/15/2027');
    expect(res.data.revenueDate).toBe('2027-03-08');
    expect(res.data.documentType).toBe('INVOICE_KSEF');
    expect(res.data.ksefNumber).toBe('5261040828-20270308-A1B2C3-D4E5F6-01');
    expect(res.data.contractorCountryCode).toBe('PL');
    expect(res.data.contractorTaxId).toBe('7740001454');
    expect(res.data.contractorName).toBe('Bud-Instal Sp. z o.o.');
    expect(res.data.currencyCode).toBe('PLN');
    expect(res.data.netAmountGrosze).toBe(1_250_000);
    expect(res.data.descriptionHint).toBe('Roboty instalacyjne');
    expect(res.data.isAdvanceInvoice).toBe(false);
    expect(res.data.warnings).toHaveLength(0);
  });

  it('sumuje wiele pól netto P_13_* w groszach bez błędów zaokrągleń', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Faktura>
  <Podmiot2>
    <DaneIdentyfikacyjne><NIP>5261040828</NIP></DaneIdentyfikacyjne>
  </Podmiot2>
  <Fa>
    <KodWaluty>PLN</KodWaluty>
    <P_1>2027-04-01</P_1>
    <P_2>FV/MULTI/2027</P_2>
    <P_13_1>100.10</P_13_1>
    <P_13_2>200.20</P_13_2>
    <P_13_7>0.03</P_13_7>
    <RodzajFaktury>VAT</RodzajFaktury>
  </Fa>
</Faktura>`;

    const res = parseKsefInvoiceXml(xml);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // 10010 + 20020 + 3 = 30033 gr = 300.33 PLN
    expect(res.data.netAmountGrosze).toBe(30_033);
    expect(res.data.warnings.some((w) => w.includes('numeru KSeF'))).toBe(true);
  });

  it('rozpoznaje fakturę korygującą (KOR) z kwotą ujemną', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Faktura>
  <Podmiot2><DaneIdentyfikacyjne><NIP>7740001454</NIP></DaneIdentyfikacyjne></Podmiot2>
  <Fa>
    <KodWaluty>PLN</KodWaluty>
    <P_1>2027-04-12</P_1>
    <P_2>FK/02/2027</P_2>
    <P_13_1>-450.55</P_13_1>
    <RodzajFaktury>KOR</RodzajFaktury>
  </Fa>
</Faktura>`;

    const res = parseKsefInvoiceXml(xml);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.documentType).toBe('CORRECTION');
    expect(res.data.netAmountGrosze).toBe(-45_055);
  });

  it('ostrzega przed fakturą zaliczkową (ZAL)', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Faktura>
  <Podmiot2><DaneIdentyfikacyjne><NIP>7740001454</NIP></DaneIdentyfikacyjne></Podmiot2>
  <Fa>
    <KodWaluty>PLN</KodWaluty>
    <P_1>2027-04-15</P_1>
    <P_2>FZL/01/2027</P_2>
    <P_13_1>2000.00</P_13_1>
    <RodzajFaktury>ZAL</RodzajFaktury>
  </Fa>
</Faktura>`;

    const res = parseKsefInvoiceXml(xml);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.isAdvanceInvoice).toBe(true);
    expect(res.data.warnings.some((w) => w.includes('zaliczkowa'))).toBe(true);
  });

  it('rozpoznaje walutę obcą (EUR) i dodaje ostrzeżenie o kursie NBP', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Faktura>
  <Podmiot2>
    <DaneIdentyfikacyjne>
      <KodUE>DE</KodUE>
      <NrVatUE>123456789</NrVatUE>
      <Nazwa>GmbH Berlin</Nazwa>
    </DaneIdentyfikacyjne>
  </Podmiot2>
  <Fa>
    <KodWaluty>EUR</KodWaluty>
    <P_1>2027-05-05</P_1>
    <P_2>FV/EUR/01/2027</P_2>
    <P_13_9>1000.00</P_13_9>
    <RodzajFaktury>VAT</RodzajFaktury>
  </Fa>
</Faktura>`;

    const res = parseKsefInvoiceXml(xml);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.currencyCode).toBe('EUR');
    expect(res.data.contractorCountryCode).toBe('DE');
    expect(res.data.contractorTaxId).toBe('123456789');
    expect(res.data.netAmountGrosze).toBe(100_000);
    expect(res.data.warnings.some((w) => w.includes('walucie obcej'))).toBe(true);
  });

  it('odrzuca uszkodzony XML oraz plik niebędący fakturą KSeF', () => {
    expect(parseKsefInvoiceXml('<Faktura><broken').ok).toBe(false);
    expect(parseKsefInvoiceXml('<?xml version="1.0"?><JPK></JPK>').ok).toBe(false);
    expect(parseKsefInvoiceXml('').ok).toBe(false);
  });
});

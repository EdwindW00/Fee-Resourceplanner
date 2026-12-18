# Fee-Resourceplanner – Uren- en honorariumplanning (webversie)

Webversie van de Excel-tool *Uren- en honorariumplanning v1.1*, gebouwd volgens
[`planningstool-website-specificatie.md`](planningstool-website-specificatie.md).

**Status: stap 1 + 2 uit §11 van de specificatie** – rekenkern met tests, invoerschermen en
alle weergaven, met opslag in de browser. Inloggen, een centrale database en delen volgen later.

## Starten

Vereist Node.js 20 of hoger.

```bash
npm install
npm run dev        # ontwikkelserver op http://localhost:5173
npm test           # unit tests van de rekenkern
npm run build      # statische site in dist/ (te hosten op elke webserver)
```

## Website

Bij elke push naar `main` test en bouwt GitHub Actions de app en zet hem op GitHub Pages
(`.github/workflows/pages.yml`): https://edwindw00.github.io/Fee-Resourceplanner/

Eenmalig nodig: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

Let op: de site is openbaar, maar bevat zelf geen medewerkers of tarieven van projecten; die staan
alleen in de browser van wie ze importeert.

## Wat er in zit

| Onderdeel (spec) | Status |
|---|---|
| Rekenkern §6 (weekraster ISO 8601, fases, vensters, verdeling met cumulatieve afronding, tarieven + indexatie, kosten, aggregaties, PACO) | ✔ `src/core/calc.ts` |
| Validaties §7 (alle 13) | ✔ |
| Unit tests §12.2 en §12.3, projecttarieven §12.1 (171 / 149 / 169), feestdagen 2026–2031 tegen de template, prestatie §10 | ✔ `src/core/calc.test.ts` |
| Projectenoverzicht: zoeken, nieuw, dupliceren, archiveren | ✔ |
| Project: instellingen, fasetabel, kalenderafwijkingen (bijv. kerstsluiting) | ✔ |
| Team: rol → medewerker (zoekbaar), tarief per jaar, projecttarief, status | ✔ |
| Inzet: bewerkbare tabel, Enter/pijltjes, plakken uit Excel, dupliceren, slepen | ✔ |
| Planning (Gantt) in EdWinst-stijl §8, Bezetting, Budget, Controles (klikt door) | ✔ |
| PACO-export: tabel, filters, CSV (puntkomma, BOM, decimale komma) en XLSX | ✔ |
| Beheer: medewerkers, tarieven, feestdagen; import uit de Excel-template | ✔ |
| Autosave (browser) en project-back-up als JSON (export/import) | ✔ |
| Login (SSO), database, delen, versiegeschiedenis, offerte bevriezen | ✘ volgt (§11 fase 3) |
| PDF-export (§9): honorarium/budget (alle onderdelen van tab Budget) + planning (Gantt), A3 liggend, uurtarieven aan/uit | ✔ `src/pdf.ts` |
| Interne kostprijs (per tariefgroep, per medewerker of per rol in een project) en marge per fase, rol en project | ✔ |
| Externen: inplannen als eigen personeel, met eigen tarief en inkoopprijs | ✔ |
| Facturatieschema per maand/kwartaal op basis van de uren (overlap van fases per fase verrekend), CSV en PDF | ✔ `src/core/facturatie.ts` |
| Planning exporteren naar XLSX | ✘ volgt (§11 fase 4) |
| Import van een ingevulde Excel-planning (Project/Team/Inzet) | ✘ volgt (§11 fase 5) |

## Aannames en keuzes

- **Opslag:** alles staat in `localStorage` van de browser. Een ander apparaat of een andere browser
  ziet dus andere gegevens. Gebruik *Exporteren (JSON)* om een project over te zetten.
- **Stamdata:** de app start met de tarieven uit tab *Tarieven* van de template, plaatshouders
  "NNB – …" per tariefsleutel en berekende feestdagen 2026–2035. Echte medewerkers importeer je onder
  **Beheer → Importeren uit Excel** (bijv. de template zelf). Er staan geen medewerkersnamen in de code.
- **Feestdagen:** berekend (Pasen volgens Meeus), met de standaard uit §13: Goede Vrijdag telt niet,
  Bevrijdingsdag alleen in lustrumjaren. De test controleert dat dit gelijk is aan tab *Feestdagen* van
  de template.
- **Afronden:** zoals Excel `ROUND` (half weg van nul), na het wegwerken van drijvende-kommaruis tot 12
  significante cijfers.
- **Projecttarief zonder uren:** het tarief van het ISO-jaar van week 1, naar boven afgerond (§6.5).
- **Bezetting:** de grens is *Beschikbaar u/week* of anders 5 × uren per dag, zoals in de Excel; de
  grens houdt (net als in de Excel) geen rekening met feestdagen.
- **Kostprijs en indexatie:** een kostprijs uit Beheer (tariefgroep of medewerker) wordt per jaar geïndexeerd met
  hetzelfde percentage als de tarieven; een handmatige kostprijs in het project niet. Een eigen tarief van een
  externe wordt net als andere tarieven geïndexeerd en naar boven afgerond.
- **Marge** is berekend op het honorarium *incl.* kantooropslag (de omzet), en t.o.v. de vaste prijs als die is
  ingevuld.
- **Externen in PACO:** uren van externen staan in de PACO-export zoals die van eigen medewerkers.
- **Acceptatietest §12.1 (Politie Zwolle):** het bestand `… voorbeeld Politie Zwolle.xlsx` zit niet in de
  repo. De fasestructuur en de projecttarieven zijn getest; de volledige uitkomst (1.734 uur, € 289.198,
  78 PACO-regels) nog niet, omdat de inzetregels ontbreken.

## Kostprijs, marge en externen

- **Interne kostprijs** (€/uur) vul je in onder *Beheer → Tarieven* (per tariefgroep) of *Beheer → Medewerkers*
  (per persoon). In een project kan het per rol worden overschreven op tab *Team* (*Kostprijs handmatig*).
  Volgorde: handmatig in het project → medewerker → tariefgroep.
- **Marge** = honorarium incl. kantooropslag − interne kosten (uren × kostprijs). Te zien in de projectkop,
  op tab *Team* (per rol) en op tab *Budget* (per fase en per rol, ook t.o.v. de vaste prijs).
- **Externen**: *Beheer → Medewerkers → + Externe*, met bedrijf, eigen tarief (verkoop) en kostprijs (inkoop).
  Daarna koppel je ze in een project aan een rol en plan je ze in zoals ieder ander.

## Facturatieschema

Tab *Facturatie*: per maand of per kwartaal, op basis van het berekende totaal incl. kantooropslag of de vaste
prijs. Elke fase wordt gefactureerd naar rato van het honorarium van de geplande uren in de periode; lopen fases
tegelijk, dan bevat een termijn het deel van elke lopende fase. Afronding op centen gebeurt cumulatief, zodat de
termijnen per fase precies optellen tot het fasebedrag. Factuurdatum = laatste dag van de periode. Te downloaden
als CSV (Excel NL) en op te nemen in de PDF.

## PDF-export

Knop **PDF** rechtsboven in een project. De PDF wordt in de browser gemaakt (jsPDF, vectortekst) en
bestaat uit:

1. **Honorarium**: projectgegevens, kerncijfers, fasebalk, *Honorarium per fase* (uren, honorarium, %,
   kantooropslag, totaal incl. opslag) en het blok *Vaste prijs* (met de gele markering bij een verschil).
2. **Team en uren per fase**: uren per rol × fase met projecttarief, plus de tarieven per jaar.
3. **Uren en honorarium per maand**: per rol, met totaal en cumulatief (maanden volgens de donderdag
   van de week, zoals op tab Budget en in de PACO-export).
4. **Planning**: de Gantt per 52 weken per pagina, met alleen de fases die in die weken vallen.

Daarnaast: *Facturatieschema* (standaard aan) en *Kostprijs en marge (intern)* (standaard uit; de PDF krijgt
dan 'INTERN' in de bestandsnaam).

Met *Uurtarieven tonen* uit verdwijnen tarieven, gemiddelde uurtarieven en het honorarium per rol per
maand, voor een versie zonder tarieven.

## Vormgeving

Alle merkkleuren en lettertypen staan bovenin `src/styles.css` (`:root`). De navy-tint en het lettertype
Barlow (zelf gehost via `@fontsource`, dus zonder externe verzoeken) zijn een **aanname**: vervang ze door
de officiële waarden uit de EdWinst-huisstijl zodra die beschikbaar zijn. De fasekleuren,
`#DAE3F3`, `#ED7D31` en de statuskleuren komen uit het EdWinst-planningsformat (spec §8).
Animaties worden uitgeschakeld als het systeem 'beweging beperken' aan heeft staan.

## Structuur

```
src/core/      rekenkern (puur TypeScript, geen UI) + tests
src/ui/        schermen (React)
src/io.ts      import/export (Excel via exceljs, CSV, JSON)
src/store.ts   opslag in de browser + standaard-stamdata
```

# Testen

Gebruik de Node.js-versie uit `.nvmrc` (`nvm use`) en pnpm 10.11.0.
Installeer bij een nieuwe checkout eerst de afhankelijkheden met
`pnpm install --frozen-lockfile`.

## Commando's

```sh
pnpm test:run                                  # alle unit- en componenttests
pnpm exec vitest run tests/api/tags.test.ts    # één testsuite
pnpm test                                     # herhalen bij wijzigingen
pnpm test:coverage                            # tests met dekkingscontrole
pnpm lint
pnpm typecheck
pnpm build
```

## Tests schrijven

- Test waarneembaar gedrag: geslaagde acties, foutafhandeling en randgevallen.
- Breid bij voorkeur een bestaande suite in `tests/` uit. Voeg bij een bugfix
  een regressietest toe en controleer dat die om de juiste reden faalt.
  Maak daarna de kleinste oplossing en behoud de test.
- Draai na een wijziging de relevante suite en de volledige dekkingscontrole.
  Verwijder geen falende tests of broncode uit de meting om controles te laten slagen.
- Controleer vóór oplevering ook lint, types en de build.

### Leesbaarheid

Een test moet zonder hulp te begrijpen zijn: wat wordt getest, met welke
gegevens en waarom is de verwachte uitkomst juist.

- **Eén gedraging per test.** De testnaam beschrijft dat gedrag in gewone taal
  ("stopt met clusteren vanaf zoom 18"), niet de implementatie. Splits een test
  die meerdere dingen achter elkaar controleert.
- **Geen voorwaarden in verwachtingen.** Schrijf geen
  `expect(x).toBe(selected ? a : b)`; maak twee tests.
- **Geen onverklaarde getallen.** Bereken een verwachte waarde leesbaar
  (`fromLonLat([6, 52])` in plaats van `667916.94476`), of zet de berekening in
  commentaar (`// 64 × 0,45 / 2 + 1`).
- **Tabellen met benoemde kolommen.** Gebruik in `it.each` objecten
  (`{ zoom: 14, scale: 0.45 }`) in plaats van naamloze arrays, en zet de regel
  achter de tabel in één zin erboven.
- **Lees uitkomsten als betekenis.** Liever `visibleLayers()` →
  `["Foto", "Straatnamen"]` dan een rij booleans; liever de huidige lagen tellen
  dan het aantal aanroepen van een mock.
- **Benoemde hulpfuncties** voor herhaalde of technische stappen
  (`clickFeatures()`, `clusterSizes()`), met een korte docstring als de naam
  niet alles zegt.
- **Groepeer met `describe` per onderwerp** ("Kaart: achtergrondlagen"), niet
  per moment in de geschiedenis van de code.
- **Leg nep-implementaties uit.** Zet bij stubs en mocks in een paar regels
  wat echt is, wat nep is en welke vaste waarden de nep gebruikt.
- **Herhaal geen tests van een lager niveau.** Test in een component dat het de
  juiste waarden doorgeeft; de berekening zelf hoort in de test van de util.

## Testconfiguratie

`vitest.config.ts` laat tests standaard in Node.js draaien. Componenttests
gebruiken `// @vitest-environment jsdom` om een browseromgeving na te bootsen.
De Vue-plugin maakt `.vue`-bestanden leesbaar voor de testrunner.

- `~` en `@` verwijzen naar `app/`; `~~` verwijst naar de projectmap.
- `#imports` en `#components` gebruiken de kleine Nuxt-adapters in
  `tests/helpers/nuxt.ts`. Zo kunnen tests draaien zonder de volledige Nuxt-app.
  `vue-router` wordt vanuit Nuxt geladen, zodat dezelfde versie wordt gebruikt.
- In tests wordt `import.meta.client` vervangen door een controle op `window`.
  Browsercode draait daardoor in jsdom-tests en wordt in Node-tests overgeslagen.
- Vite verwerkt ook `vue3-openlayers` en `vuetify`, zodat hun imports en CSS
  in integratietests werken.

## Testdekking

Statements, branches, functies en regels moeten **elk minimaal 80%** dekking
halen. Dit is een ondergrens voor het hele project; test nieuwe functionaliteit
ook inhoudelijk, inclusief relevante foutpaden.

`vitest.config.ts` bepaalt welke bronbestanden meetellen: code in `app/`,
`server/`, `shared/` en `scripts/`, inclusief migraties en uitvoerbare typeguards.
Ook bestanden zonder tests tellen mee. Declaraties en expliciet genoemde
bestanden met alleen types zijn uitgezonderd. Voeg nieuwe mappen met
uitvoerbare code toe aan de configuratie.

Vitest meet de dekking met V8 en toont een samenvatting in de terminal.
Bekijk het rapport in `coverage/index.html`. JSON-rapporten staan in
`coverage/coverage-final.json` en `coverage/coverage-summary.json`.

## CI

`.github/workflows/ci.yml` draait bij pushes en pull requests naar `main`. Een
nieuwe push naar een PR stopt de vorige run; runs op `main` worden niet
afgebroken. Na installatie volgen lint, typecheck, tests met dekkingscontrole
en de build. Een aparte job draait `pnpm test:e2e:ci`, verdeeld over drie
runners met `--shard`. Dat commando typecontroleert eerst de Playwright-code; bij
een fout wordt het artifact `playwright-results-<deel>` geüpload. Die job gebruikt via `E2E_BROWSER_CHANNEL=chrome`
de Google Chrome van de runner-image, zodat er geen browser of systeemlibraries
geïnstalleerd hoeven te worden. Deploy wacht op beide jobs en gebruikt de build uit de `test`-job. Zie
[browsertests](e2e.md) voor lokale reproductie en debugging. Als een stap faalt,
stoppen de volgende stappen.

Wijzigen alleen `.md`-bestanden, dan draait `ci.yml` niet en volgt er geen uitrol.
Bij elke PR met een `.md`-bestand controleert `.github/workflows/docs.yml` de opmaak.

De workflow uploadt momenteel geen coverage-rapporten. Er is dus geen
artifactopslag of bewaartermijn voor deze rapporten ingesteld.

## Waar staan de tests?

Alle suites staan in `tests/`, niet naast de broncode. Het pad volgt dat van de
code, zonder `app/`, `server/` of `shared/` ervoor:

| Code                                  | Test                                       |
| ------------------------------------- | ------------------------------------------ |
| `app/components/map/MapTooltips.vue`  | `tests/components/map/MapTooltips.test.ts` |
| `app/composables/useRoles.ts`         | `tests/composables/useRoles.test.ts`       |
| `app/pages/admin/tags/index.vue`      | `tests/pages/admin/tags.test.ts`           |
| `server/api/issues/[id]/image.get.ts` | `tests/api/issues/image.test.ts`           |
| `server/plugins/map-layers.ts`        | `tests/plugins/map-layers.test.ts`         |
| `shared/utils/geojsonImport.ts`       | `tests/utils/geojsonImport.test.ts`        |

- Een bestand in `tests/api/` dekt één onderdeel van de API, met al zijn
  methodes: `tests/api/tags.test.ts` test alle routes in `server/api/tags/`.
- Laat haken weg uit de bestandsnaam: `[id]` wordt `issue.test.ts` en `[token]`
  wordt `token.test.ts`.
- Splits de tests van een grote pagina per onderdeel, in een map met de naam van
  de pagina: `tests/pages/lijst/search.test.ts`.
- Verzamel geen losse onderwerpen in één bestand. Delen suites dezelfde opzet,
  zet die dan in `tests/helpers/`, zoals `issueRoutes.ts` en `appShell.ts`.
- Alleen tests van bestanden in de hoofdmap van een onderdeel, zoals `app/app.vue`
  en `eslint.config.mjs`, staan in `tests/` zelf.

Enkele startpunten:

| Onderdeel                             | Tests (zonder `.test.ts`)                                                                      |
| ------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Inloggen, rechten en wachtwoorden     | `api/auth`, `api/access`, `utils/sessions`, `pages/reset-password`                             |
| Meldingen opslaan, zoeken en filteren | `api/issues`, `pages/lijst`, `composables/useFilter`                                           |
| Bewerken, formulieren en selectie     | `components/issue`, `composables/useSelectedIssue`, `composables/useIssues`, `components/user` |
| Realtime samenwerken                  | `realtime`, `routes/ws`, `composables/useRealtime`                                             |
| Kaart en geometrie                    | `components/map`, `composables/useMap*`, `utils/issueMapStyle`                                 |
| Beheer en interface                   | `pages/admin`, `components/category`, `components`                                             |
| Migraties en imports                  | `database/migrations`, `api/admin/import`, `utils/*mport*`, `scripts/gebieden`                 |

`composables/useSelectedIssue` controleert ook kaartfocus tijdens slugnavigatie: zolang de
gegevens van het aangeklikte onderwerp laden, mag de kaart niet eerst naar
het overzicht uitzoomen. Na het laden wordt alleen dat onderwerp gefocust.

## Isolatie en grenzen

- Gebruik SQLite in het geheugen; migratie- en importtests gebruiken tijdelijke
  bestanden of databases. Gebruik nooit persoonlijke of productiedata als testdata.
- Vervang externe diensten zoals e-mail, geocoders, kaarttegels, analytics en
  afbeeldingsdownloads aan de rand van de applicatie. Tests moeten zonder die diensten werken.
- Gebruik `tests/helpers/server.ts` voor routehandlers, `tests/helpers/vue.ts`
  voor Vue/Pinia en `tests/helpers/nuxt.ts` voor Nuxt-adapters. Routetests gebruiken
  echte migraties en controleren opgeslagen gegevens en verstuurde events.
- Ruim componenten, stores, listeners, databases en tijdelijke bestanden op.
  Herstel globale waarden, omgevingsvariabelen en gesimuleerde timers na elke test.

Unit- en componenttests gebruiken echte Vue-status en OpenLayers-geometrie,
maar vereenvoudigde UI-adapters. Ze vervangen geen browsertests voor lay-out,
widgets of de volledige inlogstroom via HTTP. CI-instellingen en
branchbeveiliging moeten apart worden gecontroleerd.

`selectedIssue` test ook echte Vue-serverrendering met vertraagd geladen
onderwerpgegevens. De store wacht via `onServerPrefetch` op die gegevens,
zodat de Open Graph- en Twitter-metadata al in de SSR-response beschikbaar is.

## Linting en formatteren

Het lintbeleid, de configuratie en de commando's staan in
[linting en formatteren](linting.md).

# Instructies voor agents

## Communicatie

- Communiceer kort en feitelijk. Vermijd opsmuk en onnodig jargon.
- Alle variables en functie namen moeten in het Engels geschreven worden.
- Vue-props: destructureer uit `defineProps` met defaults in de destructuring; gebruik nooit `withDefaults`. ESLint dwingt dit af (`vue/define-props-destructuring`).
- Componenten staan per onderdeel in een map (`category`, `editor`, `import`, `issue`, `layout`, `map`, `print`, `tag`, `user`), zonder submappen. De bestandsnaam begint met de mapnaam en is precies de naam in templates: `map/MapLegend.vue` is `<MapLegend>`. Algemene componenten, zoals `SlugInput`, staan in de hoofdmap.
- Importeer componenten niet zelf: dat doet Nuxt. Alleen types mogen uit een `.vue`-bestand; heb je een component in code nodig (`<component :is>`, `h()`), gebruik dan `#components`. ESLint dwingt dit af (`no-restricted-imports`).
- Tests staan in `tests/`, nooit naast de broncode. Een test staat in dezelfde map als de code, zonder `app/`, `server/` of `shared/` ervoor: `tests/components/map/MapLegend.test.ts`, `tests/api/tags.test.ts`. Zie [testen](docs/testing.md). Verzamel geen losse onderwerpen in één testbestand.
- Elke composable staat in een eigen bestand met dezelfde naam (`useListQuery` in `app/composables/useListQuery.ts`).
- Schrijf commitberichten en PR's in het Nederlands. Gebruik Engels voor technische beschrijvingen als Nederlands onnatuurlijk klinkt; behoud namen in code en commando's.

## Lokale ontwikkeling en controles

- Begin een nieuwe omgeving met `bash scripts/setup-agent.sh --validate`. Dit installeert dependencies, configureert een lokale database en adminaccount en voert lint, types, coverage, build en HTTP-login uit.
- Na wijzigingen: `bash scripts/validate-agent.sh` met de toolchain hieronder actief. Stop eerst de devserver: de build gebruikt dezelfde gegenereerde bestanden.
- Gebruik `bash scripts/setup-agent.sh --with-e2e` als browsertests nodig zijn. Zie [setup voor agents](docs/cloud-setup.md) voor vereisten en foutafhandeling.

- Gebruik de Node.js-versie uit `.nvmrc` (`nvm use`) en pnpm 10.11.0.
- Installeren: `pnpm install --frozen-lockfile`.
- Maak `.env` op basis van `.env.example` zonder een bestaande `.env` te overschrijven. Stel lokale geheimen in en laat `NUXT_DB_PATH` verwijzen naar het absolute pad van een lokale SQLite-database. Voer daarna `pnpm run migrate` uit.

## Control lokale versie

- Starten: `pnpm run dev`; open `http://localhost:3000`.
- Inloggen: `http://localhost:3000/login`, met een account in de lokale database. Werkende lokaleinloggegevens mag in `.data/local-login.json` worden gevonden.

## Dependencies

- Controleer bij elke PR die dependencies bijwerkt of de overrides in `package.json` nog nodig zijn. Haal weg wat het pakket zelf al goed regelt.

## Run unit tests

- Tests eenmalig: `pnpm run test:run`; automatisch bij wijzigingen: `pnpm run test`; gericht testen: `pnpm exec vitest run tests/<bestand>.test.ts`.
- Lint- en formattercontrole: `pnpm run lint`. Automatisch corrigeren: `pnpm run lint:fix`; controleer daarna de diff. Typecontrole: `pnpm run typecheck`.
- Zie [linting en formatteren](docs/linting.md) voor configuratie, bereik en onderhoud. Lees dit document voordat je lintregels of de formatterconfiguratie wijzigt.
- Zie [testen](docs/testing.md) voor testconfiguratie, isolatie en coverage-eisen.

### TDD

- Voer vóór oplevering van codewijzigingen relevante tests, lint- en typecontroles uit. Vermeld de resultaten en welke controles niet zijn uitgevoerd.
- Schrijf geen specifike test voor een issue of een bug. Schrijf liever nieuwe testen in bestande unit test suites. Als er echt geen andere tests zijn, dan mag je wel een nieuwe bestand maken.
- Implementeer de kleinste wijziging die de test laat slagen. Verbeter daarna de codestructuur terwijl de tests blijven slagen.
- Test waarneembaar gedrag en relevante randgevallen. Behoud bij bugfixes de regressietest. Wijzigingen die alleen documentatie betreffen vereisen geen nieuwe tests.

## Handleiding

- De handleiding voor gebruikers staat in een eigen repo: [issues-kaart-handleiding](https://github.com/fietsersbond-deventer/issues-kaart-handleiding). Lees daar eerst de README.
- Controleer bij elke PR die iets zichtbaars verandert welke hoofdstukken en screenshots daardoor niet meer kloppen. Noem ze in de PR, of vermeld dat de handleiding niet hoeft te veranderen.
- Werk de handleiding pas bij als de wijziging live staat, ook op de [voorbeeldsite](https://voorbeeld.kaart.fietsersbond.nl/kaart). Maak de screenshots daar, met alleen verzonnen gegevens. Verwijs in de PR naar de PR van de kaart.
- Zet tekst en afbeeldingen samen in een wijzigingenset, zodat redacteurs in het redactiescherm kunnen meelezen: een PR naar `main` met de branchnaam `cms/=changes/<naam>` en het label `sveltia-cms/pending_review`, zodat hij meetelt bij **Redactionele workflow**. Is de tekst nog niet af, gebruik dan `sveltia-cms/draft`. Gebruik in de naam alleen letters, cijfers en koppeltekens, en eindig niet op een jaartal.
- Zet andere bestanden, zoals screenshotscripts en filmpjes, in een aparte PR. Anders kan het redactiescherm de set niet publiceren.
- Heeft een hoofdstuk al een eigen concept (branch `cms/hoofdstukken/<bestandsnaam zonder .md>`), voeg je wijziging dan daaraan toe, na overleg.
- Redacteurs slaan hun wijzigingen als commits op in deze branches. Haal dus eerst de nieuwste versie op en push nooit geforceerd.

## Commits

- Volg [Conventional Commits 1.0.0-beta.2](https://www.conventionalcommits.org/en/v1.0.0-beta.2/#specification): `<type>[optionele scope]: <Nederlandse beschrijving>`.
- Gebruik `feat` voor nieuwe functionaliteit, `fix` voor bugfixes en passende typen zoals `docs`, `test`, `refactor` of `chore` voor overige wijzigingen.
- Voorbeeld: `fix(kaart): herstel de weergave van markers`.
- Scheid een optionele toelichting en voettekst met lege regels. Beschrijf incompatibele wijzigingen in een toelichting of voettekst die begint met `BREAKING CHANGE: `. Voeg waar relevant verwijzingen naar issues toe.

## PR-template

Gebruik deze template in het Nederlands; gebruik Engels voor technische beschrijvingen als dat duidelijker is. Vermeld wanneer testen of screenshots niet van toepassing zijn.

```markdown
## Context

<!-- Probleem, doel en gerelateerd issue. -->

## Technische wijzigingen

<!-- Wat is gewijzigd en waarom. -->

## Testen

<!-- Uitgevoerde commando's en resultaten; vermeld niet-uitgevoerde checks. -->

## Screenshots

<!-- Voor/na bij zichtbare wijzigingen, anders n.v.t. -->
```

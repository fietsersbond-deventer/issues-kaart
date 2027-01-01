# Fietsersbond Deventer - Issues Kaart

Een interactieve kaartapplicatie voor het beheren en visualiseren van fietsgerelateerde onderwerpen in Deventer. Dit project stelt gebruikers in staat om knelpunten, suggesties en projecten op een kaart te plaatsen en te beheren.

## 📋 Overzicht

Deze applicatie is gebouwd met Nuxt 4 en biedt:

- **Interactieve kaart** met OpenLayers voor het weergeven van onderwerpen
- **Gebruikersbeheer** met authenticatie en autorisatie
- **Admin dashboard** voor het beheren van onderwerpen, categorieën en gebruikers
- **Real-time updates** via WebSockets
- **Meerdere kaartlagen** (luchtfoto, fietskaart, etc.)
- **Responsive design** voor mobiel en desktop

## 🚀 Technologie Stack

- **Framework**: Nuxt 4 (Vue 3 met TypeScript)
- **UI Components**: Vuetify 3
- **Kaarten**: OpenLayers via vue3-openlayers
- **State Management**: Pinia
- **Authenticatie**: nuxt-auth-utils
- **Database**: SQLite (via server/database)
- **Testing**: Vitest
- **Package Manager**: pnpm

## 📦 Vereisten

- **Node.js**: versie 22.22.3 of hoger binnen Node 22, 24.15 of hoger binnen Node 24, of Node 26; `.nvmrc` legt de versie voor lokaal gebruik en CI vast
- **pnpm**: versie 10.11.0 of hoger

## 🛠️ Installatie

1. **Clone de repository**

   ```bash
   git clone https://github.com/fietsersbond-deventer/issues-kaart.git
   cd issues-kaart
   ```

2. **Installeer dependencies**

   ```bash
   pnpm install --frozen-lockfile
   ```

3. **Configureer environment variabelen**
   Maak een `.env` bestand aan in de root van het project en vul de vereiste waarden in op basis van het `.env.example` bestand.

4. **Database migraties uitvoeren**
   ```bash
   pnpm run migrate
   ```

Voor agents en een herhaalbare lokale installatie:

```bash
bash scripts/setup-agent.sh --validate
```

Dit installeert dependencies, maakt ontbrekende lokale configuratie en een
adminaccount en voert de controles uit. Zie [setup voor agents](docs/cloud-setup.md)
voor vereisten, herhalen en browsertests.

## 🏃 Development

Start de development server:

```bash
pnpm run dev
```

De applicatie is nu beschikbaar op [http://localhost:3000](http://localhost:3000)

### Clustering op de kaart

Punten worden standaard per categorie geclusterd. Vanaf zoomniveau 18 en
tijdens het bewerken staan ze afzonderlijk op de kaart; lijnen en vlakken
blijven altijd zichtbaar. Schakel clustering uit met
`runtimeConfig.public.map.clusteringEnabled` in `nuxt.config.ts` of met
`NUXT_PUBLIC_MAP_CLUSTERING_ENABLED=false` in de runtimeomgeving. De
OpenLayers-standaardafstanden zijn 20 en 0 pixels.

### Kaartlagen instellen

`shared/mapLayers.json` bevat de standaardlagen. Een afdeling kan eigen lagen
gebruiken; die vervangen de standaardlijst helemaal.

1. Kopieer `shared/mapLayers.json` naar de server, bijvoorbeeld als
   `kaartlagen.kampen.json`, en pas de lagen aan.
2. Verwijs in het bestand naar het schema. Een editor als VS Code vult dan aan en
   markeert fouten:

   ```json
   "$schema": "https://raw.githubusercontent.com/fietsersbond-deventer/issues-kaart/main/shared/mapLayers.schema.json"
   ```

3. Zet bij de afdeling in `ecosystem.config.cjs`:

   ```js
   NUXT_MAP_LAYERS_PATH: "/var/www/fietsersbond/kaartlagen.kampen.json",
   ```

De eerste laag is de standaardlaag. Elke laag heeft een unieke naam (`label`) en
een of meer bronnen; de eerste bron ligt onderop. Met `description`, een tekst in
HTML, krijgt de laag een infoknop met uitleg.

De optionele lijst `overlays` heeft dezelfde vorm. Die lagen kan een bezoeker over
de achtergrond aan en uit zetten; de laatste ligt bovenop.

`type` is `XYZ`, `TileWMS` of `WMTS`, de naam van de klasse in OpenLayers, en
`options` zijn de opties van die klasse. Welke opties mogen, staat in
`shared/mapLayers.schema.json`. Een WMS met twee lagen:

```json
{
  "label": "Fietsnetwerk",
  "sources": [
    {
      "type": "TileWMS",
      "options": {
        "url": "https://example.com/wms",
        "params": { "LAYERS": "fietspaden,knooppunten", "FORMAT": "image/png" },
        "attributions": "&copy; Voorbeeld"
      }
    }
  ]
}
```

De server leest en controleert het bestand bij het starten. Bij een fout start
hij niet en staat in het log wat er mis is. Herstart de app na een wijziging in
het bestand.

### Andere handige commando's

```bash
# Linting en formattercontrole
pnpm run lint

# Beschikbare lintfixes en formattering toepassen (controleer de diff)
pnpm run lint:fix

# Type checking
pnpm run typecheck

# Tests uitvoeren
pnpm run test

# Tests met coverage
pnpm run test:coverage

# Tests met UI
pnpm run test:ui
```

Zie [linting en formatteren](docs/linting.md) voor uitleg over de configuratie,
importgrenzen, het formatterbereik en het oplossen van lintfouten.

### Stresstests

Met Artillery (in Docker) kun je de belasting door bezoekers en het aantal
instanties per server meten. Zie [stresstests](docs/stresstests.md).

### Kaartgegevens importeren

Beheerders kunnen GeoJSON-, KML- en KMZ-bestanden (zoals een export uit Google My Maps) importeren via **Beheer → Importeren**. Zie [kaartgegevens importeren](docs/geojson-import.md).

### Gebieden van andere instances beheren

`app/assets/gebieden.geojson` bevat de gebieden van alle kaart-instances. Elke instance toont de gebieden van de andere instances als link. Het eigen gebied (alle gebieden met de eigen `areaUrl`, samengevoegd) krijgt alleen een grijze grens en bepaalt het beginbeeld van de kaart. Gemeentegrenzen komen van CBS/PDOK.

```bash
pnpm gebieden list                       # huidige gebieden
pnpm gebieden gemeenten hoek             # gemeentenamen opzoeken
pnpm gebieden add https://zwolle.kaart.fietsersbond.nl/ Zwolle
pnpm gebieden add https://rotterdam.kaart.fietsersbond.nl/ Rotterdam Schiedam "Hoeksche Waard" --name Rotterdam
pnpm gebieden remove Zwolle
```

Meerdere gemeenten in één `add` worden samengevoegd tot één gebied (alleen de buitengrens). Een gebied met dezelfde naam wordt vervangen. Gebruik `CBS_YEAR=2025` als de grenzen van het huidige jaar nog niet beschikbaar zijn.

## 🏗️ Build voor productie

```bash
# Build de applicatie
pnpm run build

# Start de productie server
pnpm run start
```

### Deployment

Het project bevat een `deploy.sh` script voor geautomatiseerde deployment naar een remote server via rsync en PM2.

**Gebruik:**

```bash
DEPLOYMENT_TARGET=user@host:/path/to/deploy ./deploy.sh
```

Het script:

1. Bouwt de applicatie (`npm run build`), behalve met `SKIP_BUILD=1`: dan
   gebruikt het de bestaande `.output`
2. Synchroniseert `package.json` naar de remote server
3. Synchroniseert de `.output` directory (server, public, nitro.json)
4. Herstart de applicatie via PM2 op de remote server

**Vereisten voor deployment:**

- SSH toegang tot de remote server
- PM2 geïnstalleerd op de remote server
- De `DEPLOYMENT_TARGET` environment variabele gezet
- Een `ecosystem.config.cjs` bestand op de remote server (zie `ecosystem.config.example.cjs` voor een voorbeeld)

**Automatische deployment via CI:**

De workflow `.github/workflows/ci.yml` voert `deploy.sh` automatisch uit na
geslaagde `test`- en `e2e`-jobs bij elke push naar `main`, behalve als alleen `.md`-bestanden wijzigen. De deploy-job bouwt
niet opnieuw, maar gebruikt met `SKIP_BUILD=1` de build uit de `test`-job. Stel hiervoor in de repository
(environment `production`) de volgende secrets in:

- `DEPLOY_SSH_KEY`: privésleutel met toegang tot de remote server
- `DEPLOYMENT_TARGET`: zelfde waarde als lokaal, bijv. `user@host:/path/to/app`
- `DEPLOY_KNOWN_HOSTS`: de hostkeys van de server in `known_hosts`-formaat; de deploy weigert een host met een andere sleutel

Met de GitHub CLI (`gh`):

```bash
# Eenmalig inloggen
gh auth login

# DEPLOYMENT_TARGET instellen
gh secret set DEPLOYMENT_TARGET --env production -R fietsersbond-deventer/issues-kaart \
  --body "user@host:/path/to/app"

# Dedicated deploy-sleutel genereren (niet je persoonlijke SSH-sleutel hergebruiken)
ssh-keygen -t ed25519 -f ~/.ssh/deploy_issues_kaart -N "" -C "ci-deploy@issues-kaart"

# Public key autoriseren op de remote server
ssh-copy-id -i ~/.ssh/deploy_issues_kaart.pub user@host

# Private key als DEPLOY_SSH_KEY secret uploaden
gh secret set DEPLOY_SSH_KEY --env production -R fietsersbond-deventer/issues-kaart \
  < ~/.ssh/deploy_issues_kaart

# Hostkeys als DEPLOY_KNOWN_HOSTS uploaden. Vergelijk eerst de fingerprints
# (ssh-keygen -lf) met die op de server: ssh-keygen -lf /etc/ssh/ssh_host_*_key.pub
ssh-keyscan host | grep -v '^#' > known_hosts.deploy
ssh-keygen -lf known_hosts.deploy
gh secret set DEPLOY_KNOWN_HOSTS --env production -R fietsersbond-deventer/issues-kaart \
  < known_hosts.deploy

# Controleren dat de secrets gezet zijn
gh secret list --env production -R fietsersbond-deventer/issues-kaart

# Lokale kopie van de private key opruimen
rm ~/.ssh/deploy_issues_kaart*
```

`--env production` maakt de GitHub Environment `production` automatisch aan
als die nog niet bestaat. De `-R`-vlag is nodig omdat `origin` een custom
SSH-hostalias gebruikt, waardoor `gh` de repository niet automatisch herkent.

**PM2 Configuratie:**

Kopieer `ecosystem.config.example.cjs` naar `ecosystem.config.cjs` en pas de environment variabelen aan:

```bash
cp ecosystem.config.example.cjs ecosystem.config.cjs
# Bewerk ecosystem.config.cjs met je eigen waarden
```

Het voorbeeld draait meerdere afdelingen op één server, elk met een eigen
poort, `NUXT_PUBLIC_APP_URL` en database. `ecosystem.config.cjs` bevat
geheimen en staat daarom in `.gitignore`.

`NUXT_SUPERADMIN_EMAIL` is verplicht: zonder deze variabele stopt de migratie
die de superadmin aanmaakt, en start de app niet. Die gebruiker wordt
superadmin en wordt aangemaakt als hij nog niet bestaat; een nieuwe superadmin
stelt zijn wachtwoord in via "Wachtwoord vergeten". Alleen een superadmin kan
superadmins aanmaken, wijzigen of verwijderen.

Start de applicatie met PM2:

```bash
pm2 start ecosystem.config.cjs
pm2 save
```

Na een wijziging in `ecosystem.config.cjs`:

```bash
pm2 reload ecosystem.config.cjs --update-env
pm2 save
```

`pm2 restart` (zoals `deploy.sh` doet) leest het bestand niet opnieuw in.

De apps luisteren met `HOST: "127.0.0.1"` alleen lokaal; nginx zet ze op
HTTPS. Zet in elke nginx-site `proxy_set_header X-Forwarded-For $remote_addr;`
en gebruik niet `$proxy_add_x_forwarded_for`: de limiet op inlogpogingen gaat
uit van het eerste adres in die header, en dat kan een bezoeker anders zelf
invullen. Laat in de firewall alleen SSH, HTTP en HTTPS toe, bijvoorbeeld met
`ufw allow OpenSSH`, `ufw allow 80,443/tcp` en `ufw enable`. Docker-containers
gaan langs ufw heen: publiceer hun poorten op `127.0.0.1` (`"127.0.0.1:8080:80"`).

## 📁 Project Structuur

```
fietsersbond/
├── app/
│   ├── components/       # Vue componenten
│   │   ├── admin/       # Admin-specifieke componenten
│   │   ├── map/         # Kaart componenten
│   │   └── layout/      # Layout componenten
│   ├── composables/     # Herbruikbare composables
│   ├── pages/           # Nuxt pagina's (auto-routing)
│   ├── types/           # TypeScript type definities
│   └── utils/           # Utility functies
├── server/
│   ├── api/            # API endpoints
│   ├── database/       # Database schema en migraties
│   ├── middleware/     # Server middleware
│   └── utils/          # Server utilities
├── middleware/         # Route middleware
├── public/            # Statische bestanden
└── tests/             # Test bestanden
```

## 🗺️ Gebruik

### Voor gebruikers

1. Ga naar de kaart via de homepage
2. Klik op bestaande markers om details te zien
3. Login om nieuwe onderwerpen toe te voegen of te bewerken

### Voor beheerders

1. Login met admin-rechten
2. Ga naar `/admin` voor het dashboard
3. Beheer onderwerpen, categorieën en gebruikers

## 🔐 Authenticatie

De applicatie gebruikt lokale authenticatie met:

- Gebruikersnaam/wachtwoord login
- Versleutelde httpOnly-sessiecookie (nuxt-auth-utils), sessies in de database
- Rolgebaseerde toegangscontrole (admin/gebruiker)
- Wachtwoord reset functionaliteit

## 🧪 Testing

Tests zijn geschreven met Vitest. Zie [teststrategie en gedragsmatrix](docs/testing.md)
voor isolatie, de volledige coverage-inventaris en de coverage-eis per meetwaarde:

```bash
# Alle tests
pnpm run test

# Specifieke test file
pnpm run test tests/utils/slug.test.ts

# Watch mode
pnpm run test -- --watch
```

## 📝 Coding Richtlijnen

Zie [AGENTS.md](AGENTS.md) voor de ontwikkelafspraken, vereiste controles en
commit-/PR-richtlijnen. Het [lintdocument](docs/linting.md) beschrijft het
lintbeleid en formatteren; de [testdocumentatie](docs/testing.md) beschrijft
teststrategie en coverage.

Belangrijke punten:

- TypeScript voor alle code
- Nuxt 4 auto-imports (geen imports voor Vue/Nuxt composables)
- Vuetify voor UI componenten
- Nederlandse teksten in de gebruikersinterface
- ESLint configuratie volgen

## 🤝 Bijdragen

1. Fork het project
2. Maak een feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit je wijzigingen (`git commit -m 'Add some AmazingFeature'`)
4. Push naar de branch (`git push origin feature/AmazingFeature`)
5. Open een Pull Request

## 📄 Licentie

Dit project is gelicenseerd onder de MIT License - zie het [LICENSE](LICENSE) bestand voor details.

Copyright (c) 2025 Fietsersbond Deventer

## 👥 Contact

Fietsersbond Deventer - [GitHub](https://github.com/fietsersbond-deventer)

Project Link: [https://github.com/fietsersbond-deventer/issues-kaart](https://github.com/fietsersbond-deventer/issues-kaart)

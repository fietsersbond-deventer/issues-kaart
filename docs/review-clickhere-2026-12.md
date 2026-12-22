# Reactie op de review van de kaartapplicatie

Stand van 22 december 2026.

## Inleiding

In opdracht van de Fietsersbond heeft Clickhere Interactive de kaartapplicatie gereviewd op veiligheid en performance, omdat de Fietsersbond de applicatie bij meer afdelingen wil uitrollen. Het rapport is van 16 december 2026.

Clickhere heeft de code bekeken op commit [`09b1d4c`](https://github.com/fietsersbond-deventer/issues-kaart/commit/09b1d4c) van 1 december en op 8 december de productiesite deventer.kaart.fietsersbond.nl van buitenaf gecontroleerd, zonder in te loggen. De review is positief over de basis: lint en typecheck foutloos, 86% coverage, geparametriseerde SQL, goede opschoning van HTML. De belangrijkste gaten zaten volgens de review in de bescherming rond de applicatie.

Na de controle van Clickhere zijn op 9 en 16 december 18 commits toegevoegd die veel van de bevindingen oplossen. Dit document geeft per bevinding kort weer wat de review vond, en daarna wat ermee is gedaan. De nummers (S1, P1, enzovoort) zijn die uit het rapport. Wat van buiten zichtbaar is, is op 21 december gecontroleerd op productie.

## Overzicht

| Bevinding                                | Prioriteit | Stand                                                                                                                                                     |
| ---------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 Security-headers en CSP               | Hoog       | Opgelost ([#256](https://github.com/fietsersbond-deventer/issues-kaart/pull/256))                                                                         |
| S2 Rate limiting                         | Hoog       | Opgelost                                                                                                                                                  |
| S3 Inlogtokens in cookies                | Hoog       | Opgelost ([#261](https://github.com/fietsersbond-deventer/issues-kaart/pull/261))                                                                         |
| S4 Sessies na reset of rolwijziging      | Hoog       | Opgelost                                                                                                                                                  |
| P1 Compressie en HTTP/2                  | Hoog       | Opgelost                                                                                                                                                  |
| S5 Rechten van ingelogde gebruikers      | Laag       | Instelbaar ([#265](https://github.com/fietsersbond-deventer/issues-kaart/pull/265))                                                                       |
| S6 Reset-links zichtbaar voor beheerders | Laag       | Opgelost                                                                                                                                                  |
| S7 Matomo-proxy                          | Laag       | Opgelost                                                                                                                                                  |
| S7 Afbeelding-import haalt elke URL op   | Laag       | Bewuste keuze                                                                                                                                             |
| S8 Kleine security-punten                | Laag       | Opgelost, locks bewust niet afgedwongen                                                                                                                   |
| D1 Oude kaartsleutel, LocationIQ-sleutel | Laag       | Opgelost: oude sleutel ongeldig, LocationIQ beperkt tot eigen domein                                                                                      |
| C1 CI en deploy                          | Laag       | Opgelost ([#257](https://github.com/fietsersbond-deventer/issues-kaart/pull/257))                                                                         |
| P2 Afbeeldingen als base64               | Laag       | Opgelost ([#252](https://github.com/fietsersbond-deventer/issues-kaart/pull/252))                                                                         |
| P3 Meerdere instanties en SQLite         | Laag       | Niet nodig                                                                                                                                                |
| P4 Volledig iconenfont                   | Laag       | Opgelost ([#255](https://github.com/fietsersbond-deventer/issues-kaart/pull/255))                                                                         |
| PR1 Kaarttegels via Amerikaans CDN       | Laag       | Opgelost ([#254](https://github.com/fietsersbond-deventer/issues-kaart/pull/254))                                                                         |
| A1 Toegankelijkheid en vindbaarheid      | Laag       | Opgelost ([#253](https://github.com/fietsersbond-deventer/issues-kaart/pull/253), [#260](https://github.com/fietsersbond-deventer/issues-kaart/pull/260)) |

De nummers met # verwijzen naar issues in de [GitHub-repository](https://github.com/fietsersbond-deventer/issues-kaart/issues).

## Uitgevoerde controles

**Review:** `pnpm audit --prod` gaf 21 meldingen "high" en 3 "moderate", allemaal in build-tooling. Van de 1967 tests faalden er 8, alleen op Windows.

**Reactie:** De audit-meldingen zijn opgelost met overrides, en CI controleert dependencies nu op kwetsbaarheden ([`1927dd1`](https://github.com/fietsersbond-deventer/issues-kaart/commit/1927dd1), [`b2cbb80`](https://github.com/fietsersbond-deventer/issues-kaart/commit/b2cbb80)). De tests die op Windows falen zijn niet opgepakt: CI en productie draaien op Linux.

## Hogere prioriteit

### S1 Geen security-headers en geen Content Security Policy

**Review:** De site stuurde geen CSP, HSTS, X-Frame-Options, X-Content-Type-Options of Referrer-Policy mee, en verraadde met `x-powered-by: Nuxt` het framework. `nuxt-security` stond wel in `package.json`, maar was niet actief. Zonder CSP is er geen tweede verdedigingslinie als er HTML door de sanitizer glipt; zonder `frame-ancestors` kan het beheer in een iframe worden geladen.

**Reactie:** Opgelost in [`21369d9`](https://github.com/fietsersbond-deventer/issues-kaart/commit/21369d9). `nuxt-security` staat aan, met HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy en een CSP in report-only. `x-powered-by` is weg. Op productie gecontroleerd.

Sinds [#256](https://github.com/fietsersbond-deventer/issues-kaart/pull/256) wordt de CSP afgedwongen. In de report-only-periode kwamen in de logs van alle afdelingen drie meldingen binnen, alle van één bezoeker en vrijwel zeker van een browserextensie: alle scripts van de app dragen een nonce. De e2e-tests slagen met de afgedwongen CSP, zonder overtredingen. `report-uri` blijft staan, dus nieuwe overtredingen komen nog steeds in de log.

### S2 Geen rate limiting op inloggen en wachtwoord-reset

**Review:** Inloggen, het reset-verzoek en `check-password` hadden geen limiet. Zo kon iemand onbeperkt wachtwoorden raden, iemand bestoken met resetmails, of de server laten rekenen.

**Reactie:** Opgelost in [`21369d9`](https://github.com/fietsersbond-deventer/issues-kaart/commit/21369d9). Limieten op inloggen (10 per 5 minuten), het reset-verzoek (5 per 15 minuten), de reset-bevestiging en `check-password`. Een kleine maximale body op `/api/auth/*`.

### S3 Inlogtokens leesbaar voor JavaScript en zonder Secure-vlag

**Review:** De cookies `auth.token` en `auth.refresh-token` hadden geen Secure-vlag en waren niet httpOnly. Eén XSS-lek is dan genoeg om het refresh-token te stelen, dat 7 dagen geldig is. Voorstel: Secure aanzetten, en het refresh-token httpOnly maken door `refresh.post.ts` het token uit de cookie te laten lezen.

**Reactie:** De Secure-vlag staat in productie aan voor beide cookies ([`e0868c9`](https://github.com/fietsersbond-deventer/issues-kaart/commit/e0868c9)).

Sinds [#261](https://github.com/fietsersbond-deventer/issues-kaart/pull/261) (21 december) gebruikt de app `nuxt-auth-utils` in plaats van `@sidebase/nuxt-auth`. Er is geen token meer dat JavaScript kan lezen: de browser krijgt alleen een versleutelde sessiecookie met `HttpOnly; Secure; SameSite=Lax`. Het sessietoken staat in het versleutelde deel en, als SHA-256-hash, in de database. Er zijn geen JWT's en geen refresh-token meer. Een sessie is 7 dagen geldig en wordt verlengd zolang de gebruiker actief is. Intrekken (S4) werkt zoals voorheen, en uitloggen trekt de sessie ook in de database in.

Omdat de browser de cookie nu vanzelf meestuurt, weigert de server wijzigende verzoeken van een andere origin (CSRF). Dat geldt ook voor zuster-subdomeinen zoals `zutphen.kaart.fietsersbond.nl`, die `SameSite=Lax` zou doorlaten.

### S4 Sessies blijven geldig na wachtwoordreset, rolwijziging of verwijderen

**Review:** Na een wachtwoordreset bleef een sessie geldig, omdat refresh tokens niet werden ingetrokken. De rol stond in het access token, dat 4 uur geldig is: een gedegradeerde of verwijderde beheerder hield zo nog uren zijn rechten.

**Reactie:** Opgelost in [`e0868c9`](https://github.com/fietsersbond-deventer/issues-kaart/commit/e0868c9) en [`8a83b4b`](https://github.com/fietsersbond-deventer/issues-kaart/commit/8a83b4b). Refresh tokens worden ingetrokken na een wachtwoordreset, na een wijziging van rol of gebruikersnaam, en bij verwijderen. De rol komt bij elk verzoek uit de database, niet uit het token.

### P1 Geen compressie en geen HTTP/2 op productie

**Review:** nginx comprimeerde wel HTML, maar geen JavaScript, CSS en API-JSON. De server sprak alleen HTTP/1.1, maar kondigde met `alt-svc` wel HTTP/3 aan. Op mobiel duurde het 13 tot 15 seconden tot de eerste content.

**Reactie:** HTTP/2 staat aan op productie.

HTTP/3 werkt ook: de `alt-svc`-header is nodig om het aan te kondigen. Op 21 december gecontroleerd met Chromium: na het eerste bezoek gaan de verzoeken via h3.

Compressie staat aan sinds 21 december (#250). In `nginx.conf` was `gzip_types` uitgecommentarieerd, waardoor alleen HTML werd gecomprimeerd. Nu worden ook CSS, JavaScript, JSON en SVG gecomprimeerd. De grootste JS-chunk gaat van 521 KB naar 188 KB over de lijn, de entry-CSS van 268 KB naar 41 KB.

Daarbij bleek dat nginx afgebroken HTTP/3-verzoeken logt als status 400. De fail2ban-jail `nginx-bad-request` kon daardoor een bezoeker blokkeren die snel wegklikt. Die logregels worden nu genegeerd.

## Lagere prioriteit

### S5 Elke ingelogde gebruiker kan alles verwijderen

**Review:** Onderwerpen, categorieën, tags en teksten kunnen door elke ingelogde gebruiker worden gewijzigd en verwijderd, ook in bulk, en verwijderen is definitief. Voorstel: bulk-delete en het wijzigen van teksten en categorieën alleen voor admins, en verwijderen als soft delete.

**Reactie:** Bewuste keuze: ingelogde gebruikers beheren samen de kaart van hun afdeling. Van de database worden back-ups gemaakt.

Sinds [#265](https://github.com/fietsersbond-deventer/issues-kaart/pull/265) (22 december) kunnen gewone gebruikers niet meer vanzelf overal bij. Per afdeling stelt een superadmin in welke beheeronderdelen gewone gebruikers mogen gebruiken: categorieën, tags, teksten en importeren. Gebruikers beheren blijft altijd voor admins. Standaard staan categorieën, tags en teksten open en importeren niet, zoals voorheen. De server dwingt de instelling af: een gewone gebruiker krijgt 403 op een onderdeel dat dicht staat, en wie tags niet mag beheren, kan bij een onderwerp ook geen nieuwe tags aanmaken. Onderwerpen kan elke ingelogde gebruiker blijven wijzigen en verwijderen.

De rol superadmin is nieuw sinds [#264](https://github.com/fietsersbond-deventer/issues-kaart/pull/264). Een admin beheert de gebruikers van de afdeling, maar kan geen superadmin aanmaken of wijzigen.

Soft delete komt er niet; verwijderen blijft definitief. Een per ongeluk verwijderd onderwerp is terug te halen uit de back-up: dagelijks een kopie, 30 dagen en 12 maanden terug (zie de antwoorden op de vragen).

### S6 Beheerders zien actieve reset-links van andere gebruikers

**Review:** Admins zagen de openstaande reset-links van andere gebruikers, ook van andere admins, en konden zo ongemerkt een account overnemen. Reset- en refresh tokens stonden onversleuteld in de database.

**Reactie:** Opgelost in [`e0868c9`](https://github.com/fietsersbond-deventer/issues-kaart/commit/e0868c9), [`9183ea4`](https://github.com/fietsersbond-deventer/issues-kaart/commit/9183ea4) en [`d533e5e`](https://github.com/fietsersbond-deventer/issues-kaart/commit/d533e5e). Reset- en refresh tokens staan gehasht in de database. Admins zien alleen de vervaldatum van een openstaande link; de link zelf alleen bij het aanmaken. Er is geen reset-link voor het eigen account.

### S7 Matomo-proxy geeft anonieme bezoekers het Matomo-token

**Review:** De proxy stuurde alle parameters van de bezoeker door naar Matomo en voegde het geheime `token_auth` toe. Daarmee kon iedereen bezoeken met een vervalst IP-adres of tijdstip registreren.

**Reactie:** Opgelost in [`c900761`](https://github.com/fietsersbond-deventer/issues-kaart/commit/c900761) en [`4f0f71e`](https://github.com/fietsersbond-deventer/issues-kaart/commit/4f0f71e). Bezoekers kunnen geen beschermde velden (zoals `cip` en `cdt`) of site-ID meer zetten. Body en aantal verzoeken zijn begrensd.

### S7 Afbeelding-import haalt elke URL op, ook interne adressen

**Review:** Bij het importeren haalt de server een afbeelding op van een opgegeven URL. Hij volgt redirects, controleert niet op interne adressen, en leest het hele antwoord in voordat de limiet van 50 MB wordt gecontroleerd. De review merkt op dat alleen admins de import kunnen gebruiken.

**Reactie:** Bewust geaccepteerd. Standaard kunnen alleen admins de import gebruiken; een superadmin kan hem openzetten voor gewone gebruikers (zie [S5](#s5-elke-ingelogde-gebruiker-kan-alles-verwijderen)). Een admin kan via de gewone beheerfuncties al veel meer doen dan via deze route. De server geeft alleen iets terug als het antwoord een afbeelding is, dus de inhoud van interne pagina's lekt niet; hooguit is te zien of een adres bestaat. Een download wordt na 20 seconden afgebroken.

### S8 Kleine security-punten

**Review en reactie per punt:**

- **De gebruikersrol werd niet gevalideerd, en de laatste admin kon zichzelf degraderen.** Opgelost in [#251](https://github.com/fietsersbond-deventer/issues-kaart/pull/251): alleen bekende rollen, en de laatste admin kon geen andere rol meer krijgen. Sinds [#264](https://github.com/fietsersbond-deventer/issues-kaart/pull/264) is er een superadmin boven de admins, en geldt die bescherming voor de laatste superadmin: die kan geen andere rol krijgen en niet worden verwijderd.
- **De naam in de resetmail werd niet ge-escaped.** Opgelost in [`d5ea465`](https://github.com/fietsersbond-deventer/issues-kaart/commit/d5ea465): alle variabele tekst in de mail wordt ge-escaped.
- **Inloggen met een onbekende gebruikersnaam was meetbaar sneller.** Opgelost in [`e0868c9`](https://github.com/fietsersbond-deventer/issues-kaart/commit/e0868c9): ook dan wordt een bcrypt-vergelijking gedaan.
- **De bewerk-locks via WebSocket worden niet door de server afgedwongen.** Niet gepland. De locks zijn een hulpmiddel voor gebruikers die tegelijk werken.

### D1 Oude kaartsleutel in de git-historie

**Review:** Commit [`7232190`](https://github.com/fietsersbond-deventer/issues-kaart/commit/7232190) (mei 2025) bevat een Thunderforest-sleutel die vier dagen later is verwijderd, maar nog in de historie staat. De publieke LocationIQ-sleutel staat zoals bedoeld in de pagina, maar is door anderen te gebruiken als hij niet tot het eigen domein is beperkt.

**Reactie:**

- Thunderforest: de oude sleutel is niet meer geldig. Getest op 21 december: een tegelverzoek met die sleutel geeft 401. De app gebruikt Thunderforest niet meer.
- LocationIQ: de sleutel is beperkt tot de eigen domeinen. Getest op 21 december: met de Referer van een afdelingssite werkt de zoekfunctie; zonder Referer of met een vreemd domein geeft LocationIQ 403 "Access restricted". Buiten de browser is een Referer na te maken; dat is de grens van een publieke sleutel, en het dagelijkse quotum beperkt de schade.

### C1 CI- en deploy-hardening

**Review:** De action die de SSH-sleutel van productie krijgt, stond op een tag in plaats van een vaste commit. De hostkey van de server werd bij elke deploy blind vertrouwd. `deploy.sh` draaide met `bash -x`, wat de inhoud van `.env` liet zien, en herstartte met `pm2 restart all` ook andere apps.

**Reactie:** Opgelost in [`b2cbb80`](https://github.com/fietsersbond-deventer/issues-kaart/commit/b2cbb80) en [`a54279c`](https://github.com/fietsersbond-deventer/issues-kaart/commit/a54279c): actions staan vast op een commit-SHA, `deploy.sh` draait zonder `-x` en herstart alleen de eigen PM2-app.

Sinds [#257](https://github.com/fietsersbond-deventer/issues-kaart/pull/257) staan de hostkeys van de server in het secret `DEPLOY_KNOWN_HOSTS`, in plaats van dat ze bij elke deploy met `ssh-keyscan` worden opgehaald. De fingerprints zijn vooraf vergeleken met die op de server. Laat de server een andere sleutel zien, dan weigert de deploy de verbinding. De eerste deploy met de vaste hostkey slaagde op 21 december.

### P2 Afbeeldingen als base64 in de database

**Review:** Afbeeldingen staan als data-URL in de omschrijving van een onderwerp. `GET /api/issues` zonder `fields` haalt alle omschrijvingen op, inclusief afbeeldingen. De kaart zelf vraagt alleen de velden op die hij nodig heeft, dus het dagelijks gebruik merkt er weinig van.

**Reactie:** `description` gaat uit de standaardvelden van `GET /api/issues` ([#252](https://github.com/fietsersbond-deventer/issues-kaart/pull/252)). Afbeeldingen als bestand opslaan staat nog niet gepland.

### P3 Meerdere instanties: SQLite en gedeelde state

**Review:** SQLite draait zonder `journal_mode=WAL` en `busy_timeout`, en de bewerk-locks staan in het geheugen van één proces. Bij meer dan één instantie per database geeft dat fouten en zien gebruikers elkaars locks niet.

**Reactie:** Niet nodig. Elke afdeling draait als één proces met een eigen databasebestand, dus er schrijven nooit twee app-processen in dezelfde database, en alle gebruikers van een afdeling zien dezelfde locks en live-updates. De dagelijkse back-up leest de database met `sqlite3 .backup`; dat blokkeert de app hoogstens een fractie van een seconde. Gaat de app ooit met meer processen per afdeling draaien, dan zijn `journal_mode=WAL`, `busy_timeout` en een gedeelde berichtenbus alsnog nodig.

### P4 Volledig Material Design Icons-font bij elke bezoeker

**Review:** `@mdi/font` wordt in zijn geheel geladen (font van 394 KB en een entry-CSS van 583 KB), terwijl maar een fractie van de iconen wordt gebruikt.

**Reactie:** Opgelost in [#255](https://github.com/fietsersbond-deventer/issues-kaart/pull/255). Vuetify tekent de iconen nu als SVG via `@nuxt/icon`, en `@mdi/font` is verwijderd. De entry-CSS gaat van 583 KB naar 267 KB, en het font van 394 KB wordt niet meer geladen.

### PR1 Standaardkaart stuurt het IP-adres van bezoekers naar een Amerikaans CDN

**Review:** De standaardondergrond komt van CARTO via Fastly. Elke bezoeker maakt zo zonder toestemming contact met een partij buiten de EU.

**Reactie:** Opgelost in [#254](https://github.com/fietsersbond-deventer/issues-kaart/pull/254). De grijze BRT-Achtergrondkaart van PDOK is de standaardondergrond. Straten zijn daarop ook beter leesbaar, waarover eerder een klacht was. PDOK dekt alleen Nederland.

### A1 Toegankelijkheid en vindbaarheid van de lijstpagina

**Review:** Lighthouse gaf /lijst 84 voor toegankelijkheid en 83 voor SEO: aria-attributen die niet bij hun rol passen, te weinig kleurcontrast, afbeeldingen zonder alt, links zonder naam en een tabel zonder koppen per cel. /kaart en /lijst hebben geen meta description. De redirect van / naar /kaart kost op mobiel ongeveer 0,9 seconde.

**Reactie:** Opgelost in [#253](https://github.com/fietsersbond-deventer/issues-kaart/pull/253). Lokaal gaat /lijst daarmee van 84 naar 97 voor toegankelijkheid en van 83 naar 100 voor SEO; /kaart van 92 naar 100 voor SEO.

- Filterchips hebben een passende rol, miniaturen een `alt`, en rijen zonder afbeelding hebben geen lege link meer.
- Grijze veldlabels halen 4,5:1 contrast.
- /kaart en /lijst hebben een meta description.

Bewuste keuze: de tekstkleur op categoriechips. Wit wordt gebruikt zolang het contrast minstens 3:1 is. Bij de WCAG-grens van 4,5:1 voor kleine tekst krijgen 10 van de 30 paletkleuren zwarte tekst, zoals oranje en middengroen. Dat bleek in een vergelijking niet beter leesbaar.

De redirect van / naar /kaart gebeurt sinds [#260](https://github.com/fietsersbond-deventer/issues-kaart/pull/260) in de server, vóór de Vue-app, in plaats van via een eigen pagina; dat scheelt servertijd. De extra rondgang voor wie / opent blijft, maar de browser onthoudt de 301, dus alleen het eerste bezoek kost die. De kaart op / zelf tonen doen we niet, omdat dan de URL's veranderen (links, sitemap, canonical).

## Metingen na de wijzigingen

Lighthouse op productie (deventer.kaart.fietsersbond.nl), mobiel met gesimuleerde trage 4G, op 21 december, na de deploy en het aanzetten van compressie. De meting is op een andere machine en met een andere Lighthouse-versie gedaan dan in de review; vergelijk de tijden daarom met enige voorzichtigheid.

|                  | /kaart review | /kaart nu | /lijst review | /lijst nu |
| ---------------- | ------------- | --------- | ------------- | --------- |
| Performance      | 50            | 73        | 55            | 78–79     |
| Toegankelijkheid | 100           | 100       | 84            | 100       |
| Best practices   | 93            | 92        | 96            | 96        |
| SEO              | 92            | 100       | 83            | 100       |
| Eerste content   | 15,0 s        | 2,5 s     | 13,1 s        | 2,7–2,9 s |
| Grootste content | 15,8 s        | 2,5 s     | 13,8 s        | 2,7–2,9 s |
| Over de lijn     | 3,5 MB        | 1,7 MB    | 3,0 MB        | 0,9 MB    |

Elke pagina is twee keer gemeten. Eén meting van /kaart gaf een uitschieter (27 s tot de eerste content); de andere metingen liggen dicht bij elkaar.

## Antwoorden op de vragen

De review sluit af met vragen over de server, die Clickhere zonder servertoegang niet kon controleren, en twee vragen aan de Fietsersbond.

| Vraag                                                                               | Antwoord                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bestaan er back-ups van de database? Waar, hoe vaak en hoe lang bewaard?            | Ja. Dagelijks om 01:00 een kopie van elke database via `sqlite3 .backup`, met een integriteitscontrole, naar een aparte server. Van daaruit met restic extern bewaard: 30 dagelijkse en 12 maandelijkse versies.                                                                                                                                                                                                    |
| Is er monitoring, en wie krijgt meldingen?                                          | Ja. Een externe Uptime Kuma-instantie controleert de sites; bij uitval krijgt de beheerder direct een melding.                                                                                                                                                                                                                                                                                                      |
| Hoeveel PM2-instanties draaien er?                                                  | Eén proces per afdeling (PM2 in fork-modus), elk met een eigen databasebestand.                                                                                                                                                                                                                                                                                                                                     |
| Wie heeft SSH- en admintoegang tot de server, en zijn de sleutels persoonlijk?      | Alleen de beheerder, met persoonlijke sleutels per apparaat. Daarnaast een aparte deploysleutel, die alleen als secret in de GitHub-omgeving `production` staat.                                                                                                                                                                                                                                                    |
| Hoe worden OS, Node, nginx en de applicatie bijgewerkt?                             | Debian-updates, ook nginx, installeert unattended-upgrades automatisch; vraagt een update om een herstart (zoals een nieuwe kernel), dan herstart de server om 04:00. PM2 start de apps daarna vanzelf. De applicatie wordt bij elke merge naar `main` via CI gedeployed; Dependabot houdt de dependencies bij. Node.js wordt met de hand bijgewerkt via nvm, volgens `.nvmrc`.                                     |
| Staan de serverinstellingen goed (firewall, open poorten, toegang tot de database)? | Ja. De firewall (ufw) laat van buitenaf alleen SSH (22) en nginx (80, 443 en UDP 443 voor HTTP/3) door; de Node-apps, Matomo en Nextcloud zijn alleen via nginx bereikbaar. SSH accepteert alleen sleutels, ook voor root; inloggen met een wachtwoord staat uit. fail2ban blokkeert misbruik van SSH en nginx. De databases zijn SQLite-bestanden zonder netwerkpoort, van de gebruiker waaronder de apps draaien. |
| S5: wie mag wat? Moeten gewone gebruikers alles kunnen verwijderen?                 | Onderwerpen ja, als bewuste keuze. Welke beheeronderdelen gewone gebruikers mogen gebruiken, stelt een superadmin per afdeling in. Zie [S5](#s5-elke-ingelogde-gebruiker-kan-alles-verwijderen).                                                                                                                                                                                                                    |
| S6: is het tonen van reset-links aan admins gewenst?                                | Nee. Admins zien alleen nog de vervaldatum; de link zelf alleen bij het aanmaken.                                                                                                                                                                                                                                                                                                                                   |

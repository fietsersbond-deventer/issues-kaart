# Reactie op review kaartapplicatie

Reactie op de review van Clickhere Interactive van 16 december 2026. Stand van 21 december 2026.

## Inleiding

Dank voor de grondige review. Een groot deel van de bevindingen is inmiddels opgelost en staat op productie.

De review is gedaan op commit `09b1d4c` van 1 december en de controles op productie op 8 december. Op 9 en 16 december zijn daarna 18 commits toegevoegd die veel van de genoemde punten aanpakken. Deze reactie beschrijft per bevinding de stand van 21 december 2026.

## Al opgelost

Van de vier punten met hoge prioriteit zijn er drie volledig opgelost. Van S1 staat de CSP nog in report-only. Wat van buiten zichtbaar is, is op 21 december gecontroleerd op deventer.kaart.fietsersbond.nl.

| Bevinding                           | Wat er is gedaan                                                                                                                                                                                           | Commit                          | Op productie                      |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | --------------------------------- |
| S1 Security-headers en CSP          | nuxt-security staat aan, met HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy en een CSP in report-only. `x-powered-by` is weg.                                                              | `21369d9`                       | Headers aanwezig, CSP report-only |
| S2 Rate limiting                    | Limieten op inloggen (10 per 5 minuten), reset-verzoek (5 per 15 minuten), reset-bevestiging en check-password. Kleine maximale body op `/api/auth/*`.                                                     | `21369d9`                       |                                   |
| S3 Secure-vlag op cookies           | `secureCookieAttribute` staat in productie aan voor beide tokens.                                                                                                                                          | `e0868c9`                       | `secureCookieAttribute: true`     |
| S4 Sessies na reset of rolwijziging | Refresh tokens worden ingetrokken na een wachtwoordreset, na een wijziging van rol of gebruikersnaam, en bij verwijderen. De rol komt bij elk verzoek uit de database, niet uit het token.                 | `e0868c9`, `8a83b4b`            |                                   |
| S6 Reset-links en tokens            | Reset- en refresh tokens staan gehasht in de database. Beheerders zien alleen de vervaldatum van een openstaande link, de link zelf alleen bij het aanmaken. Er is geen reset-link voor het eigen account. | `e0868c9`, `9183ea4`, `d533e5e` |                                   |
| S7 Matomo-proxy                     | Bezoekers kunnen geen beschermde velden (zoals IP-adres en tijdstip) of site-ID meer zetten. Body en aantal verzoeken zijn begrensd.                                                                       | `c900761`, `4f0f71e`            |                                   |
| S8 Tijdsverschil bij inloggen       | Ook bij een onbekende gebruikersnaam wordt een bcrypt-vergelijking gedaan.                                                                                                                                 | `e0868c9`                       |                                   |
| S8 Naam in de resetmail             | Alle variabele tekst in de mail wordt ge-escaped.                                                                                                                                                          | `d5ea465`                       |                                   |
| C1 CI en deploy                     | Actions staan vast op een commit-SHA. `deploy.sh` draait zonder `-x` en herstart alleen de eigen PM2-app.                                                                                                  | `b2cbb80`, `a54279c`            |                                   |
| D1 pnpm audit                       | De meldingen zijn opgelost met overrides. CI controleert dependencies nu op kwetsbaarheden.                                                                                                                | `1927dd1`, `b2cbb80`            |                                   |
| P1 HTTP/2                           |                                                                                                                                                                                                            |                                 | HTTP/2 actief                     |

## Bewuste keuzes

- **S5 Rechten van ingelogde gebruikers.** Dat elke ingelogde gebruiker onderwerpen, categorieën en teksten kan beheren en verwijderen, is een bewuste keuze. Van de database worden back-ups gemaakt.
- **S3 Inlogtokens niet httpOnly.** De local provider van `@sidebase/nuxt-auth` leest het token in de browser, dus httpOnly is daar niet mogelijk. Voor het refresh-token zou de refresh-flow moeten worden omgebouwd. Dat staat nu niet gepland. Het risico van een gestolen token wordt kleiner zodra de CSP wordt afgedwongen.
- **S7b Afbeelding-import haalt elke URL op.** Alleen admins kunnen de import gebruiken, en een admin kan via de gewone beheerfuncties al veel meer doen dan via deze route. De server geeft alleen iets terug als het antwoord een afbeelding is, dus de inhoud van interne pagina's lekt niet; hooguit is te zien of een adres bestaat. Een download wordt na 20 seconden afgebroken.

## Gepland

Deze punten worden als GitHub-issue opgepakt.

| Bevinding | Wat er gaat gebeuren                                                                                                  |
| --------- | --------------------------------------------------------------------------------------------------------------------- |
| S1        | De CSP afdwingen zodra `/api/csp-report` geen onverwachte overtredingen meer logt.                                    |
| S8        | De gebruikersrol valideren, en voorkomen dat de laatste admin zichzelf degradeert of wordt verwijderd.                |
| C1        | De hostkey van de server als secret opslaan in plaats van `ssh-keyscan` bij elke deploy.                              |
| P2        | `description` uit de standaardvelden van `GET /api/issues` halen.                                                     |
| P4        | `@mdi/font` vervangen door alleen de gebruikte iconen als SVG.                                                        |
| PR1       | De grijze BRT-Achtergrondkaart van PDOK als standaardondergrond, in plaats van CARTO via Fastly.                      |
| A1        | De Lighthouse-punten voor toegankelijkheid op /lijst oplossen en een meta description toevoegen aan /kaart en /lijst. |

Niet gepland:

- **S8 Bewerk-locks.** De locks via WebSocket blijven een hulpmiddel voor gebruikers. De server dwingt ze niet af.
- **P3 SQLite-pragma's.** `journal_mode=WAL` en `busy_timeout` hebben vooral nut bij meerdere processen. Zie de vraag over het aantal PM2-instanties.

## Productie en beheer buiten de code

| Bevinding        | Stand                                                                                                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1 Compressie    | Staat nog open. JavaScript en CSS gaan zonder gzip over de lijn (de grootste JS-chunk is 524 KB, de entry-CSS 597 KB). Dit moet in de nginx-configuratie. |
| P1 Alt-Svc       | De server kondigt nog HTTP/3 aan (`alt-svc: h3=":443"`). Die header weghalen of HTTP/3 echt inschakelen.                                                  |
| D1 Thunderforest | _In te vullen: is de oude sleutel ingetrokken?_                                                                                                           |
| D1 LocationIQ    | _In te vullen: is de sleutel beperkt tot `*.kaart.fietsersbond.nl`?_                                                                                      |

## Antwoorden op de vragen

| Vraag                                                                               | Antwoord                                                                             |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Bestaan er back-ups van de database?                                                | Ja. _In te vullen: waar, hoe vaak en hoe lang bewaard._                              |
| Is er monitoring, en wie krijgt meldingen?                                          | _In te vullen_                                                                       |
| Hoeveel PM2-instanties draaien er?                                                  | _In te vullen_                                                                       |
| Wie heeft SSH- en admintoegang tot de server, en zijn de sleutels persoonlijk?      | _In te vullen_                                                                       |
| Hoe worden OS, Node, nginx en de applicatie bijgewerkt?                             | _In te vullen_                                                                       |
| Staan de serverinstellingen goed (firewall, open poorten, toegang tot de database)? | _In te vullen_                                                                       |
| S5: wie mag wat?                                                                    | Bewuste keuze, zie [Bewuste keuzes](#bewuste-keuzes).                                |
| S6: is het tonen van reset-links aan admins gewenst?                                | Admins zien alleen nog de vervaldatum. De link zelf zien ze alleen bij het aanmaken. |

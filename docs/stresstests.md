# Stresstests

Met deze stresstests bepalen we of de huidige VPS genoeg is, of dat er een
grotere nodig is ([issue 152](https://github.com/fietsersbond-deventer/issues-kaart/issues/152)).
De vraag is of de server 25 of 50 instanties aankan: één PM2-proces per
afdeling, elk met een eigen database.

Er zijn twee soorten tests:

1. **Bezoekers op productie**: Artillery belast één draaiende instantie met
   anonieme bezoekers. Zo zie je wat de echte VPS aankan.
2. **Instanties lokaal**: een script start lokaal N instanties en belast ze
   tegelijk. Zo meet je geheugen en CPU per instantie. Op productie draaien
   geen 25 instanties.

## Vereisten

- Docker. Artillery draait in de container `artilleryio/artillery:2.0.34` en
  staat dus niet in de dependencies. Kies een ander image met `ARTILLERY_IMAGE`.
- Voor de lokale instanties: Linux (het script leest `/proc`), een build
  (`pnpm run build`) en een database met realistische gegevens.

## Scenario's

[`stress/bezoekers.yml`](../stress/bezoekers.yml) bevat drie bezoekersstromen.
Ze doen alleen GET-verzoeken en wijzigen dus niets:

| Scenario             | Aandeel | Verzoeken                                                                  |
| -------------------- | ------- | -------------------------------------------------------------------------- |
| Kaart bekijken       | 60%     | `/kaart` (SSR), legenda's, teksten, daarna 3× onderwerpenlijst + onderwerp |
| Gedeelde link openen | 20%     | `/kaart/<slug>` (SSR)                                                      |
| Lijst doorzoeken     | 20%     | `/lijst` (SSR), zoeken, thumbnails, zoekterm, pagina 2                     |

Statische bestanden (`/_nuxt/*`) en kaarttegels worden niet opgevraagd. Ingelogd
gebruik (reacties, websockets, bewerken) zit niet in de test.

De test faalt als p95 van de responstijd boven 1000 ms komt of meer dan 1% van
de virtuele gebruikers faalt.

## Bezoekers op productie en test

Alle afdelingen en de testomgeving draaien op dezelfde VPS. De URL's staan in
[`stress/targets/`](../stress/targets/); voeg een nieuwe afdeling toe aan
`productie.txt` (zie het overzicht op <https://kaart.fietsersbond.nl>). Met
`TARGETS_FILE` kiest elke virtuele bezoeker een willekeurige afdeling, zodat de
belasting over alle instanties op de VPS verdeeld wordt.

```bash
# Eerst de testomgeving
TARGETS_FILE=stress/targets/test.txt pnpm run stress smoke

# Alle afdelingen tegelijk
TARGETS_FILE=stress/targets/productie.txt pnpm run stress smoke
TARGETS_FILE=stress/targets/productie.txt pnpm run stress load
TARGETS_FILE=stress/targets/productie.txt pnpm run stress stress

# Eén instantie
TARGETS=https://deventer.kaart.fietsersbond.nl pnpm run stress smoke
```

De belasting in de tabel geldt voor de hele run, dus verdeeld over alle doelen.

| Omgeving | Belasting                                                 | Duur  |
| -------- | --------------------------------------------------------- | ----- |
| `smoke`  | 1 nieuwe bezoeker per seconde                             | 30 s  |
| `load`   | oplopend naar 5 per seconde, daarna 5 minuten vast        | 6 min |
| `stress` | oplopend van 2 naar 30 per seconde, daarna 2 minuten piek | 8 min |

Begin met `smoke`. Draai `load` en `stress` buiten drukke uren: de test belast
de echte server, en Matomo telt de bezoeken mogelijk mee. Volg op de VPS
tegelijk `htop` of `pm2 monit`.

Het JSON-rapport staat in `.data/stress/`. Extra Artillery-opties komen na de
omgeving, bijvoorbeeld `pnpm run stress smoke --quiet`.

## Instanties lokaal

```bash
pnpm run build
pnpm run stress:instances -- --instances 25
pnpm run stress:instances -- --instances 50
```

Het script [`scripts/stress-instances.mjs`](../scripts/stress-instances.mjs):

1. maakt een kopie van de database (`NUXT_DB_PATH` of `--db`);
2. start N productie-instanties op poort 4100 en hoger, elk met een eigen
   database en werkmap in `.data/stress/instances/`, zoals onder PM2;
3. bezoekt elke instantie eenmaal en meet na `--idle` seconden het geheugen;
4. belast alle instanties tegelijk met het scenario `instances`
   (`--rate` nieuwe bezoekers per seconde per instantie, standaard 0,1) en
   meet ondertussen elke 2 seconden geheugen (PSS) en CPU per proces;
5. schrijft een samenvatting naar `.data/stress/instances-<tijd>.json`.

Opties: `--instances`, `--base-port`, `--rate`, `--duration`, `--idle`, `--db`
en `--no-load` (alleen geheugen in rust). Zie `--help`.

Logs van de instanties staan in `.data/stress/instances/<n>/server.log`.

### Uitkomst lezen

- **Geheugen in rust per instantie** × het gewenste aantal instanties is het
  minimum aan RAM dat de VPS naast het besturingssysteem nodig heeft. Het
  script meet PSS: geheugen dat processen delen (zoals het Node-programma)
  telt maar één keer mee. Processen die dagen draaien groeien nog; vergelijk
  met `free -m` en `pm2 list` op de VPS.
- **Piekgeheugen onder belasting** laat zien hoeveel ruimte er nodig is bij
  drukte.
- **CPU** is opgeteld over alle instanties; 100% is één kern volledig bezet.
  Artillery draait op dezelfde machine en gebruikt ook CPU.
- **p95/p99 en fouten** laten zien of de instanties nog op tijd antwoorden.

Vergelijk de uitkomst met het geheugen en het aantal kernen van de VPS
(`free -m`, `nproc`). Een lokale machine is meestal sneller dan een VPS; neem
de CPU-cijfers daarom als ondergrens.

## Geheugen begrenzen met PM2

In [`ecosystem.config.example.cjs`](../ecosystem.config.example.cjs) staan twee
opties per instantie:

- `max_memory_restart: "350M"`: PM2 herstart het proces als het geheugen (RSS)
  daarboven komt. PM2 controleert dit ongeveer elke 30 seconden; tijdens de
  herstart is de instantie een paar seconden niet bereikbaar.
- `node_args: "--max-old-space-size=128"`: begrenst de V8-heap. Lokaal maakt dit
  bij korte tests weinig verschil (de heap blijft kleiner), maar het remt de
  groei van processen die dagen draaien. Te laag zorgt voor "heap out of
  memory"; een instantie draaide lokaal nog goed met 64 MB.

Laad wijzigingen met `pm2 reload ecosystem.config.cjs` en volg daarna de kolom
mem en het aantal herstarts in `pm2 list`.

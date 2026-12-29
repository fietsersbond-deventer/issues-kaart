// PM2-configuratie voor meerdere afdelingen op één server, achter nginx.
// Kopieer naar ecosystem.config.cjs (staat in .gitignore) en vul de geheimen in.
// Laad wijzigingen met `pm2 reload ecosystem.config.cjs --update-env && pm2 save`;
// `pm2 restart` leest dit bestand niet opnieuw in.

// Instellingen die voor alle afdelingen gelden.
const shared = {
  script: "./server/index.mjs",
  // Begrens de V8-heap, zodat het proces niet over dagen ongemerkt groeit.
  node_args: "--max-old-space-size=128",
  // Vangnet: herstart het proces als het geheugen (RSS) hierboven komt.
  // Een instantie gebruikt in productie ~150–300 MB; zie docs/stresstests.md.
  max_memory_restart: "350M",

  env: {
    // Alleen bereikbaar via nginx, ook als de firewall ooit uit staat.
    HOST: "127.0.0.1",

    // Versleutelt de sessiecookie (minstens 32 tekens). Een sessie staat in de
    // database van de afdeling, dus een cookie werkt alleen op de site die
    // hem uitgaf; afdelingen mogen dit geheim delen.
    NUXT_APP_SECRET: "<lang willekeurig geheim, bijv. openssl rand -hex 32>",

    // Verplicht voor de migraties: deze gebruiker wordt in elke afdeling
    // superadmin, en wordt aangemaakt als hij nog niet bestaat.
    NUXT_SUPERADMIN_EMAIL: "<e-mailadres van de superadmin>",

    // Mail
    NUXT_NODEMAILER_HOST: "smtp.example.com",
    NUXT_NODEMAILER_PORT: 465,
    NUXT_NODEMAILER_SECURE: true,
    NUXT_NODEMAILER_AUTH_USER: "website@example.com",
    NUXT_NODEMAILER_AUTH_PASS: "<wachtwoord>",
    NUXT_NODEMAILER_FROM: "website@example.com",

    // Matomo (optioneel; leeg = uit)
    NUXT_MATOMO_URL: "https://matomo.example.com",
    NUXT_MATOMO_TRACKER_URL: "matomo.php",
    NUXT_MATOMO_AUTH_TOKEN: "<token>",
    NUXT_PUBLIC_MATOMO_SITE_ID: "1",

    // Adreszoeker LocationIQ (optioneel)
    NUXT_PUBLIC_LOCATIONIQ_API_KEY: "",
  },
};

// Per afdeling: een eigen poort, adres en database.
const apps = [
  {
    name: "deventer",
    env: {
      PORT: 3000,
      // Verplicht: gebruikt in mails en om toegangstokens aan deze site te binden.
      NUXT_PUBLIC_APP_URL: "https://deventer.kaart.example.nl",
      NUXT_DB_PATH: "/var/www/fietsersbond/deventer.sqlite3",
      // Organisatie
      NUXT_PUBLIC_ORGANIZATION_NAME: "Fietsersbond Deventer",
      NUXT_PUBLIC_ORGANIZATION_SHORT_NAME: "Onderwerpen",
      NUXT_PUBLIC_ORGANIZATION_WEBSITE: "https://deventer.fietsersbond.nl/",
      NUXT_PUBLIC_ORGANIZATION_CONTACT_URL:
        "https://deventer.fietsersbond.nl/contact/",
      // Kaart
      NUXT_PUBLIC_MAP_CENTER_LAT: "52.2511467",
      NUXT_PUBLIC_MAP_CENTER_LON: "6.1574997",
      NUXT_PUBLIC_MAP_INITIAL_ZOOM: "13",
      // Optioneel: zoekgebied voor adressen (minLon,minLat,maxLon,maxLat)
      // NUXT_PUBLIC_MAP_SEARCH_BBOX: "6.0,52.1,6.3,52.4",
      // Optioneel: eigen kaartlagen in plaats van de standaardlagen (zie README)
      // NUXT_MAP_LAYERS_PATH: "/var/www/fietsersbond/kaartlagen.deventer.json",
    },
  },
  {
    name: "kampen",
    env: {
      PORT: 3001,
      NUXT_PUBLIC_APP_URL: "https://kampen.kaart.example.nl",
      NUXT_DB_PATH: "/var/www/fietsersbond/kampen.sqlite3",
      NUXT_PUBLIC_ORGANIZATION_NAME: "Fietsersbond Kampen",
      NUXT_PUBLIC_ORGANIZATION_SHORT_NAME: "Onderwerpen",
      NUXT_PUBLIC_ORGANIZATION_WEBSITE: "https://kampen.fietsersbond.nl/",
      NUXT_PUBLIC_ORGANIZATION_CONTACT_URL: "mailto:kampen@fietsersbond.nl",
      NUXT_PUBLIC_MAP_CENTER_LAT: "52.555",
      NUXT_PUBLIC_MAP_CENTER_LON: "5.9111",
      NUXT_PUBLIC_MAP_INITIAL_ZOOM: "13",
    },
  },
];

module.exports = {
  // Eerst de gedeelde instellingen, dan die van de afdeling; env apart
  // samenvoegen, anders vervangt de env van de afdeling de gedeelde env.
  apps: apps.map((app) => ({
    ...shared,
    ...app,
    env: { ...shared.env, ...app.env },
  })),
};

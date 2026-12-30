import { runMigrations } from "../database/runMigrations";
import { getDb } from "../utils/db";
import { cleanUpImages } from "../utils/images";

const DAY_MS = 24 * 60 * 60 * 1000;

function cleanUp() {
  try {
    cleanUpImages(getDb());
  } catch (error) {
    // Morgen opnieuw; de server moet blijven draaien.
    console.error("Foto's opruimen mislukt:", error);
  }
}

export default defineNitroPlugin(async () => {
  await runMigrations();

  // Pas na de migraties: die maken de tabel met foto's aan.
  cleanUp();
  // unref: de timer houdt het afsluiten van de server niet tegen.
  setInterval(cleanUp, DAY_MS).unref();
});

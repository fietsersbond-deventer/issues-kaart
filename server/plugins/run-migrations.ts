import { runMigrations } from "../database/runMigrations";

declare module "nitropack/types" {
  interface NitroRuntimeHooks {
    /** De migraties zijn klaar. Nitro wacht bij het starten niet op plugins. */
    "database:ready": () => void;
  }
}

export default defineNitroPlugin(async (nitroApp) => {
  await runMigrations();
  await nitroApp.hooks.callHook("database:ready");
});

// Gedeelde opzet om routes met hun pad onder server/api aan te roepen.
//
// Echt: de route-handlers, de SQL en een gemigreerde in-memory database met
// een superadmin, een beheerder, een gewone gebruiker en twee categorieën
// (1 "Routes" met de oude kleur #ff0000, 2 "Parking"). Mocks: de Nuxt/H3-laag
// (routeHarness). De test vult params, query en body zelf in; standaard is de
// beheerder ingelogd.
//
// Een testbestand roept setupApiRoutes() aan en laat getDb zelf met vi.mock de
// `context.db` van deze helper teruggeven.
import type { DatabaseSync } from "node:sqlite";
import type { H3Event } from "h3";
import { getEmitter } from "../../server/utils/getEmitter";
import { afterEach, beforeEach, vi } from "vitest";
import { routeHarness, migratedDatabase, seed } from "./server";

/** De database en de mock-request van de lopende test. */
export const context = {} as {
  db: DatabaseSync;
  harness: ReturnType<typeof routeHarness>;
};

const handlers = import.meta.glob<{
  default: (event: H3Event) => unknown;
}>("../../server/api/**/*.ts");

/** Roept de route aan met het pad onder server/api, zonder extensie. */
export async function call<T = unknown>(path: string): Promise<T> {
  const route = await handlers[`../../server/api/${path}.ts`]!();
  return route.default(context.harness.event) as T;
}

/** Roept de route aan met deze body. */
export async function callWith<T = unknown>(
  path: string,
  body: Record<string, unknown>,
) {
  context.harness.input.body = body;
  return call<T>(path);
}

/** Telt hoe vaak een server-event wordt uitgezonden tot het eind van de test. */
const listeners: [string, () => void][] = [];
export function countEvents(event: "categories:changed" | "tags:changed") {
  const listener = vi.fn();
  getEmitter().on(event, listener);
  listeners.push([event, listener]);
  return listener;
}

/** Zet voor elke test in dit bestand een nieuwe database en ingelogde beheerder klaar. */
export function setupApiRoutes() {
  beforeEach(async () => {
    context.harness = routeHarness();
    context.db = await migratedDatabase();
    seed(context.db);
  });

  afterEach(() => {
    listeners
      .splice(0)
      .forEach(([event, listener]) => getEmitter().off(event, listener));
    context.db.close();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
}

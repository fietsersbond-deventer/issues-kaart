// Tests voor withTransaction (server/utils/withTransaction.ts) met een echte
// SQLite-database in het geheugen.
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withTransaction } from "../../server/utils/withTransaction";

let db: DatabaseSync;

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE names (name TEXT)");
});

afterEach(() => db.close());

const addName = (name: string) =>
  db.prepare("INSERT INTO names VALUES (?)").run(name);
const storedNames = () =>
  db
    .prepare("SELECT name FROM names")
    .all()
    .map((row) => row.name);

describe("withTransaction", () => {
  it("bewaart de wijzigingen en geeft het resultaat terug", () => {
    const result = withTransaction(db, () => {
      addName("Brink");
      return "klaar";
    });

    expect(result).toBe("klaar");
    expect(storedNames()).toEqual(["Brink"]);
  });

  it("draait alles terug en geeft de fout door", () => {
    const failHalfway = () => {
      addName("Brink");
      throw new Error("mislukt");
    };

    expect(() => withTransaction(db, failHalfway)).toThrow("mislukt");
    expect(storedNames()).toEqual([]);
  });

  it("laat na een fout een nieuwe transactie toe", () => {
    expect(() =>
      withTransaction(db, () => {
        throw new Error("mislukt");
      }),
    ).toThrow();

    withTransaction(db, () => addName("Brink"));

    expect(storedNames()).toEqual(["Brink"]);
  });
});

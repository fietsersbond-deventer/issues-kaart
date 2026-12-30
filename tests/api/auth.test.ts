// Inloggen, wachtwoordsterkte en wachtwoordherstel.
// Opzet: helpers/auth.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { admin } from "../helpers/server";
import {
  context,
  setupAuth,
  STRONG_PASSWORD,
  sendMail,
  post,
  login,
  sessionToken,
  storedSessions,
  storedResetTokens,
  hashToken,
  insertResetToken,
  tomorrow,
  mailedResetToken,
  adminPasswordMatches,
} from "../helpers/auth";

vi.mock("../../server/utils/db", () => ({ getDb: () => context.db }));

setupAuth();

describe("inloggen", () => {
  it("geeft de gebruiker terug zonder wachtwoordhash", async () => {
    const result = await login();

    expect(result.user).toEqual(admin);
    expect(result).not.toHaveProperty("password_hash");
  });

  it("zet de gebruiker in de sessiecookie, met het sessietoken in het geheime deel", async () => {
    const result = await login();

    expect(context.sessionCookie.user).toEqual(admin);
    expect(result).not.toHaveProperty("secure");
    const { findSessionUser } = await import("../../server/utils/sessions");
    expect(findSessionUser(sessionToken())).toEqual(admin);
  });

  it("trekt een eerdere sessie in dezelfde browser in", async () => {
    await login();
    const previous = sessionToken();

    await login();

    const { findSessionUser } = await import("../../server/utils/sessions");
    expect(findSessionUser(previous)).toBeUndefined();
    expect(findSessionUser(sessionToken())).toEqual(admin);
  });

  it("weigert een verzoek zonder gebruikersnaam en wachtwoord met 400", async () => {
    await expect(post("login.post", {})).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it.each([
    {
      credentials: "een onbekende gebruiker",
      username: "absent",
      password: STRONG_PASSWORD,
    },
    {
      credentials: "een fout wachtwoord",
      username: admin.username,
      password: "wrong",
    },
  ])(
    "weigert $credentials met 401 en maakt geen sessie aan",
    async ({ username, password }) => {
      await expect(
        post("login.post", { username, password }),
      ).rejects.toMatchObject({ statusCode: 401 });

      expect(storedSessions()).toEqual([]);
      expect(context.sessionCookie).toEqual({});
    },
  );

  it("weigert een gebruiker die nog geen wachtwoord heeft ingesteld met 401", async () => {
    const { NO_PASSWORD_HASH } =
      await import("../../server/utils/passwordResetTokens");
    context.db
      .prepare("UPDATE users SET password_hash = ? WHERE id = ?")
      .run(NO_PASSWORD_HASH, admin.id);

    await expect(
      post("login.post", { username: admin.username, password: "!" }),
    ).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe("wachtwoordsterkte", () => {
  beforeEach(() => insertResetToken("valid", tomorrow()));

  it("weigert een verzoek zonder wachtwoord met 400", async () => {
    await expect(
      post("check-password.post", { token: "valid" }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it.each([
    { link: "zonder token", token: undefined },
    { link: "met een onbekend token", token: "unknown" },
  ])("weigert een verzoek $link met 401", async ({ token }) => {
    await expect(
      post("check-password.post", { password: STRONG_PASSWORD, token }),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it("weigert een verlopen token met 401", async () => {
    insertResetToken("expired", new Date(Date.now() - 1000).toISOString());

    await expect(
      post("check-password.post", {
        password: STRONG_PASSWORD,
        token: "expired",
      }),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it("keurt een zwak wachtwoord af en noemt de minimale score", async () => {
    expect(
      await post("check-password.post", {
        password: "password",
        token: "valid",
      }),
    ).toMatchObject({ isStrong: false, minimumScore: 3 });
  });

  it("keurt een sterk wachtwoord goed", async () => {
    expect(
      await post("check-password.post", {
        password: STRONG_PASSWORD,
        token: "valid",
      }),
    ).toMatchObject({ isStrong: true });
  });

  it("keurt een wachtwoord van meer dan 128 tekens af", async () => {
    expect(
      await post("check-password.post", {
        password: STRONG_PASSWORD.repeat(5).slice(0, 129),
        token: "valid",
      }),
    ).toMatchObject({
      isStrong: false,
      feedback: { warning: expect.stringContaining("te lang") },
    });
  });
});

describe("wachtwoordherstel aanvragen", () => {
  const REQUEST = "reset-password/request.post";

  it("weigert een verzoek zonder e-mailadres met 400", async () => {
    await expect(post(REQUEST, {})).rejects.toMatchObject({ statusCode: 400 });
  });

  it("geeft voor een onbekend adres hetzelfde antwoord, maar verstuurt geen mail", async () => {
    expect(await post(REQUEST, { email: "unknown@example.test" })).toEqual({
      success: true,
    });

    expect(sendMail).not.toHaveBeenCalled();
  });

  it("mailt een bekende gebruiker een link met een geldig hersteltoken", async () => {
    expect(await post(REQUEST, { email: admin.username })).toEqual({
      success: true,
    });

    expect(sendMail).toHaveBeenLastCalledWith(
      expect.objectContaining({ to: admin.username }),
    );
    const { findPasswordResetUserId } =
      await import("../../server/utils/passwordResetTokens");
    expect(findPasswordResetUserId(mailedResetToken())).toBe(admin.id);
  });

  it("antwoordt een bekende gebruiker hetzelfde als de mail blijft hangen of mislukt", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    sendMail.mockReturnValueOnce(new Promise(() => {}));
    expect(await post(REQUEST, { email: admin.username })).toEqual({
      success: true,
    });

    sendMail.mockRejectedValueOnce(new Error("mailserver onbereikbaar"));
    expect(await post(REQUEST, { email: admin.username })).toEqual({
      success: true,
    });
    await vi.waitFor(() => expect(logged).toHaveBeenCalled());
    logged.mockRestore();
  });

  it("slaat het hersteltoken alleen gehasht op", async () => {
    await post(REQUEST, { email: admin.username });

    expect(storedResetTokens()).toEqual([hashToken(mailedResetToken())]);
  });

  it("escapet de naam van de gebruiker in de HTML van de mail", async () => {
    context.db
      .prepare("UPDATE users SET name = ? WHERE id = ?")
      .run("<b>Jan</b>", admin.id);

    await post(REQUEST, { email: admin.username });

    const { html } = sendMail.mock.lastCall![0] as { html: string };
    expect(html).toContain("&lt;b&gt;Jan&lt;/b&gt;");
  });

  it("vervangt een eerder hersteltoken door een nieuw", async () => {
    await post(REQUEST, { email: admin.username });
    const [first] = storedResetTokens();

    await post(REQUEST, { email: admin.username });

    const tokens = storedResetTokens();
    expect(tokens).toHaveLength(1);
    expect(tokens[0]).not.toBe(first);
  });
});

describe("wachtwoordherstel bevestigen", () => {
  const CONFIRM = "reset-password/confirm.post";
  const NEW_PASSWORD = `${STRONG_PASSWORD}NEW`;

  it("weigert een verzoek zonder token en wachtwoord met 400", async () => {
    await expect(post(CONFIRM, {})).rejects.toMatchObject({ statusCode: 400 });
  });

  it("weigert een zwak wachtwoord met 400", async () => {
    insertResetToken("valid", tomorrow());

    await expect(
      post(CONFIRM, { token: "valid", password: "123" }),
    ).rejects.toMatchObject({ statusCode: 400 });

    expect(adminPasswordMatches(STRONG_PASSWORD)).toBe(true);
  });

  it("weigert een onbekend token met 400", async () => {
    await expect(
      post(CONFIRM, { token: "unknown", password: NEW_PASSWORD }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("stelt met een geldig token het nieuwe wachtwoord in", async () => {
    insertResetToken("valid", tomorrow());

    expect(
      await post(CONFIRM, { token: "valid", password: NEW_PASSWORD }),
    ).toEqual({ success: true });

    expect(adminPasswordMatches(NEW_PASSWORD)).toBe(true);
  });

  it("verwijdert het token na gebruik, zodat het geen tweede keer werkt", async () => {
    insertResetToken("valid", tomorrow());
    await post(CONFIRM, { token: "valid", password: NEW_PASSWORD });

    expect(storedResetTokens()).toEqual([]);
    await expect(
      post(CONFIRM, { token: "valid", password: NEW_PASSWORD }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("weigert een wachtwoord van meer dan 128 tekens met 400", async () => {
    insertResetToken("valid", tomorrow());

    await expect(
      post(CONFIRM, {
        token: "valid",
        password: NEW_PASSWORD.repeat(5).slice(0, 129),
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("beëindigt de bestaande sessies van de gebruiker", async () => {
    await login();
    const token = sessionToken();
    insertResetToken("valid", tomorrow());

    await post(CONFIRM, { token: "valid", password: NEW_PASSWORD });

    const { findSessionUser } = await import("../../server/utils/sessions");
    expect(findSessionUser(token)).toBeUndefined();
  });

  it("weigert een token dat vandaag om middernacht (UTC) verliep", async () => {
    // ISO-datum zoals de server die opslaat; vergeleken via julianday().
    context.db.exec(
      `INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES (${admin.id}, 'expired', strftime('%Y-%m-%dT00:00:00.000Z', 'now'))`,
    );

    await expect(
      post(CONFIRM, { token: "expired", password: STRONG_PASSWORD }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

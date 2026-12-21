import { expect, type APIRequestContext } from "@playwright/test";
import { password } from "../seed.js";

/** Logs in and returns the session cookie as request headers. */
export async function apiHeaders(
  request: APIRequestContext,
  username = "user@example.test",
) {
  const response = await request.post("/api/auth/login", {
    data: { username, password },
  });
  expect(response.ok()).toBeTruthy();
  const session = response
    .headersArray()
    .find(
      ({ name, value }) =>
        name.toLowerCase() === "set-cookie" &&
        value.startsWith("nuxt-auth-session="),
    );
  expect(session).toBeDefined();
  return { Cookie: session!.value.split(";")[0]! };
}

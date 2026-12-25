import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomInt } from "node:crypto";

process.env.NODE_ENV = "test";
const { app, pool: db } = await import("./server.mjs");
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const base = "http://127.0.0.1:" + server.address().port + "/api/";
let sms;
app.locals.deliver = (message) => {
  sms = message;
};
const number = () => String(randomInt(7000000000, 7999999999));
const phone = number(),
  alternate = number(),
  linked = number();
let cookie = "";
async function post(path, data = {}, expected = 200) {
  const response = await fetch(base + path, {
    method: "POST",
    headers: { "content-type": "application/json", "X-Portal": "web", cookie },
    body: JSON.stringify(data),
  });
  const body = await response.json();
  assert.equal(response.status, expected, JSON.stringify(body));
  if (response.headers.has("set-cookie"))
    cookie = response.headers.get("set-cookie").split(";")[0];
  return body;
}
async function otp(action, phone, target = phone) {
  sms = undefined;
  const data = await post("send", {
    action,
    phone,
    ...(action === "register" ? { name: "Test user", email: "" } : {}),
  });
  assert.equal(data.code, undefined);
  assert.equal(sms?.target, target);
  assert.equal(sms.action, action);
  return { id: data.id, code: sms.code };
}
test("Module 1 local integration", async (t) => {
  let userId;
  try {
    await t.test(
      "TLS, origin checks, malformed requests and private login responses",
      async () => {
        const { rows } = await db.query(
          "SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()",
        );
        assert.equal(rows[0].ssl, true);
        const headers = {
          "content-type": "application/json",
          "X-Portal": "web",
        };
        for (const [extra, status] of [
          [{ origin: "https://example.org" }, 403],
          [{}, 400],
        ]) {
          const response = await fetch(base + "session", {
            method: "POST",
            headers: { ...headers, ...extra },
            body: "{",
          });
          assert.equal(response.status, status);
          assert.doesNotMatch(await response.text(), /SyntaxError|server.mjs/);
        }
        const unknown = number();
        const response = await post("send", {
          action: "login",
          phone: unknown,
        });
        assert.ok(response.id);
        assert.equal(sms, undefined);
        await db.query("DELETE FROM challenges WHERE challenge_id=$1", [
          response.id,
        ]);
      },
    );
    await t.test(
      "sign-up, role enforcement, session, profile and OTP reuse",
      async () => {
        await post("me", {}, 401);
        await post(
          "send",
          {
            action: "register",
            phone,
            name: "Fake",
            email: "",
            role: "Administrator",
          },
          400,
        );
        const payload = await otp("register", phone);
        const user = await post("verify", payload);
        userId = user.id;
        assert.equal(user.role, "Customer");
        await post("verify", payload, 400);
        await post("staff/Agent", {}, 403);
        await post("profile", { name: "Updated", email: "a@example.org" });
        assert.equal((await post("me")).name, "Updated");
      },
    );
    await t.test("connections and alternate verification", async () => {
      await post("send", { action: "sim", phone }, 400);
      await post("send", { action: "alternate", phone }, 400);
      assert.ok(
        (await post("verify", await otp("link", linked))).lines.includes(
          linked,
        ),
      );
      await post("verify", await otp("alternate", alternate));
      await post("send", { action: "sim", phone: number() }, 403);
      const sim = await otp("sim", linked, alternate);
      const saved = cookie;
      cookie = "";
      await post("verify", sim, 403);
      cookie = saved;
      await post("verify", sim);
      await post("verify", sim, 400);
      assert.equal(
        (
          await db.query(
            "SELECT phone FROM sim_verifications WHERE user_id=$1",
            [userId],
          )
        ).rows[0].phone,
        linked,
      );
      const previous = cookie;
      await post("logout");
      cookie = previous;
      await post("me", {}, 401);
      cookie = "";
    });
    await t.test(
      "login expiry, wrong attempts, resend lockout and recovery",
      async () => {
        const payload = await otp("login", phone);
        await db.query(
          "UPDATE challenges SET expires=0,sent=0 WHERE challenge_id=$1",
          [payload.id],
        );
        await post("verify", payload, 400);
        const first = await otp("login", phone);
        await post("verify", { ...first, code: "000000" }, 400);
        await db.query("UPDATE challenges SET sent=0 WHERE challenge_id=$1", [
          first.id,
        ]);
        const retry = await otp("login", phone);
        await post("verify", first, 400);
        for (const status of [400, 429])
          await post("verify", { ...retry, code: "000000" }, status);
        await post("verify", retry, 429);
        await post("send", { action: "login", phone }, 429);
        await db.query(
          "UPDATE challenges SET locked=1,sent=0 WHERE challenge_id=$1",
          [retry.id],
        );
        assert.equal(
          (await post("verify", await otp("login", phone))).id,
          userId,
        );
        await post("logout");
      },
    );
    for (const [i, role] of [
      "Agent",
      "Product-Manager",
      "Administrator",
    ].entries()) {
      await t.test(role + " access boundaries", async () => {
        await post("verify", await otp("login", "900000000" + (i + 2)));
        await post("staff/" + role);
        await post("staff/" + (i ? "Agent" : "Administrator"), {}, 403);
        await post("send", { action: "link", phone: number() }, 403);
        await post("logout");
      });
    }
  } finally {
    if (userId)
      await db.query("DELETE FROM users WHERE id=$1 AND phone=$2", [
        userId,
        phone,
      ]);
    server.close();
    await db.end();
  }
});

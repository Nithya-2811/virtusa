import test from "node:test";
import assert from "node:assert/strict";
import mysql from "mysql2/promise";
import { readFile } from "node:fs/promises";
import { randomInt } from "node:crypto";

const db = await mysql.createConnection({
  host: "127.0.0.1",
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  port: Number(process.env.DB_PORT),
  database: "telecome_auth",
});
const number = () => String(randomInt(7000000000, 7999999999));
const phone = number(),
  alternate = number(),
  linked = number();
let cookie = "";
async function post(path, data = {}, expected = 200) {
  const response = await fetch("http://127.0.0.1:4000/api/" + path, {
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
  const data = await post("send", {
    action,
    phone,
    ...(action === "register" ? { name: "Test user", email: "" } : {}),
  });
  assert.equal(data.code, undefined);
  const sms = (await readFile("sms.log", "utf8"))
    .trim()
    .split("\n")
    .filter((line) => line.includes(action + " | to +91 " + target))
    .at(-1);
  assert.ok(sms);
  return { id: data.id, code: sms.slice(-6) };
}
test("Module 1 local integration", async (t) => {
  let userId;
  try {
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
          await db.execute(
            "SELECT phone FROM sim_verifications WHERE userId=?",
            [userId],
          )
        )[0][0].phone,
        linked,
      );
      await post("logout");
      await post("me", {}, 401);
    });
    await t.test(
      "login expiry, wrong attempts, resend lockout and recovery",
      async () => {
        const payload = await otp("login", phone);
        await db.execute(
          "UPDATE challenges SET expires=0,sent=0 WHERE challengeId=?",
          [payload.id],
        );
        await post("verify", payload, 400);
        const retry = await otp("login", phone);
        for (const status of [400, 400, 429])
          await post("verify", { ...retry, code: "000000" }, status);
        await post("verify", retry, 429);
        await post("send", { action: "login", phone }, 429);
        await db.execute(
          "UPDATE challenges SET locked=1,sent=0 WHERE challengeId=?",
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
      await db.execute("DELETE FROM users WHERE id=? AND phone=?", [
        userId,
        phone,
      ]);
    await db.end();
  }
});

import express from "express";
import cookies from "cookie-parser";
import mysql from "mysql2/promise";
import { readFile } from "node:fs/promises";
import {
  randomInt,
  randomUUID,
  randomBytes,
  createHash,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";

const env = process.env;
const testing = !import.meta.main && env.NODE_ENV === "test";
const database = testing ? "telecome_auth_test" : "telecome_auth";
if (env.NODE_ENV === "production")
  throw Error("Simulated SMS is only available in the local demo.");
const ca = await readFile(new URL("mysql-ca.pem", import.meta.url)).catch(
  (err) => {
    if (err.code !== "ENOENT") throw err;
    throw Error(
      "Copy your local MySQL server's ca.pem to backend/mysql-ca.pem. See README.md.",
    );
  },
);
const options = {
  host: "127.0.0.1",
  port: Number(env.DB_PORT),
  // MySQL's generated certificate has no loopback SAN. Trust only this instance's CA.
  ssl: {
    ca,
    rejectUnauthorized: true,
    verifyIdentity: false,
    minVersion: "TLSv1.2",
  },
  user: env.DB_USER,
  password: env.DB_PASSWORD,
};
const init = await mysql.createConnection(options);
await init.query(
  "CREATE DATABASE IF NOT EXISTS " + database + " CHARACTER SET utf8mb4",
);
await init.end();
export const pool = mysql.createPool({ ...options, database, queueLimit: 50 });
for (const sql of (
  await readFile(new URL("schema.sql", import.meta.url), "utf8")
).split(";"))
  if (sql.trim()) await pool.query(sql);
export const app = express();
app.disable("x-powered-by");
app.locals.deliver = ({ action, target, code }) =>
  console.log(action, "to +91 ******" + target.slice(-4), "OTP", code);
const instance = randomUUID();
const otpKey = randomBytes(32);
const otpDigest = (id, code) =>
  createHmac("sha256", otpKey)
    .update(id + code)
    .digest();
const hash = (value) => createHash("sha256").update(value).digest("hex");
const phone = z.string().regex(/^[6-9]\d{9}$/);
const profile = z
  .object({
    name: z.string().trim().min(2).max(80),
    email: z.union([z.literal(""), z.email().max(254)]),
  })
  .strict();
const check = (value, message, status = 400) => {
  if (!value) throw Object.assign(new Error(message), { status });
};
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  res.set("X-Content-Type-Options", "nosniff");
  const origin = req.get("Origin");
  if (
    (origin &&
      ![
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "http://127.0.0.1:4000",
        "http://localhost:4000",
      ].includes(origin)) ||
    !["localhost", "127.0.0.1"].includes(req.hostname) ||
    (req.method !== "GET" &&
      (!req.is("application/json") || req.get("X-Portal") !== "web"))
  )
    return res.sendStatus(403);
  next();
});

app.use(
  ["/api/send", "/api/verify"],
  rateLimit({
    windowMs: 60000,
    limit: 60,
    legacyHeaders: false,
    message: { error: "Too many requests. Try again in a minute." },
  }),
);
app.use(cookies(), express.json({ limit: "8kb", inflate: false }));

// One transaction per action. Row locks serialize retries, resends and verification.
function route(path, handler, roles) {
  app.post("/api/" + path, async (req, res) => {
    const db = await pool.getConnection();
    const query = async (sql, ...args) => (await db.execute(sql, args))[0];
    const one = async (...args) => (await query(...args))[0];
    try {
      await db.beginTransaction();
      const sid = hash(
        typeof req.cookies.veya === "string" ? req.cookies.veya : "",
      );
      const user = await one(
        "SELECT u.* FROM users u JOIN sessions s ON s.userId=u.id WHERE digest=? AND expires>? FOR UPDATE",
        sid,
        Date.now(),
      );
      if (roles) {
        check(user, "Please sign in again.", 401);
        check(roles.includes(user.role), "Access denied.", 403);
      }
      const result = await handler({
        user,
        query,
        one,
        sid,
        res,
        body: req.body,
      });
      await db.commit();
      if (res.locals.sms) app.locals.deliver(res.locals.sms);
      res.status(result.status || 200).json(result);
    } catch (e) {
      await db.rollback();
      if (e instanceof z.ZodError)
        return res
          .status(400)
          .json({ error: "Check the information you entered." });
      if (e.code === "ER_DUP_ENTRY")
        return res
          .status(409)
          .json({ error: "This number is already registered." });
      if (!e.status) console.error(e.code || e.message);
      res.status(e.status || 500).json({
        error: e.status
          ? e.message
          : "Unable to process this request. Please try again.",
      });
    } finally {
      db.release();
    }
  });
}
const roles = ["Customer", "Agent", "Product Manager", "Administrator"];
const account = async (query, user) => ({
  ...user,
  lines: (
    await query(
      "SELECT phone FROM connections WHERE userId=? ORDER BY phone",
      user.id,
    )
  ).map((x) => x.phone),
});
route("me", ({ query, user }) => account(query, user), roles);
route("session", async ({ query, user }) => ({
  user: user ? await account(query, user) : null,
}));
route("logout", async ({ query, sid, res }) => {
  await query("DELETE FROM sessions WHERE digest=?", sid);
  res.clearCookie("veya");
  return { ok: true };
});
route(
  "profile",
  async ({ body, query, user }) => {
    const data = profile.parse(body);
    await query(
      "UPDATE users SET name=?,email=? WHERE id=?",
      data.name,
      data.email,
      user.id,
    );
    return account(query, { ...user, ...data });
  },
  roles,
);
// Staff may view their own identity and assigned permissions only in Module 1.
for (const role of roles.slice(1))
  route(
    "staff/" + role.replace(" ", "-"),
    ({ user }) => ({ role: user.role, name: user.name, phone: user.phone }),
    [role],
  );

const request = z.discriminatedUnion("action", [
  z.object({ action: z.literal("register"), phone, ...profile.shape }).strict(),
  ...["login", "link", "alternate", "sim"].map((action) =>
    z.object({ action: z.literal(action), phone }).strict(),
  ),
]);
const sessionActions = ["link", "alternate", "sim"];
route("send", async ({ body, user, one, query, sid, res }) => {
  const data = request.parse(body);
  const { action, phone: number } = data;
  let target = number;
  const privateAction = sessionActions.includes(action);
  if (privateAction) {
    check(user, "Please sign in again.", 401);
    check(user.role === "Customer", "Customer access required.", 403);
    if (action === "sim") {
      check(user.alternate, "First verify an alternate contact.");
      check(
        await one(
          "SELECT phone FROM connections WHERE userId=? AND phone=?",
          user.id,
          number,
        ),
        "Select your own connection.",
        403,
      );
      check(number !== user.alternate, "Choose a different alternate contact.");
      target = user.alternate;
    }
    data.sid = sid;
  }
  const owner = await one("SELECT * FROM connections WHERE phone=?", number);
  const deliver =
    action === "login"
      ? Boolean(await one("SELECT id FROM users WHERE phone=?", number))
      : action !== "register" || !owner;
  if (action === "link") {
    check(!owner, "This number is already linked.");
    check(
      number !== user.alternate,
      "Your alternate contact must stay separate.",
    );
  }
  if (action === "alternate") {
    check(!user.alternate, "Alternate contact already set.");
    check(owner?.userId !== user.id, "Use a number outside your account.");
  }
  const scope = privateAction
    ? action + "-" + user.id
    : (action === "login" ? "phone-" : "register-") + number;
  await query("INSERT IGNORE INTO challenges(scopeKey) VALUES (?)", scope);
  const row = await one(
    "SELECT * FROM challenges WHERE scopeKey=? FOR UPDATE",
    scope,
  );
  const now = Date.now();
  check(
    row.locked <= now,
    "Too many attempts. Try again in " +
      Math.ceil((row.locked - now) / 60000) +
      " min.",
    429,
  );
  check(
    row.sent + 30000 <= now,
    "Please wait " +
      Math.ceil((row.sent + 30000 - now) / 1000) +
      " seconds before requesting another code.",
    429,
  );
  const code = String(randomInt(100000, 1000000));
  const id = randomUUID();
  const expires = now + 300000;
  await query(
    "UPDATE challenges SET challengeId=?,payload=?,digest=?,expires=?,sent=?,failures=IF(locked>0,0,failures),locked=0 WHERE scopeKey=?",
    id,
    JSON.stringify({
      ...(deliver ? { ...data, target } : { action: "unavailable" }),
      instance,
    }),
    otpDigest(id, code).toString("hex"),
    expires,
    now,
    scope,
  );
  if (deliver) res.locals.sms = { action, target, code };
  return { id, expires, last: target.slice(-4) };
});
route("verify", async ({ body, user, query, one, sid, res }) => {
  const { id, code } = z
    .object({ id: z.uuid(), code: z.string().regex(/^\d{6}$/) })
    .strict()
    .parse(body);
  const row = await one(
    "SELECT * FROM challenges WHERE challengeId=? FOR UPDATE",
    id,
  );
  check(row, "Code already used or replaced.");
  const {
    action,
    phone: number,
    name,
    email,
    target,
    sid: bound,
  } = row.payload;
  if (bound)
    check(
      user?.role === "Customer" && sid === bound,
      "Sign in again to continue.",
      403,
    );
  const now = Date.now();
  check(
    row.locked <= now,
    "Too many attempts. Request a new code after the 15-minute lock.",
    429,
  );
  check(
    row.payload.instance === instance && now < row.expires,
    "Code expired. Request a new one.",
  );
  if (!timingSafeEqual(otpDigest(id, code), Buffer.from(row.digest, "hex"))) {
    const attempts = row.failures + 1;
    await query(
      "UPDATE challenges SET failures=?,locked=? WHERE challengeId=?",
      attempts,
      attempts >= 3 ? now + 900000 : 0,
      id,
    );
    return {
      status: attempts >= 3 ? 429 : 400,
      error:
        attempts >= 3
          ? "Too many attempts. Locked for 15 minutes."
          : "Incorrect code. " + (3 - attempts) + " attempts left.",
    };
  }
  check(action !== "unavailable", "Unable to verify this code.");
  if (action === "register") {
    const result = await query(
      "INSERT INTO users(phone,name,email) VALUES (?,?,?)",
      number,
      name,
      email,
    );
    await query(
      "INSERT INTO connections VALUES (?,?)",
      number,
      result.insertId,
    );
  }
  if (action === "login" || action === "register") {
    user = await one("SELECT * FROM users WHERE phone=?", number);
    const token = randomBytes(32).toString("hex");
    await query("DELETE FROM sessions WHERE digest=? OR expires<=?", sid, now);
    await query(
      "INSERT INTO sessions VALUES (?,?,?)",
      hash(token),
      user.id,
      now + 28800000,
    );
    res.cookie("veya", token, {
      httpOnly: true,
      sameSite: "strict",
      maxAge: 28800000,
    });
  } else if (action === "link") {
    check(user.alternate !== number, "Alternate contact cannot be linked.");
    await query("INSERT INTO connections VALUES (?,?)", number, user.id);
  } else if (action === "alternate") {
    check(
      !user.alternate &&
        !(await one(
          "SELECT phone FROM connections WHERE userId=? AND phone=?",
          user.id,
          number,
        )),
      "Invalid alternate contact.",
    );
    await query("UPDATE users SET alternate=? WHERE id=?", number, user.id);
    user.alternate = number;
  } else if (action === "sim") {
    check(
      user.alternate === target && target !== number,
      "Alternate contact changed.",
    );
    await query(
      "INSERT INTO sim_verifications(userId,phone) VALUES (?,?)",
      user.id,
      number,
    );
  }
  await query("DELETE FROM challenges WHERE challengeId=?", id);
  return account(query, user);
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = [400, 413, 415].includes(err.status) ? err.status : 500;
  res
    .status(status)
    .json({
      error: status === 500 ? "Service unavailable." : "Invalid request body.",
    });
});

if (process.argv.includes("--seed") || testing) {
  for (const [i, role] of roles.entries()) {
    const num = "900000000" + (i + 1);
    await pool.query(
      "INSERT IGNORE INTO users(phone,name,role) VALUES (?,?,?)",
      [num, ["Aarav Rao", "Meera Shah", "Sam Roy", "Asha Das"][i], role],
    );
    await pool.query(
      "INSERT IGNORE INTO connections SELECT phone,id FROM users WHERE phone=?",
      [num],
    );
  }
  if (!testing) await pool.end();
} else if (import.meta.main)
  app.listen(4000, "127.0.0.1", () =>
    console.log("Veya API on http://127.0.0.1:4000"),
  );

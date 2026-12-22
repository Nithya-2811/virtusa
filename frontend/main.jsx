import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  CircleAlert,
  LogIn,
  UserRoundPlus,
  ArrowLeft,
  CircleHelp,
  ShieldCheck,
  Smartphone,
  UserRound,
  LogOut,
  Plus,
  CardSim,
  Check,
  LockKeyhole,
  X,
  ChevronRight,
} from "lucide-react";
import "@fontsource-variable/geist";
import "./style.css";
import AccountArt from "./AccountArt";
import { Challenge, Phone, Profile, Submit, nationalNumber } from "./Fields";
import Scene, { Logo } from "./Scene";

async function api(path, data = {}) {
  const res = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Portal": "web" },
    body: JSON.stringify(data),
  });
  if (!res.headers.get("content-type")?.includes("json"))
    throw Error("Unable to reach the account service.");
  const json = await res.json();
  if (!res.ok) throw Object.assign(Error(json.error), { status: res.status });
  return json;
}
const format = (n) => "+91 " + n.slice(0, 5) + " " + n.slice(5);
function Help({ close }) {
  const ref = useRef();
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog ref={ref} onClose={close}>
      <button className="close" aria-label="Close" onClick={close}>
        <X />
      </button>
      <h2>Account help</h2>
      <h3>Which number should I use?</h3>
      <p>
        Sign in with your primary 10-digit mobile number. New here? Create an
        account first.
      </p>
      <h3>Where is my OTP?</h3>
      <p>
        This local demo writes simulated SMS messages to the backend terminal
        and backend/sms.log. Each code lasts five minutes. Three wrong codes
        lock verification for 15 minutes.
      </p>
      <h3>Replacing a SIM?</h3>
      <p>
        Verify a separate contact in your account first. A fresh code will go to
        that contact when you select a line.
      </p>
    </dialog>
  );
}
const slides = [
  ["Stay connected.", "One account for all your mobile connections."],
  [
    "Your number, your key.",
    "Sign in with a one-time code sent to your phone.",
  ],
  ["Protect your SIM.", "Verify replacements with a separate contact."],
];
function Hero() {
  const [slide, set] = useState(0);
  return (
    <aside>
      <Scene />
      <Logo />
      <div className="caption">
        <div key={slide} className="enter">
          <h2>{slides[slide][0]}</h2>
          <p>{slides[slide][1]}</p>
        </div>
        <div className="dots">
          {slides.map(([title], i) => (
            <button
              key={i}
              aria-label={title}
              aria-pressed={slide === i}
              onClick={() => set(i)}
            />
          ))}
        </div>
      </div>
    </aside>
  );
}
const actions = {
  login: ["Welcome back", "Sign in to Veya with your mobile number."],
  register: ["Create account", "Enter your details to get started with Veya."],
  link: [
    "Link a number",
    "Verify another mobile number to add it to this account.",
  ],
  alternate: [
    "Alternate contact",
    "Use a different number you trust. Once verified, this contact is fixed for SIM replacement.",
  ],
  sim: [
    "Verify SIM replacement",
    "Confirm your identity using your verified alternate contact.",
  ],
};
function App() {
  const [user, setUser] = useState(null),
    [mode, setMode] = useState("login"),
    [challenge, setChallenge] = useState(null),
    [draft, setDraft] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [help, setHelp] = useState(false),
    [line, setLine] = useState(""),
    [ready, setReady] = useState(false);
  function go(next, values = null) {
    setDraft(values);
    setMode(next);
    setChallenge(null);
    setError("");
    setNotice("");
  }
  function home(data) {
    setUser(data);
    setLine(data.phone);
    go("account");
  }
  useEffect(() => {
    api("session")
      .then(({ user }) => user && home(user))
      .catch((e) => setError(e.message))
      .finally(() => setReady(true));
  }, []);
  async function run(fn) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      if (e.status === 401) {
        setUser(null);
        go("login");
      }
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function send(payload) {
    const result = await api("send", payload);
    setChallenge({ ...result, payload });
  }
  function submit(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    if (data.phone) data.phone = nationalNumber(data.phone);
    if (data.name) data.name = data.name.trim();
    run(async () => {
      if (challenge) {
        home(await api("verify", { code: data.code, id: challenge.id }));
        setNotice(
          {
            link: "Mobile number linked.",
            alternate: "Alternate contact verified.",
            sim: "SIM replacement identity verified. No SIM was changed.",
          }[mode] || "",
        );
        return;
      }
      if (mode === "account") {
        home(await api("profile", data));
        setNotice("Profile saved.");
        return;
      }
      await send({ action: mode, ...data });
    });
  }
  const problem = error && (
    <div className="form-error" id="form-error" role="alert">
      <CircleAlert size={17} />
      {error}
    </div>
  );
  const helpButton = (
    <button className="help" onClick={() => setHelp(true)}>
      <CircleHelp size={17} />
      <span>Need help?</span>
    </button>
  );

  if (!ready)
    return (
      <div className="loading">
        <Logo />
      </div>
    );
  return (
    <>
      {help && <Help close={() => setHelp(false)} />}
      {user ? (
        <div className="workspace">
          <header>
            <Logo />
            {helpButton}
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api("logout");
                  setUser(null);
                  go("login");
                })
              }
            >
              <LogOut size={17} />
              Sign out
            </button>
          </header>
          <article className="enter">
            <div className="identity">
              <span>{user.name[0].toUpperCase()}</span>
              <div>
                <h1>{user.name}</h1>
                <p>
                  {user.role} · {format(user.phone)}
                </p>
              </div>
            </div>
            {notice && (
              <div role="status">
                <Check size={18} />
                {notice}
              </div>
            )}
            {mode === "account" ? (
              <div className="panels">
                <form
                  onSubmit={submit}
                  onInput={() => {
                    setError("");
                    setNotice("");
                  }}
                >
                  <h2>
                    <UserRound />
                    My profile
                  </h2>
                  <Profile user={user} />
                  {problem}
                  <Submit busy={busy}>Save changes</Submit>
                </form>
                {user.role === "Customer" ? (
                  <section>
                    <h2>
                      <Smartphone />
                      Connections
                    </h2>
                    {user.lines.map((n) => (
                      <div className="row" key={n}>
                        {format(n)}
                        <small>{n === user.phone ? "Primary" : "Linked"}</small>
                      </div>
                    ))}
                    <button onClick={() => go("link")}>
                      <Plus size={16} />
                      Link a number
                    </button>
                    <hr />
                    <h2>
                      <ShieldCheck />
                      Alternate contact
                    </h2>
                    {user.alternate ? (
                      <div className="row">
                        {format(user.alternate)}
                        <small>Verified</small>
                      </div>
                    ) : (
                      <>
                        <p>
                          Add a separate number for SIM replacement
                          verification.
                        </p>
                        <button onClick={() => go("alternate")}>
                          Verify alternate contact <ChevronRight size={16} />
                        </button>
                      </>
                    )}
                    {user.alternate && (
                      <button onClick={() => go("sim")}>
                        <CardSim size={17} />
                        Verify SIM replacement
                      </button>
                    )}
                  </section>
                ) : (
                  <section>
                    <h2>
                      <LockKeyhole />
                      Staff access
                    </h2>
                    <p>
                      Your assigned role is {user.role}. Customer connections
                      and SIM verification are restricted to customer accounts.
                    </p>
                    <button
                      onClick={() =>
                        run(async () => {
                          const info = await api(
                            "staff/" + user.role.replace(" ", "-"),
                          );
                          setNotice(
                            info.role +
                              " access verified for " +
                              info.name +
                              ".",
                          );
                        })
                      }
                    >
                      Check role access <ChevronRight size={16} />
                    </button>
                  </section>
                )}
              </div>
            ) : (
              authForm()
            )}
          </article>
        </div>
      ) : (
        <div className="shell" data-stage={challenge ? "otp" : mode}>
          <Hero />
          <main>
            <div className="top">
              <Logo />
              {helpButton}
            </div>
            {authForm()}
            <footer>
              <ShieldCheck size={16} />
              Secure OTP verification
            </footer>
          </main>
        </div>
      )}
    </>
  );
  function authForm() {
    const stage = challenge ? "otp" : mode;
    return (
      <form
        className="auth"
        onSubmit={submit}
        onInput={() => setError("")}
        aria-busy={busy}
      >
        {user && !challenge && (
          <button
            type="button"
            className="back"
            disabled={busy}
            onClick={() => go("account")}
          >
            <ArrowLeft size={17} />
            Back to account
          </button>
        )}
        {!user && <AccountArt key={stage} mode={stage} />}
        {challenge ? (
          <Challenge
            key={challenge.id}
            challenge={challenge}
            busy={busy}
            error={error}
            clearError={() => setError("")}
            edit={() => go(mode, challenge.payload)}
            problem={problem}
            resend={() => run(() => send(challenge.payload))}
          />
        ) : (
          <>
            <div className="intro enter" key={stage}>
              <h1>{actions[mode][0]}</h1>
              <p>{actions[mode][1]}</p>
            </div>
            {!user && (
              <div
                className="mode-switch"
                role="group"
                aria-label="Account access"
              >
                <button
                  type="button"
                  aria-pressed={mode === "login"}
                  disabled={busy}
                  onClick={() => go("login")}
                >
                  <LogIn size={17} />
                  Sign in
                </button>
                <button
                  type="button"
                  aria-pressed={mode === "register"}
                  disabled={busy}
                  onClick={() => go("register")}
                >
                  <UserRoundPlus size={17} />
                  Create account
                </button>
              </div>
            )}
            <div className="fields">
              {mode === "register" && (
                <div className="enter">
                  <Profile user={draft} />
                </div>
              )}
              {mode === "sim" ? (
                <>
                  <label>
                    Number to replace
                    <select
                      name="phone"
                      value={line}
                      onChange={(e) => setLine(e.target.value)}
                    >
                      {user.lines.map((n) => (
                        <option key={n} value={n}>
                          {format(n)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>Send a new code to {format(user.alternate)}.</p>
                </>
              ) : (
                <Phone
                  number={draft?.phone}
                  label={
                    mode === "alternate" ? "Alternate mobile number" : undefined
                  }
                />
              )}
            </div>
            {problem}
            <Submit busy={busy}>Send OTP</Submit>
          </>
        )}
      </form>
    );
  }
}
createRoot(document.getElementById("root")).render(<App />);

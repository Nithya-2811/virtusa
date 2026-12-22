import React, { useRef, useState, useEffect } from "react";
import {
  Check,
  CircleAlert,
  Mail,
  UserRound,
  RotateCw,
  Timer,
  LoaderCircle,
  ArrowRight,
  PencilLine,
  MessageSquareText,
} from "lucide-react";

export function Submit({ busy, children, disabled = false }) {
  return (
    <button
      type="submit"
      className="primary"
      disabled={busy || disabled}
      aria-busy={busy}
    >
      {busy ? (
        <>
          <LoaderCircle size={20} className="spinner" />
          Please wait…
        </>
      ) : (
        <>
          {children}
          <ArrowRight size={19} />
        </>
      )}
    </button>
  );
}

function CountryCode() {
  return (
    <span className="prefix" aria-hidden="true">
      <svg width="23" height="16" viewBox="0 0 24 16">
        <path fill="#ff9239" d="M0 0H24V5.33H0Z" />
        <path fill="#129047" d="M0 10.67H24V16H0Z" />
        <circle cx="12" cy="8" r="2.1" fill="none" stroke="#204e99" />
      </svg>
      +91
    </span>
  );
}

// Keep a local display separator, but submit only the national number.
export function nationalNumber(value) {
  const digits = value.replace(/\D/g, "");
  if (/^\s*\+91/.test(value) || /^91\d{10}$/.test(digits))
    return digits.slice(2);
  return digits.replace(/^0(?=\d{10}$)/, "");
}
const displayPhone = (number) => number.replace(/^(\d{5})(?=\d)/, "$1 ");

function formatPhone(input, inputType) {
  const raw = input.value;
  let pos = input.selectionStart;
  const digits = nationalNumber(raw);
  const after = raw.slice(pos).replace(/\D/g, "").length;
  // A backspace on the separator also deletes the digit immediately before it.
  const backspace =
    inputType === "deleteContentBackward" &&
    pos === 5 &&
    raw.length > 5 &&
    !raw.includes(" ");
  const normalized = backspace ? digits.slice(0, 4) + digits.slice(5) : digits;
  input.value = displayPhone(normalized);
  const cursor = normalized.length - after;
  pos = Math.max(0, cursor + (cursor > 5 ? 1 : 0));
  input.setSelectionRange(pos, pos);
}

function Field({ label, leading, initial = "", message, ...attrs }) {
  const [showError, setShowError] = useState(false);
  const [valid, setValid] = useState(false);
  const { name, required } = attrs;
  return (
    <div className="field">
      <label htmlFor={name}>
        {label}
        {!required && <span>Optional</span>}
      </label>
      <div className={"control" + (showError ? " invalid" : "")}>
        {leading}
        <input
          {...attrs}
          id={name}
          defaultValue={initial}
          aria-invalid={showError}
          aria-describedby={showError ? name + "-error" : undefined}
          onInput={(e) => {
            const el = e.currentTarget;
            if (name === "phone") formatPhone(el, e.nativeEvent.inputType);
            setValid(el.value !== "" && el.validity.valid);
            if (el.validity.valid) setShowError(false);
          }}
          onBlur={(e) =>
            setShowError(!!e.target.value && !e.target.validity.valid)
          }
          onInvalid={(e) => {
            e.preventDefault();
            setShowError(true);
            if (e.target === e.target.form.querySelector("input:invalid"))
              e.target.focus();
          }}
        />
        {valid && !showError && (
          <span className="check">
            <Check size={13} strokeWidth={3} />
          </span>
        )}
      </div>
      {showError && (
        <div className="field-error" id={name + "-error"} role="alert">
          <CircleAlert size={15} />
          {message}
        </div>
      )}
    </div>
  );
}

export function Phone({ label = "Mobile number", number = "" }) {
  return (
    <Field
      name="phone"
      type="tel"
      required
      label={label}
      leading={<CountryCode />}
      inputMode="numeric"
      autoComplete="tel-national"
      initial={displayPhone(number)}
      placeholder="Enter 10-digit number"
      pattern="[6-9][0-9]{4} ?[0-9]{5}"
      message="Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9."
    />
  );
}
export function Profile({ user }) {
  return (
    <>
      <Field
        name="name"
        label="Full name"
        leading={<UserRound size={19} />}
        autoComplete="name"
        required
        maxLength={80}
        pattern=".*\S.*\S.*"
        placeholder="Enter your full name"
        initial={user?.name}
        message="Enter at least two characters for your name."
      />
      <Field
        name="email"
        type="email"
        label="Email address"
        leading={<Mail size={19} />}
        autoComplete="email"
        maxLength={254}
        pattern=".+@.+\..+"
        placeholder="you@example.com"
        initial={user?.email}
        message="Enter a valid email address or leave this field blank."
      />
    </>
  );
}

const slots = [0, 1, 2, 3, 4, 5];
function CodeInput({ error, onEdit, disabled, code }) {
  const ref = useRef(null);
  const [selection, setSelection] = useState([0, 0]);
  const [start, end] = selection;
  useEffect(() => {
    if (error && !disabled) {
      ref.current.focus();
      ref.current.select();
    }
  }, [error, disabled]);
  function update(value) {
    setSelection([value.length, value.length]);
    onEdit(value);
  }
  return (
    <div className={"code-row" + (error ? " invalid" : "")}>
      <input
        ref={ref}
        autoFocus
        name="code"
        aria-label="Six-digit OTP"
        required
        autoComplete="one-time-code"
        inputMode="numeric"
        pattern="[0-9]{6}"
        value={code}
        disabled={disabled}
        aria-invalid={!!error}
        aria-describedby={error ? "form-error" : undefined}
        onSelect={(e) =>
          setSelection([e.target.selectionStart, e.target.selectionEnd])
        }
        onChange={(e) => update(e.target.value.replace(/\D/g, "").slice(0, 6))}
        onPaste={(e) => {
          const digits = e.clipboardData.getData("text").replace(/\D/g, "");
          if (digits.length === 6) {
            e.preventDefault();
            update(digits);
            requestAnimationFrame(() => ref.current?.setSelectionRange(6, 6));
          }
        }}
        onClick={(e) => {
          const el = e.currentTarget;
          const bounds = el.getBoundingClientRect();
          const pos = Math.max(
            0,
            Math.min(
              code.length,
              Math.floor(((e.clientX - bounds.left) / bounds.width) * 6),
            ),
          );
          el.setSelectionRange(pos, pos + 1);
        }}
      />
      <div className="slots" aria-hidden="true">
        {slots.map((i) => (
          <span
            className={[
              code[i] ? "filled" : "",
              (start === end ? i === Math.min(start, 5) : i >= start && i < end)
                ? "current"
                : "",
            ].join(" ")}
            key={i}
          >
            {code[i] ? <b key={code[i]}>{code[i]}</b> : null}
          </span>
        ))}
      </div>
    </div>
  );
}

export function Challenge({
  challenge,
  edit,
  resend,
  error,
  busy,
  clearError,
  problem,
}) {
  const [code, setCode] = useState("");
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((challenge.expires - now) / 1000));
  const wait = Math.max(0, left - 270);
  const sim = challenge.payload.action === "sim";
  return (
    <>
      <h1>Enter your OTP</h1>
      <p className="destination">
        We sent a 6-digit code to {sim ? "your alternate number " : ""}
        <span>
          <strong>+91 •••••• {challenge.last}</strong>{" "}
          <button type="button" disabled={busy} onClick={edit}>
            <PencilLine size={14} />
            {sim ? "Back" : "Edit number"}
          </button>
        </span>
      </p>
      <CodeInput
        code={code}
        disabled={busy || !left}
        error={error}
        onEdit={(value) => {
          setCode(value);
          clearError();
        }}
      />
      {problem}
      <div className="timers">
        <span role="timer">
          <Timer size={16} />
          {left
            ? "Expires in " +
              Math.floor(left / 60) +
              ":" +
              String(left % 60).padStart(2, "0")
            : "Code expired"}
        </span>
        <button type="button" disabled={busy || wait > 0} onClick={resend}>
          <RotateCw size={15} />
          {wait ? "Resend in " + wait + "s" : "Resend code"}
        </button>
      </div>
      <Submit busy={busy} disabled={!left || code.length !== 6}>
        Verify OTP
      </Submit>
      <small className="sms-note">
        <MessageSquareText size={15} />
        Demo OTPs appear in <code>backend/sms.log</code>
      </small>
    </>
  );
}

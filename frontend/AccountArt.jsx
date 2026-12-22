import React from "react";

// Small illustrations for the three stages of account access.
export default function AccountArt({ mode }) {
  return (
    <svg
      className="account-art"
      aria-hidden="true"
      viewBox="0 0 100 88"
      fill="none"
    >
      <defs>
        <linearGradient id="cobalt" x1="0" y1="0" x2=".8" y2="1">
          <stop stopColor="#71bdff" />
          <stop offset=".52" stopColor="#2777ff" />
          <stop offset="1" stopColor="#1048df" />
        </linearGradient>
        <linearGradient id="ice" x1=".2" y1="0" x2=".85" y2="1">
          <stop stopColor="#ffffff" />
          <stop offset="1" stopColor="#b4dcff" />
        </linearGradient>
      </defs>
      <g className="art-float">
        {mode === "otp" ? (
          <g transform="rotate(-8 48 48)">
            <path
              d="M10 35 38 10Q44 5 51 10L80 35V68Q80 75 73 75H17Q10 75 10 68Z"
              fill="#144bce"
            />
            <rect
              x="18"
              y="17"
              width="54"
              height="49"
              rx="6"
              fill="url(#ice)"
            />
            {[33, 45, 57].map((x) => (
              <circle key={x} cx={x} cy="34" r="3.1" fill="#1d62eb" />
            ))}
            <path
              d="M10 35 45 57 80 35V67Q80 74 73 74H17Q10 74 10 67Z"
              fill="url(#cobalt)"
            />
            <path
              d="M11 71 40 50Q45 47 50 50L79 71Q77 75 73 75H17Q13 75 11 71Z"
              fill="url(#cobalt)"
              stroke="#76adff"
              strokeWidth=".8"
            />
          </g>
        ) : mode === "register" ? (
          <g transform="rotate(-9 47 45)">
            <rect x="6" y="19" width="76" height="54" rx="11" fill="#1648c4" />
            <rect
              x="6"
              y="16"
              width="76"
              height="54"
              rx="11"
              fill="url(#cobalt)"
              stroke="#7db8ff"
            />
            <circle cx="26" cy="36" r="7" fill="url(#ice)" />
            <path d="M15 55a11 10 0 0 1 22 0Q26 59 15 55Z" fill="url(#ice)" />
            <path
              d="M47 33H69M47 43H61"
              stroke="white"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <circle
              cx="72"
              cy="62"
              r="15"
              fill="url(#ice)"
              stroke="white"
              strokeWidth="2"
            />
            <path
              d="M72 56V68M66 62H78"
              stroke="#1c65f7"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
          </g>
        ) : (
          <g transform="rotate(-12 40 45)">
            <path
              id="sim-shape"
              d="M10 23Q10 13 20 13H48L64 29V66Q64 76 54 76H20Q10 76 10 66Z"
              fill="#1343bd"
              transform="translate(0 3)"
            />
            <path
              d="M10 23Q10 13 20 13H48L64 29V66Q64 76 54 76H20Q10 76 10 66Z"
              fill="url(#cobalt)"
              stroke="#92cdff"
              strokeWidth="1.3"
            />
            <path d="M48 13V23Q48 29 54 29H64Z" fill="#b8dfff" />
            <rect
              x="20"
              y="36"
              width="34"
              height="28"
              rx="6"
              fill="url(#ice)"
              stroke="white"
            />
            <path
              d="M33 36V43H41V36M33 43V56H41V43M33 56V64M41 56V64M20 46H33M20 54H33M41 46H54M41 54H54"
              stroke="#3575e4"
              strokeWidth="1.7"
            />
            <g strokeLinecap="round" strokeWidth="4.3" className="signal-lines">
              <path d="M70 25q6 2 7 9" stroke="#2167ff" />
              <path d="M72 15q14 4 15 19" stroke="#4a99ff" />
              <path d="M74 5q22 5 23 27" stroke="#98ceff" />
            </g>
          </g>
        )}
      </g>
    </svg>
  );
}

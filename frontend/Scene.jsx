import React from "react";
export function Logo() {
  return (
    <div className="logo">
      <svg
        width="39"
        height="36"
        viewBox="0 0 39 36"
        fill="none"
        stroke="currentColor"
        strokeWidth="6.6"
        strokeLinecap="round"
      >
        <path d="m4 11 10 19L27 5M26 27l9-17" />
      </svg>
      Veya
    </div>
  );
}
// Combine each slope and its many pines into one silhouette. A fixed seed
// keeps the forest still when the sign-in form changes.
function Forest({ heights, fill, size, seed }) {
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  const points = [];
  const step = 700 / (heights.length - 1);
  for (let x = 0; x < 700;) {
    const i = Math.floor(x / step);
    const y =
      heights[i] +
      (heights[i + 1] - heights[i]) * (x / step - i) +
      2 * Math.sin(x / 14) +
      Math.sin(x / 5);
    const h = size * (0.15 + 0.9 * random() ** 2);
    const w = h * (0.09 + random() * 0.08);
    const add = (dx, dy) =>
      points.push((x + w * dx).toFixed(1) + "," + (y - h * dy).toFixed(1));
    add(-1, 0);
    if (h > 11) {
      add(-0.42, 0.25);
      add(-0.8, 0.21);
      add(-0.27, 0.52);
      add(-0.57, 0.47);
      add(-0.22, 0.72);
    }
    add(0, 1);
    if (h > 11) {
      add(0.45, 0.55);
      add(0.27, 0.6);
      add(0.67, 0.32);
      add(0.39, 0.36);
      add(0.88, 0.11);
      add(0.61, 0.14);
    }
    add(1, 0);
    x += w * 1.2 + random() * 2;
  }
  return (
    <polygon
      fill={fill}
      points={
        "-2,950 " + points.join(" ") + " 704," + heights.at(-1) + " 704,950"
      }
    />
  );
}

function Tower() {
  return (
    <g transform="translate(468 266)">
      <g style={{ transform: "scaleY(var(--ratio))" }}>
        {[0, 1, 2].map((i) => (
          <circle
            key={i}
            className="wave"
            r="112"
            style={{ animationDelay: -i * 1.6 + "s" }}
            stroke="white"
            strokeWidth="2"
            fill="none"
          />
        ))}
        <circle r="18" fill="url(#beacon)" />
      </g>
      <g stroke="#0b305e" strokeLinejoin="round" fill="none">
        <path
          strokeWidth="3"
          d="M0 0V69 M-31 298L-5 52H5L31 298 M-18 72H18 M-24 130H24 M-21 158H21"
        />
        {Array.from({ length: 8 }, (_, i) => {
          const w = 5 + i * 3.25;
          const y = 52 + i * 31;
          return (
            <path
              key={i}
              strokeWidth="1.8"
              d={`M${-w} ${y}h${2 * w}l${-2 * w - 3.25} 31h${2 * w + 6.5}L${-w} ${y}`}
            />
          );
        })}
        <path stroke="#ffd5bd" strokeWidth="1.2" d="M-33 298L-7 52" />
        <path
          strokeWidth="1.5"
          d="M-18 72V61H18V72M-24 130V118H24V130M-4 132V298M1 132V298"
        />
        {[-1, 1].map((k) => (
          <g key={k} transform={`scale(${k} 1)`}>
            <path
              strokeWidth="2.5"
              d="M0 36H16M0 52H16M0 94H22M0 111H22M19 152V165"
            />
            <path strokeWidth="8" d="M16 22V61M22 85V119" />
            <path stroke="#295186" strokeWidth="2" d="M14 23V60M20 86V118" />
          </g>
        ))}
        <circle cx="-23" cy="153" r="11" strokeWidth="3" fill="#2c547d" />
        <circle cx="21" cy="153" r="8" strokeWidth="3" fill="#2c547d" />
        <path d="M-33 155a10 10 0 0 1 10-12" stroke="#ffcc99" />
      </g>
      <circle r="6" fill="#fff" opacity=".4" />
      <circle r="3.7" fill="#fff" />
    </g>
  );
}
export default React.memo(function Scene() {
  const scene = React.useRef(null);
  React.useLayoutEffect(() => {
    const observer = new ResizeObserver(
      ([
        {
          contentRect: { width, height },
        },
      ]) => {
        if (width && height)
          scene.current.style.setProperty(
            "--ratio",
            String((width * 940) / (height * 700)),
          );
      },
    );
    observer.observe(scene.current);
    return () => observer.disconnect();
  }, []);
  return (
    <svg
      ref={scene}
      className="scene"
      viewBox="0 0 700 940"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#123eb9" />
          <stop offset=".17" stopColor="#2773e5" />
          <stop offset=".32" stopColor="#77b6fc" />
          <stop offset=".405" stopColor="#c2d4f9" />
          <stop offset=".49" stopColor="#ffd4b5" />
          <stop offset=".57" stopColor="#ffab82" />
        </linearGradient>
        <radialGradient id="sunlight">
          <stop stopColor="#fffbd1" />
          <stop offset=".32" stopColor="#ffe8ad" stopOpacity=".86" />
          <stop offset=".65" stopColor="#ffc896" stopOpacity=".38" />
          <stop offset="1" stopColor="#ffbea8" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="beacon">
          <stop stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="far" x2="0" y2="1">
          <stop stopColor="#7d94d4" />
          <stop offset=".51" stopColor="#beaed0" />
          <stop offset="1" stopColor="#ffd7b0" />
        </linearGradient>
        <linearGradient id="haze" x2="0" y2="1">
          <stop stopColor="#4266b4" />
          <stop offset="1" stopColor="#90b4e1" />
        </linearGradient>
        <linearGradient id="shade" x2="0" y2="1">
          <stop stopColor="#071d45" stopOpacity="0" />
          <stop offset=".8" stopColor="#031735" stopOpacity=".96" />
        </linearGradient>
        <linearGradient id="clouds" x2="0" y2="1">
          <stop stopColor="#ffffff" stopOpacity=".75" />
          <stop offset="1" stopColor="#ffebeb" stopOpacity=".22" />
        </linearGradient>
        <filter id="grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".72"
            numOctaves="2"
            stitchTiles="stitch"
          />
        </filter>
      </defs>
      <path fill="url(#sky)" d="M0 0H700V940H0Z" />
      <ellipse cx="192" cy="471" rx="364" ry="174" fill="url(#sunlight)" />
      <g className="clouds" fill="url(#clouds)">
        <path d="M-49 292q35-4 54-29 11 5 22 1 17-1 29 9 19 1 30 10 18-3 32 4 28-1 55 4l-72 4-51-1-13 4h-86Z" />
        <path
          d="M520 201q11-6 28-5 9-7 21-7 15-15 34-12 16-14 32-9 4-7 17-10 16-24 44-23 32-1 51-19v83l-75 5-101-4Z"
          opacity=".6"
        />
        <path d="M-54 374Q30 353 112 362L214 371Q60 377-54 374 M274 394l91-7 46 1-27 3 37 2-56 3Z" />
        <path d="M509 345q15-5 47-5l22-4 9 2q27-12 56-10 23-1 40-10l61-12v34l-59 2-85-1-19 4Z" />
        <path d="M585 359l131-6-18 6-52 3Z M113 307l74 1-23 3Z M251 404l-79-2 14 3Z" />
      </g>
      <circle
        cx="194"
        cy="456"
        r="56"
        style={{
          transformOrigin: "194px 456px",
          transform: "scaleY(var(--ratio))",
        }}
        fill="#fffde0"
      />
      <g className="birds" fill="#123a80">
        {[
          [200, 280, -17, 1],
          [238, 301, -6, 0.78],
          [251, 261, -6, 0.55],
          [167, 312, 7, 0.65],
          [282, 286, 6, 0.46],
        ].map(([x, y, angle, s], i) => (
          <path
            key={i}
            transform={`translate(${x} ${y}) rotate(${angle}) scale(${s})`}
            d="M-14-5Q-6-7 0-1Q5-7 14-6Q4-4 0 3Q-5-4-14-5"
          />
        ))}
      </g>
      <path
        fill="url(#far)"
        d="M0 393 26 409 38 408 76 441 89 438 103 450 110 449 147 476 162 481 199 498 229 474 247 469 279 450 294 432 306 437 327 426 339 415 350 418 362 404 385 435 403 440 420 457 446 465 486 427 493 430 530 398 545 402 560 390 575 391 602 372 614 378 634 360 658 382 666 380 700 416V608H0Z"
      />
      <path
        fill="#ffe0c8"
        opacity=".68"
        d="M229 474 247 469 279 450 294 432 286 451 276 454 271 462 269 458Z M306 437 327 426 339 415 350 418 362 404 356 431 350 424 327 449 332 431Z M486 427 530 398 545 402 513 408 510 417 503 417Z M545 402 560 390 575 391 602 372 594 385 580 391 568 403 566 396Z M614 378 634 360 641 376 632 369 627 385 621 380 599 398Z"
      />
      <path
        fill="url(#haze)"
        d="M0 408 19 429 56 443 69 457 98 464 121 478 144 485 171 506 214 517 227 513 254 519 289 511 317 493 328 482 345 490 375 475 404 453 416 452 438 440 451 455 468 447 477 453 515 443 565 412 579 416 604 399 611 400 631 385 661 401 676 399 700 383V630H0Z"
      />
      <path
        fill="#a6a3d3"
        opacity=".52"
        d="M328 482l17 8-23 9-43 26-41 4 51-18 28-18Z M375 475 404 453 416 452 438 440 411 469 393 471 375 487 343 498Z M515 443l50-31-30 37-28 8-38 20Z"
      />
      <Forest
        heights={[439, 472, 487, 518, 545, 561, 537, 518, 477, 471, 432]}
        fill="#476fb4"
        size={6}
        seed={27}
      />
      <Forest
        heights={[502, 510, 547, 564, 592, 583, 540, 507, 511, 489, 462]}
        fill="#2b5898"
        size={13}
        seed={38}
      />
      <Forest
        heights={[477, 505, 557, 573, 607, 629, 629, 649, 679]}
        fill="#19437d"
        size={25}
        seed={44}
      />
      <Tower />
      <Forest
        heights={[
          696, 674, 652, 628, 619, 598, 590, 576, 568, 575, 563, 546, 520,
        ]}
        fill="#102f62"
        size={25}
        seed={29}
      />
      <Forest
        heights={[550, 593, 619, 653, 660, 681, 707, 750, 768]}
        fill="#0b2853"
        size={45}
        seed={13}
      />
      <Forest
        heights={[627, 687, 719, 717, 705, 663, 646, 636, 605]}
        fill="#07214a"
        size={86}
        seed={17}
      />
      <path fill="url(#shade)" d="M0 611H700V940H0Z" />
      <rect
        width="700"
        height="940"
        filter="url(#grain)"
        opacity=".11"
        style={{ mixBlendMode: "overlay" }}
      />
    </svg>
  );
});

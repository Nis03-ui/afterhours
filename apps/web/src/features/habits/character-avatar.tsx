import type { CharacterCondition } from "./types";
import type { CharacterTheme } from "./character-theme";

export function CharacterAvatar({
  theme,
  condition,
  size = "large",
}: {
  theme: CharacterTheme;
  condition: CharacterCondition;
  size?: "large" | "small";
}) {
  const isSmall = size === "small";
  const faceTone =
    condition === "PEAK" || condition === "READY"
      ? "#D5C7B4"
      : "#B9AA9A";

  return (
    <div
      className={`relative isolate flex shrink-0 items-center justify-center ${
        isSmall ? "size-24" : "size-48 sm:size-60"
      }`}
      role="img"
      aria-label={`Original illustrated striker avatar for ${theme.label}`}
    >
      <div
        className="character-aura absolute inset-0 rounded-full"
        style={{
          background: `radial-gradient(circle, ${theme.aura}${Math.round(
            theme.auraOpacity * 255,
          )
            .toString(16)
            .padStart(2, "0")} 0%, transparent 70%)`,
        }}
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 240 240"
        className={`relative z-10 h-full w-full drop-shadow-[0_12px_30px_rgba(0,0,0,0.42)] ${
          isSmall ? "" : "character-avatar"
        }`}
        style={{ color: theme.accent }}
      >
        <defs>
          <linearGradient id={`jacket-${theme.archetype}`} x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="var(--character-accent)" />
            <stop offset="1" stopColor="#18283E" />
          </linearGradient>
          <linearGradient id={`face-${theme.archetype}`} x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#E2D4C1" />
            <stop offset="1" stopColor={faceTone} />
          </linearGradient>
          <radialGradient id={`aura-${theme.archetype}`}>
            <stop offset="0" stopColor="var(--character-violet)" stopOpacity=".4" />
            <stop offset="1" stopColor="var(--character-aura)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="120" cy="120" r="106" fill={`url(#aura-${theme.archetype})`} />
        <path
          d="M37 213c7-37 32-59 63-65l20 13 20-13c33 6 56 28 63 65v13H37z"
          fill={`url(#jacket-${theme.archetype})`}
        />
        <path
          d="m99 146 21 18 21-18 12 7-14 29h-38l-14-29z"
          fill="#101A29"
        />
        <path d="M104 127h32v29c-8 9-24 9-32 0z" fill="#C5B6A4" />
        <path
          d="M79 77c0-25 16-43 41-43s41 18 41 43v30c0 27-17 48-41 48s-41-21-41-48z"
          fill={`url(#face-${theme.archetype})`}
        />
        <path
          d="M75 91c-5-41 13-65 47-65 31 0 50 21 45 63-8-4-15-12-20-23-15 12-38 17-70 15z"
          fill="#111722"
        />
        <path
          d="M82 78c12-2 23-5 33-10-6 10-17 17-33 20zm43-12c12-1 22-4 31-9-4 10-14 17-27 20z"
          fill="#202C3D"
        />
        <path
          d="M90 100c7-5 15-6 22-2"
          fill="none"
          stroke="#272A31"
          strokeLinecap="round"
          strokeWidth="4"
        />
        <path
          d="M129 98c7-4 15-3 21 2"
          fill="none"
          stroke="#272A31"
          strokeLinecap="round"
          strokeWidth="4"
        />
        <path
          d={condition === "RECOVERING" ? "m94 109 12 1" : "m94 109 12 2"}
          fill="none"
          stroke="#182233"
          strokeLinecap="round"
          strokeWidth="4"
        />
        <path
          d={condition === "RECOVERING" ? "m132 110 12-1" : "m132 111 12-2"}
          fill="none"
          stroke="#182233"
          strokeLinecap="round"
          strokeWidth="4"
        />
        <path
          d="m120 108-3 17 7 1"
          fill="none"
          stroke="#9E8878"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
        <path
          d={condition === "PEAK" ? "M111 137c6 4 12 4 18 0" : "M112 137h16"}
          fill="none"
          stroke="#735F57"
          strokeLinecap="round"
          strokeWidth="2"
        />
        <path
          d="M77 179c13 10 28 15 43 15s30-5 43-15"
          fill="none"
          stroke="var(--character-accent-strong)"
          strokeOpacity=".5"
          strokeWidth="2"
        />
        <path
          d="m53 206 20-38m114 38-20-38"
          fill="none"
          stroke="var(--character-accent-strong)"
          strokeOpacity=".52"
          strokeWidth="2"
        />
        <path
          d="M117 197h6"
          stroke="var(--character-accent-strong)"
          strokeLinecap="round"
          strokeWidth="3"
        />
      </svg>
      {!isSmall && (
        <span className="absolute bottom-1 z-20 rounded-full border border-white/10 bg-[#0A111C]/90 px-3 py-1 font-mono text-[9px] tracking-[0.18em] text-white/55">
          STRIKER · 09
        </span>
      )}
    </div>
  );
}

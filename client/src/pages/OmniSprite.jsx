import { useId } from "react";
import "./OmniSprite.css";

// The Omni AI character. "subtle" (logo, chat avatars) barely moves;
// "lively" (corner button, thinking) bobs and spins.
export default function OmniSprite({ size = 64, motion = "subtle", className = "" }) {
  const gradientId = useId();

  return (
    <svg
      className={`omni-sprite omni-sprite--${motion} ${className}`}
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8f86ec" />
          <stop offset="0.6" stopColor="#7267d9" />
          <stop offset="1" stopColor="#4b91b3" />
        </linearGradient>
      </defs>

      <ellipse className="omni-sprite-shadow" cx="32" cy="61" rx="13" ry="2.5" />

      <g className="omni-sprite-body">
        <line x1="32" y1="17" x2="32" y2="10" stroke="#7267d9" strokeWidth="2.5" strokeLinecap="round" />
        <path
          className="omni-sprite-star"
          d="M32 1.5l1.9 3.8 3.8 1.9-3.8 1.9L32 12.9l-1.9-3.8-3.8-1.9 3.8-1.9z"
        />
        <rect x="10" y="16" width="44" height="38" rx="18" fill={`url(#${gradientId})`} />
        <rect x="16" y="24" width="32" height="20" rx="10" fill="#1d1b2e" opacity="0.88" />
        <g className="omni-sprite-eyes">
          <ellipse cx="26" cy="32.5" rx="3" ry="3.8" />
          <ellipse cx="38" cy="32.5" rx="3" ry="3.8" />
        </g>
        <path d="M28.5 38.5q3.5 2.6 7 0" fill="none" stroke="#a5f3fc" strokeWidth="2" strokeLinecap="round" />
        <circle cx="13" cy="37" r="2" fill="#f9a8d4" opacity="0.7" />
        <circle cx="51" cy="37" r="2" fill="#f9a8d4" opacity="0.7" />
      </g>
    </svg>
  );
}

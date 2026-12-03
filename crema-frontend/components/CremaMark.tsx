/** Crema's mark: an espresso cup seen from above, its crema with a "C" swirl (the same drawing as app/icon.svg) */
export default function CremaMark({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="crema-mark-crema" cx="42%" cy="38%" r="70%">
          <stop offset="0" stopColor="#F6E7CF" />
          <stop offset="0.65" stopColor="#E2C39A" />
          <stop offset="1" stopColor="#C99B68" />
        </radialGradient>
        <linearGradient id="crema-mark-tile" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2A211C" />
          <stop offset="1" stopColor="#151110" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="url(#crema-mark-tile)" />
      <rect x="0.75" y="0.75" width="62.5" height="62.5" rx="14.25" fill="none" stroke="#FFFFFF" strokeOpacity="0.14" strokeWidth="1.5" />
      <circle cx="32" cy="32" r="23" fill="#0E0B0A" opacity="0.55" />
      <circle cx="32" cy="32" r="21" fill="url(#crema-mark-crema)" />
      <path d="M41.4 23.4 A12.2 12.2 0 1 0 41.4 40.6" fill="none" stroke="#6B3F22" strokeWidth="5.6" strokeLinecap="round" />
      <circle cx="41.8" cy="32" r="2.6" fill="#6B3F22" />
    </svg>
  );
}

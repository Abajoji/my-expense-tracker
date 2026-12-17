/** Original "reactor ring" mark used in the header. */
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden className="shrink-0 text-accent">
      <circle cx="20" cy="20" r="18" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.5" />
      <g className="hud-ring">
        <path d="M20 2 a18 18 0 0 1 15.6 9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M20 38 a18 18 0 0 1 -15.6 -9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      </g>
      <circle cx="20" cy="20" r="11" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.2" />
      <rect x="14" y="21" width="3" height="5" rx="1" fill="currentColor" />
      <rect x="18.5" y="17" width="3" height="9" rx="1" fill="currentColor" />
      <rect x="23" y="13.5" width="3" height="12.5" rx="1" fill="currentColor" />
    </svg>
  );
}

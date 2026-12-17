/** Large animated HUD reactor for the landing and sign-in screens (original artwork, pure SVG + CSS). */
export function Reactor({ className = "" }: { className?: string }) {
  const ticks = Array.from({ length: 60 }, (_, i) => i);
  return (
    <svg viewBox="0 0 400 400" aria-hidden className={`text-accent ${className}`}>
      <defs>
        <radialGradient id="rc-core" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.9" />
          <stop offset="45%" stopColor="currentColor" stopOpacity="0.25" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="rc-sweep" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.35" />
        </linearGradient>
      </defs>
      <circle cx="200" cy="200" r="190" fill="none" stroke="currentColor" strokeOpacity="0.12" />
      <g className="hud-sweep">
        <path d="M200 200 L390 200 A190 190 0 0 0 334 66 Z" fill="url(#rc-sweep)" />
      </g>
      <g className="hud-r1">
        {ticks.map((i) => (
          <line key={i} x1="200" y1="18" x2="200" y2={i % 5 === 0 ? 34 : 26} stroke="currentColor" strokeOpacity={i % 5 === 0 ? 0.8 : 0.35} strokeWidth="1.5" transform={`rotate(${i * 6} 200 200)`} />
        ))}
      </g>
      <g className="hud-r2">
        <circle cx="200" cy="200" r="150" fill="none" stroke="currentColor" strokeOpacity="0.55" strokeWidth="2" strokeDasharray="60 22 8 22" />
      </g>
      <g className="hud-r3">
        <circle cx="200" cy="200" r="118" fill="none" stroke="currentColor" strokeOpacity="0.9" strokeWidth="3" strokeDasharray="120 250" strokeLinecap="round" />
        <circle cx="200" cy="200" r="118" fill="none" stroke="currentColor" strokeOpacity="0.4" strokeWidth="3" strokeDasharray="30 340" strokeDashoffset="-190" strokeLinecap="round" />
      </g>
      <circle cx="200" cy="200" r="92" fill="none" stroke="currentColor" strokeOpacity="0.25" />
      <circle className="hud-core" cx="200" cy="200" r="78" fill="url(#rc-core)" />
      <g fill="currentColor">
        <rect x="168" y="208" width="14" height="26" rx="3" opacity="0.85" />
        <rect x="193" y="186" width="14" height="48" rx="3" />
        <rect x="218" y="166" width="14" height="68" rx="3" opacity="0.85" />
      </g>
    </svg>
  );
}

/** Rising data particles. Fixed pseudo-random layout so server and client markup match. */
export function Particles({ count = 18 }: { count?: number }) {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {Array.from({ length: count }, (_, i) => {
        const left = (i * 53) % 100;
        const dur = 9 + ((i * 7) % 9);
        const delay = -((i * 13) % 17);
        return <span key={i} className="hud-particle" style={{ left: `${left}%`, animationDuration: `${dur}s`, animationDelay: `${delay}s`, opacity: 0.6 }} />;
      })}
    </div>
  );
}

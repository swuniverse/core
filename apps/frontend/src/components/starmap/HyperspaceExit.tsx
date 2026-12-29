import { useState } from 'react';
import './HyperspaceExit.css';

export function HyperspaceExit() {
  const [finished, setFinished] = useState(false);
  if (finished) return null;
  return (
    <svg aria-hidden="true" className="hyperspace-exit absolute inset-0 z-30 h-full w-full pointer-events-none"
      viewBox="-500 -500 1000 1000" preserveAspectRatio="xMidYMid slice"
      onAnimationEnd={event => {
        if (event.target === event.currentTarget) setFinished(true);
      }}>
      {Array.from({ length: 240 }, (_, i) => {
        const radius = 30 + (i * 193) % 720;
        return <line key={i} transform={`rotate(${i * 137.508})`}
          x1={radius * .28} x2={radius} pathLength="100"
          stroke={i % 3 ? '#86dfff' : '#efffff'} strokeWidth={1 + i % 4}
          strokeLinecap="round" opacity={.35 + (i % 7) / 10} />;
      })}
    </svg>
  );
}

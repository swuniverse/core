import { useState } from 'react';

/**
 * STU button image that swaps to its hover variant; the parent needs the `group` class.
 * A variant that fails to load is never swapped in, so a missing hover (or base)
 * graphic leaves the other one visible instead of an empty button.
 */
export function HoverIcon({
  src,
  hoverSrc,
  className = 'size-5',
}: {
  src: string;
  hoverSrc: string;
  className?: string;
}) {
  const [baseFailed, setBaseFailed] = useState(false);
  const [hoverFailed, setHoverFailed] = useState(false);
  if (baseFailed && hoverFailed) return <span className={`inline-block ${className}`} aria-hidden="true" />;
  if (hoverFailed || baseFailed) {
    return (
      <img
        src={hoverFailed ? src : hoverSrc}
        alt=""
        className={`inline ${className}`}
        onError={() => (hoverFailed ? setBaseFailed(true) : setHoverFailed(true))}
      />
    );
  }
  return (
    <>
      <img src={src} alt="" className={`inline ${className} group-hover:hidden`} onError={() => setBaseFailed(true)} />
      <img src={hoverSrc} alt="" className={`hidden ${className} group-hover:inline`} onError={() => setHoverFailed(true)} />
    </>
  );
}

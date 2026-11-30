/** STU button image that swaps to its hover variant; the parent needs the `group` class. */
export function HoverIcon({
  src,
  hoverSrc,
  className = 'size-5',
}: {
  src: string;
  hoverSrc: string;
  className?: string;
}) {
  return (
    <>
      <img src={src} alt="" className={`inline ${className} group-hover:hidden`} />
      <img src={hoverSrc} alt="" className={`hidden ${className} group-hover:inline`} />
    </>
  );
}

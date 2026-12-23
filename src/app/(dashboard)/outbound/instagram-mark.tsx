/** The Instagram mark. The file is a square; the rounding is done here. */
export function InstagramMark({ size }: { size: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/brand/instagram.svg" alt="Instagram" width={size} height={size} style={{ display: "block", flex: "none", borderRadius: "24%" }} />
  );
}

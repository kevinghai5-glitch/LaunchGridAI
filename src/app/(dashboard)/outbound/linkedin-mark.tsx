/** The LinkedIn logo. The file is a square crop; the rounding is done here. */
export function LinkedinMark({ size }: { size: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/brand/linkedin.png" alt="LinkedIn" width={size} height={size} style={{ display: "block", flex: "none", borderRadius: "21%" }} />
  );
}

/** True for an http address of this computer or of its home or office network, on the given port. */
export function isPrivateAddress(origin: string, port: string): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.protocol !== "http:" || url.port !== port) return false;
  if (url.hostname === "localhost") return true;
  // The address parser has already normalised the numbers, so four plain parts are all there is.
  const p = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(url.hostname)?.slice(1).map(Number);
  if (!p) return false;
  const [a, b] = [p[0]!, p[1]!];
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
}

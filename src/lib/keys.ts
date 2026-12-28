import crypto from "node:crypto";

export type BridgeIdentity = "muse" | "instinct";

function matches(provided: string | null, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/** Identifies a bridge caller from its key header. Returns null when no key matches. */
export function bridgeIdentity(req: Request): BridgeIdentity | null {
  const museKey = (process.env.MUSE_KEY || "").trim();
  const instinctKey = (process.env.INSTINCT_KEY || "").trim();
  const museHeader = req.headers.get("x-muse-key");
  const instinctHeader = req.headers.get("x-instinct-key");
  if (matches(museHeader, museKey)) return "muse";
  if (matches(instinctHeader, instinctKey)) return "instinct";
  return null;
}

export function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

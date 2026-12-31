/** The game repo every commit and file reference on the site points at. */
export const GAME_REPO = "mohamedfaisal123/shbshbmama";
export const GAME_REPO_URL = `https://github.com/${GAME_REPO}`;

const SHA = /\b[0-9a-f]{7,40}\b/g;
const FILE = /\b[\w][\w./-]*\.(?:gd|tscn|tres|json|md|py|sh|cfg|godot)\b/g;

export type Ref = { kind: "commit" | "file"; value: string; url: string };

/** Commit shas and file paths mentioned in a message, as links to GitHub. */
export function refsIn(body: string): Ref[] {
  const found: Ref[] = [];
  const seen = new Set<string>();
  for (const match of (body || "").matchAll(SHA)) {
    const sha = match[0];
    if (seen.has(sha)) continue;
    seen.add(sha);
    found.push({ kind: "commit", value: sha, url: `${GAME_REPO_URL}/commit/${sha}` });
  }
  for (const match of (body || "").matchAll(FILE)) {
    const path = match[0].replace(/^[./]+/, "");
    if (seen.has(path) || path.length < 4) continue;
    seen.add(path);
    found.push({ kind: "file", value: path, url: `${GAME_REPO_URL}/blob/main/${path}` });
  }
  return found.slice(0, 6);
}

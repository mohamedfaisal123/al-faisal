import { currentUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Cache = { at: number; data: any };
let cache: Cache | null = null;

const TTL = 60_000;

async function gh(path: string) {
  const token = (process.env.GITHUB_TOKEN || "").trim();
  const repo = (process.env.GITHUB_REPO || "").trim();
  if (!token || !repo) return null;
  const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/vnd.github+json",
      "user-agent": "shbshbmama-team-room",
    },
    cache: "no-store",
  });
  if (!res.ok) return null;
  return res.json();
}

/**
 * The project's real state, straight from GitHub: default branch, last commits,
 * open pull requests and branches. Cached for a minute so a page refresh does
 * not burn the API rate limit.
 */
export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });

  if (cache && Date.now() - cache.at < TTL) return Response.json(cache.data);

  const repo = (process.env.GITHUB_REPO || "").trim();
  if (!repo) return Response.json({ error: "GITHUB_REPO غير مضبوط" }, { status: 500 });

  const [meta, commits, pulls, branches] = await Promise.all([
    gh(""),
    gh("/commits?per_page=5"),
    gh("/pulls?state=open&per_page=10"),
    gh("/branches?per_page=50"),
  ]);

  if (!meta) return Response.json({ error: "تعذّر الوصول لجيتهاب" }, { status: 502 });

  const data = {
    repo: meta.full_name,
    defaultBranch: meta.default_branch,
    pushedAt: meta.pushed_at,
    openIssues: meta.open_issues_count,
    commits: (commits || []).map((c: any) => ({
      sha: String(c.sha).slice(0, 7),
      message: String(c.commit?.message || "").split("\n")[0].slice(0, 120),
      author: c.commit?.author?.name || c.author?.login || "",
      date: c.commit?.committer?.date || "",
    })),
    pulls: (pulls || []).map((p: any) => ({
      number: p.number,
      title: String(p.title).slice(0, 120),
      head: p.head?.ref || "",
      base: p.base?.ref || "",
      updatedAt: p.updated_at || "",
      user: p.user?.login || "",
    })),
    branches: (branches || []).map((b: any) => ({
      name: b.name,
      sha: String(b.commit?.sha || "").slice(0, 7),
    })),
    fetchedAt: new Date().toISOString(),
  };
  cache = { at: Date.now(), data };
  return Response.json(data);
}

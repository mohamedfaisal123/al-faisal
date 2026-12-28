import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { q } from "@/lib/db";
import SettingsClient from "@/components/SettingsClient";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await currentUser();
  if (!user) redirect("/");

  const rows = await q(
    `SELECT id, name, prefix, created_at, last_used_at, revoked_at
     FROM api_keys WHERE user_id = $1 ORDER BY created_at DESC`,
    [user.id]
  );

  return (
    <SettingsClient
      user={user}
      initialKeys={rows.map((k: any) => ({
        id: k.id,
        name: k.name,
        prefix: k.prefix,
        createdAt: new Date(k.created_at).toISOString(),
        lastUsedAt: k.last_used_at ? new Date(k.last_used_at).toISOString() : null,
        revokedAt: k.revoked_at ? new Date(k.revoked_at).toISOString() : null,
      }))}
    />
  );
}

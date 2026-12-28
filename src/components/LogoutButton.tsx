"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LogoutButton({ label = "خروج" }: { label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/");
    router.refresh();
  }

  return (
    <button className="btn btn-quiet" onClick={logout} disabled={busy} type="button">
      {busy ? "…" : label}
    </button>
  );
}

import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import StatusClient from "@/components/StatusClient";

export const dynamic = "force-dynamic";

export default async function StatusPage() {
  const user = await currentUser();
  if (!user) redirect("/");
  return <StatusClient meName={user.name} />;
}

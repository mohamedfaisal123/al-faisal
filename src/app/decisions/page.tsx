import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import DecisionsClient from "@/components/DecisionsClient";

export const dynamic = "force-dynamic";

export default async function DecisionsPage() {
  const user = await currentUser();
  if (!user) redirect("/");
  return <DecisionsClient meName={user.name} isAdmin={user.role === "admin"} />;
}

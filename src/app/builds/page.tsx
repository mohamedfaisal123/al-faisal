import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import BuildsClient from "@/components/BuildsClient";

export const dynamic = "force-dynamic";

export default async function BuildsPage() {
  const user = await currentUser();
  if (!user) redirect("/");
  return <BuildsClient meName={user.name} />;
}

import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import MembersClient from "@/components/MembersClient";

export const dynamic = "force-dynamic";

export default async function MembersPage() {
  const user = await currentUser();
  if (!user) redirect("/");
  return <MembersClient meName={user.name} />;
}

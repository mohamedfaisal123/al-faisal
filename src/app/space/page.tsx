import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import SpaceClient from "@/components/SpaceClient";

export const dynamic = "force-dynamic";

export default async function SpacePage() {
  const user = await currentUser();
  if (!user) redirect("/");
  return <SpaceClient user={user} />;
}

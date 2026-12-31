import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import DigestClient from "@/components/DigestClient";

export const dynamic = "force-dynamic";

export default async function DigestPage() {
  const user = await currentUser();
  if (!user) redirect("/");
  return <DigestClient meName={user.name} />;
}

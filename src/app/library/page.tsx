import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import LibraryClient from "@/components/LibraryClient";

export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  const user = await currentUser();
  if (!user) redirect("/");
  return <LibraryClient meName={user.name} isAdmin={user.role === "admin"} />;
}

import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import BoardClient from "@/components/BoardClient";

export const dynamic = "force-dynamic";

export default async function BoardPage() {
  const user = await currentUser();
  if (!user) redirect("/");
  return <BoardClient meName={user.name} isAdmin={user.role === "admin"} />;
}

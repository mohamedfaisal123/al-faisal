import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import AdminClient from "@/components/AdminClient";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await currentUser();
  if (!user) redirect("/");
  if (user.role !== "owner") redirect("/space");
  return <AdminClient meName={user.name} />;
}

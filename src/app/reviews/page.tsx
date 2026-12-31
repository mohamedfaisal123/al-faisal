import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import ReviewsClient from "@/components/ReviewsClient";

export const dynamic = "force-dynamic";

export default async function ReviewsPage() {
  const user = await currentUser();
  if (!user) redirect("/");
  return <ReviewsClient meName={user.name} meHandle={user.handle || ""} isAdmin={user.role === "admin"} />;
}

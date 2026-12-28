import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import RoomClient from "@/components/RoomClient";

export const dynamic = "force-dynamic";

export default async function RoomPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const session = await getSession();
  if (!session) {
    redirect(`/?next=${encodeURIComponent(`/room/${slug}`)}`);
  }
  return <RoomClient slug={slug} />;
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import NewRoomForm from "@/components/NewRoomForm";

export const dynamic = "force-dynamic";

export default async function NewRoomPage() {
  const session = await getSession();
  if (!session) redirect("/?next=/new");

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="auth-head">
          <Link href="/" className="brand" style={{ letterSpacing: "0.2em" }}>
            ← AL-FAISAL
          </Link>
          <hr className="rule-gold" />
          <h1 className="brand-lg" style={{ fontSize: 28 }}>
            غرفة جديدة
          </h1>
          <p className="auth-note">
            اختر اسمًا للغرفة. سيُنشأ لها رابط طويل عشوائي لا يمكن تخمينه، وهو الطريق الوحيد للدخول
            إليها.
          </p>
        </div>
        <NewRoomForm />
      </div>
    </div>
  );
}

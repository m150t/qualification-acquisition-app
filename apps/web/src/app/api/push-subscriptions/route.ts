import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authServer";
import { deletePushSubscription, savePushSubscription } from "@/features/notifications/server/repo";
import { parseSubscription } from "../../../../../../shared/pushSubscription";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  if (!publicKey) return NextResponse.json({ error: "push is not configured" }, { status: 503 });
  return NextResponse.json({ publicKey });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const subscription = parseSubscription(await req.json().catch(() => null));
  if (!subscription) return NextResponse.json({ error: "invalid subscription" }, { status: 400 });
  await savePushSubscription(auth.userId, subscription);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint !== "string") return NextResponse.json({ error: "endpoint is required" }, { status: 400 });
  await deletePushSubscription(auth.userId, body.endpoint);
  return NextResponse.json({ ok: true });
}

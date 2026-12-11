import { createHmac, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { extractApplications } from "@/lib/whatsapp-incoming";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const verify = process.env.WHATSAPP_VERIFY_TOKEN;

  if (
    !verify ||
    query.get("hub.mode") !== "subscribe" ||
    query.get("hub.verify_token") !== verify
  ) {
    return new Response("Forbidden", { status: 403 });
  }

  return new Response(
    query.get("hub.challenge") || "",
    { status: 200 }
  );
}

export async function POST(request: Request) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!secret || !phoneId) {
    return new Response("Not configured", { status: 503 });
  }

  const body = Buffer.from(await request.arrayBuffer());

  if (body.length > 2 * 1024 * 1024) {
    return new Response("Too large", { status: 413 });
  }

  const signature =
    request.headers.get("x-hub-signature-256") || "";

  if (!/^sha256=[a-f0-9]{64}$/i.test(signature)) {
    return new Response("Forbidden", { status: 403 });
  }

  const expected = createHmac("sha256", secret)
    .update(body)
    .digest();

  const received = Buffer.from(
    signature.slice(7),
    "hex"
  );

  if (!timingSafeEqual(expected, received)) {
    return new Response("Forbidden", { status: 403 });
  }

  let payload: unknown;

  try {
    payload = JSON.parse(body.toString("utf8"));
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  const rows = extractApplications(payload, phoneId);

  if (!rows.length) {
    return new Response("OK");
  }

  try {
    const db = createAdminClient();

    const { error } = await db.rpc(
      "record_received_whatsapp_applications",
      { p_rows: rows }
    );

    if (error) {
      console.error("[whatsapp-webhook:archive]", error.code);
      return new Response("Archive failed", { status: 500 });
    }

    return new Response("OK");

  } catch {
    console.error("[whatsapp-webhook] Database unavailable");
    return new Response("Archive failed", { status: 500 });
  }
}

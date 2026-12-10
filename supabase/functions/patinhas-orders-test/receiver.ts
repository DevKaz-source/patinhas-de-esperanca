const limit = 16 * 1024;
const sandboxId = /^ORDTST[A-Z0-9]{20,50}$/;
const simulatorId = "ORDTST00000000000000000000000000";
const encoder = new TextEncoder();

function reply(status: number, payload: object) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

async function readBody(request: Request): Promise<unknown> {
  if (!request.body || Number(request.headers.get("content-length")) > limit)
    throw new Error("body_size");
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let json = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > limit) {
      await reader.cancel();
      throw new Error("body_size");
    }
    json += decoder.decode(value, { stream: true });
  }
  return JSON.parse(json + decoder.decode());
}

export function createReceiver(
  secret: () => string | undefined,
  enqueue: (id: string) => Promise<void>,
  now = Date.now,
) {
  return async (request: Request) => {
    if (request.method !== "POST") return reply(405, { error: "method" });
    const key = secret();
    if (!key || key.length < 16) return reply(503, { error: "not_configured" });

    const ids = new URL(request.url).searchParams.getAll("data.id");
    const rawId = ids[0];
    const requestId = request.headers.get("x-request-id");
    const signature = request.headers.get("x-signature");
    if (ids.length !== 1 || !rawId || !requestId || requestId.length > 200 ||
        !signature || signature.length > 400 || !sandboxId.test(rawId.toUpperCase()))
      return reply(401, { error: "invalid_notification" });
    const fields = signature.split(",").map((part) => part.trim());
    const ts = fields.filter((part) => part.startsWith("ts="));
    const mac = fields.filter((part) => part.startsWith("v1="));
    if (ts.length !== 1 || mac.length !== 1 ||
        !/^ts=\d{10}(\d{3})?$/.test(ts[0]) || !/^v1=[0-9a-f]{64}$/i.test(mac[0]))
      return reply(401, { error: "invalid_notification" });
    const stamp = ts[0].slice(3);
    if (Math.abs(now() - Number(stamp) * (stamp.length === 10 ? 1000 : 1)) > 900_000)
      return reply(401, { error: "stale_notification" });

    const hmac = await crypto.subtle.importKey(
      "raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["verify"],
    );
    const bytes = Uint8Array.from(mac[0].slice(3).match(/../g)!, (v) => parseInt(v, 16));
    const verifyId = (id: string) => crypto.subtle.verify(
      "HMAC", hmac, bytes, encoder.encode(`id:${id};request-id:${requestId};ts:${stamp};`),
    );
    // The webhook docs specify lowercase, but the provider SDK also supports the exact wire form.
    if (!await verifyId(rawId) && (rawId === rawId.toLowerCase() || !await verifyId(rawId.toLowerCase())))
      return reply(401, { error: "invalid_notification" });

    let event: { type?: unknown; data?: { id?: unknown }; live_mode?: unknown } | null;
    try { event = await readBody(request) as typeof event; }
    catch { return reply(400, { error: "invalid_body" }); }
    if (event?.live_mode === true ||
        (event?.type !== "order" && event?.type !== "orders_v2") ||
        typeof event.data?.id !== "string" || event.data.id.toUpperCase() !== rawId.toUpperCase())
      return reply(400, { error: "invalid_test_order" });

    const id = rawId.toUpperCase();
    if (id === simulatorId) return reply(200, { received: true, simulated: true });
    try {
      await enqueue(id);
      return reply(200, { received: true });
    } catch {
      return reply(503, { error: "queue_unavailable" });
    }
  };
}

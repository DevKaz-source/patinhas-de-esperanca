import { createReceiver } from "./receiver.ts";

const testProject = "https://sobqfyyacfjuvrhrajbd.supabase.co";
Deno.serve(createReceiver(
  () => Deno.env.get("PATINHAS_MP_TEST_WEBHOOK_SECRET"),
  async (provider_payment_id) => {
    if (Deno.env.get("SUPABASE_URL")?.replace(/\/$/, "") !== testProject) {
      throw new Error("wrong_environment");
    }
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!service) throw new Error("queue_not_configured");
    const now = new Date().toISOString();
    const result = await fetch(
      `${testProject}/rest/v1/payment_webhook_queue?on_conflict=provider_payment_id,live_mode`,
      {
        method: "POST",
        headers: {
          apikey: service,
          Authorization: `Bearer ${service}`,
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal",
        },
        body: JSON.stringify({
          provider_payment_id, live_mode: false, receipt_id: crypto.randomUUID(),
          attempts: 0, received_at: now, next_attempt_at: now,
        }),
        redirect: "error",
        signal: AbortSignal.timeout(3500),
      },
    );
    if (!result.ok) throw new Error("queue_write_failed");
  },
));

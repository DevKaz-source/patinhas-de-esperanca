const sandboxId = /^ORDTST[A-Z0-9]{20,50}$/;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const api = "https://api.mercadopago.com";
const sandboxProject = "https://sobqfyyacfjuvrhrajbd.supabase.co";

type Config = { projectUrl: string; serviceKey: string; token: string; collectorId: string };
type Order = {
  id: string;
  user_id: string | number;
  status: string;
  status_detail?: string;
  currency: string;
  external_reference: string;
  total_amount: string;
  total_paid_amount?: string;
  last_updated_date?: string;
  transactions?: { refunds?: unknown[]; payments?: { status: string; payment_method?: { id?: string; type?: string } }[] };
};
type Donation = { id: string; live_mode: boolean; method: string; amount_cents: number | string; provider_preference_id: string | null };
const money = (v: unknown) => {
  if (typeof v !== "string" || !/^\d{1,8}(?:\.\d{1,2})?$/.test(v)) return NaN;
  const [whole, fraction = ""] = v.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
};
function requireCheck(ok: unknown, code: string): asserts ok {
  if (!ok) throw new Error(code);
}

export function makeApprovalWorker(config: Config, request = fetch) {
  const { projectUrl, serviceKey, token, collectorId } = config;
  requireCheck(projectUrl === sandboxProject && serviceKey && /^(TEST-|APP_USR-)/.test(token) && /^\d+$/.test(collectorId), "sandbox_not_configured");
  const db = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
  const mp = { Authorization: `Bearer ${token}`, Accept: "application/json" };
  async function send(url: string, options: RequestInit, timeout = 3900) {
    const res = await request(url, { ...options, redirect: "error", signal: AbortSignal.timeout(timeout) });
    requireCheck(res.ok, "sandbox_request_failed");
    return res;
  }

  return async (id: string, receiptId: string) => {
    requireCheck(sandboxId.test(id) && uuid.test(receiptId), "invalid_order_or_receipt");
    if (token.startsWith("APP_USR-")) {
      const seller = await (await send("https://api.mercadolibre.com/users/me", { headers: mp })).json();
      requireCheck(String(seller.id) === collectorId && seller.site_id === "MLB" && Array.isArray(seller.tags) && seller.tags.includes("test_user"), "wrong_sandbox_seller");
    }
    const order: Order = await (await send(`${api}/v1/orders/${id}`, { headers: mp })).json();
    requireCheck(order.id === id && String(order.user_id) === collectorId && order.currency === "BRL" && uuid.test(order.external_reference), "order_identity_mismatch");
    // This worker handles only first, fully accredited approvals in homologation.
    // Other states remain queued for the existing complete reconciliation routine.
    if (order.status !== "processed" || order.status_detail !== "accredited" || (order.transactions?.refunds?.length ?? 0) !== 0)
      return "queued" as const;
    const amount = money(order.total_amount);
    requireCheck(Number.isSafeInteger(amount) && amount > 0 && amount === money(order.total_paid_amount) && order.last_updated_date && Number.isFinite(Date.parse(order.last_updated_date)), "order_amount_or_date_mismatch");
    const donationQuery = new URLSearchParams({ select: "id,live_mode,method,amount_cents,provider_preference_id", id: `eq.${order.external_reference}` });
    const matches: Donation[] = await (await send(`${projectUrl}/rest/v1/donations?${donationQuery}`, { headers: db }, 2400)).json();
    const donation = matches[0];
    requireCheck(matches.length === 1 && donation.id === order.external_reference && donation.live_mode === false && donation.method === "card" && Number(donation.amount_cents) === amount && donation.provider_preference_id === id, "donation_mismatch");
    const payment = order.transactions?.payments?.find(p => p.status === "processed");
    const result = await (await send(`${projectUrl}/rest/v1/rpc/apply_provider_payment`, {
      method: "POST",
      headers: { ...db, "Content-Type": "application/json" },
      body: JSON.stringify({
        p_donation_id: donation.id, p_provider_payment_id: id, p_status: "approved", p_amount_cents: amount,
        p_refunded_cents: 0, p_fee_cents: 0, p_net_cents: 0, p_provider_updated_at: new Date(order.last_updated_date).toISOString(),
        p_approved_at: null,
        p_metadata: { live_mode: false, status_detail: "accredited",
          payment_method_id: payment?.payment_method?.id?.slice(0, 60) ?? "",
          payment_type_id: payment?.payment_method?.type?.slice(0, 60) ?? "" },
      }),
    }, 2400)).json();
    requireCheck(result?.applied === true || ["duplicate_or_stale", "chargeback_terminal"].includes(result?.reason), "approval_not_recorded");
    // Compare exact receipt: do not remove a newer webhook for the same order.
    const receipt = new URLSearchParams({ provider_payment_id: `eq.${id}`, live_mode: "eq.false", receipt_id: `eq.${receiptId}` });
    await send(`${projectUrl}/rest/v1/payment_webhook_queue?${receipt}`, { method: "DELETE", headers: db }, 2400);
    return "settled" as const;
  };
}

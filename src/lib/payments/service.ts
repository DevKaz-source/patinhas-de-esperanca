import "server-only";
import { randomUUID } from "node:crypto";
import { createServiceSupabase } from "@/lib/supabase/service";
import { orderIdPattern } from "./provider-ids";
import { createProvider, type PaymentProvider } from "./provider";
import {
  donationInputSchema,
  hashToken,
  normalizePayment,
  PaymentError,
  providerMoneyToCents,
  requestFingerprint,
  tokenMatches,
  type DonationInput,
  type ProviderPayment,
} from "./domain";

export type DonationRow = {
  id: string;
  campaign_id: string;
  amount_cents: number;
  method: "pix" | "card";
  status: string;
  access_token_hash: string;
  request_fingerprint: string;
  idempotency_key: string;
  checkout_url: string | null;
  checkout_submission_started_at?: string | null;
  provider_preference_id: string | null;
  pix_code: string | null;
  pix_qr_base64: string | null;
  expires_at: string | null;
  creation_claimed_at: string | null;
  creation_error: boolean;
  last_reconciled_at: string | null;
  live_mode: boolean;
};
type Database = ReturnType<typeof createServiceSupabase>;
function check(error: unknown) {
  if (error)
    throw new PaymentError(
      503,
      "Não foi possível salvar a operação. Tente novamente com a mesma solicitação.",
      "database_error",
    );
}

export async function findDonation(
  id: string,
  db = createServiceSupabase(),
): Promise<DonationRow> {
  const { data, error } = await db
    .from("donations")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  check(error);
  if (!data) throw new PaymentError(404, "Doação não encontrada.", "not_found");
  return data as DonationRow;
}

export async function applyPayment(
  payment: ProviderPayment,
  db = createServiceSupabase(),
  provider = createProvider(),
) {
  const donationId = payment.external_reference;
  if (!donationId || !/^[0-9a-f-]{36}$/i.test(donationId))
    throw new PaymentError(
      404,
      "Transação sem referência desta campanha.",
      "unrelated_payment",
    );
  const donation = await findDonation(donationId, db);
  if (donation.live_mode !== provider.config.liveMode)
    throw new PaymentError(
      409,
      "A doação pertence a outro ambiente de pagamentos.",
      "environment_mismatch",
    );
  const isOrder = orderIdPattern.test(String(payment.id));
  const savedId = donation.provider_preference_id;
  if (
    (isOrder &&
      (donation.method !== "card" ||
        (savedId
          ? savedId !== payment.id
          : !donation.checkout_submission_started_at))) ||
    (!isOrder && savedId && orderIdPattern.test(savedId))
  )
    throw new PaymentError(
      409,
      "A transação não corresponde à order registrada da doação.",
      "provider_mismatch",
    );
  const normalized = normalizePayment(payment, donation, provider.config);
  const { data, error } = await db.rpc("apply_provider_payment", normalized);
  check(error);
  // An exact successful refund ID and amount must appear in a payment snapshot whose
  // reported total covers the individual refunds. Never infer identity from the aggregate.
  const refunds = new Map<string, number>();
  for (const item of Array.isArray(payment.refunds) ? payment.refunds : []) {
    if (!item?.id || !["approved", "completed"].includes(item.status ?? ""))
      continue;
    try {
      const cents = providerMoneyToCents(item.amount);
      if (cents > 0) refunds.set(String(item.id), cents);
    } catch {
      // An incomplete child resource cannot release a local reservation.
    }
  }
  if (
    refunds.size &&
    [...refunds.values()].reduce((sum, value) => sum + value, 0) <=
      normalized.p_refunded_cents
  ) {
    const { error: refundError } = await db.rpc("mark_refunds_reflected", {
      p_payment_id: normalized.p_provider_payment_id,
      p_observed_refunded_cents: normalized.p_refunded_cents,
      p_refunds: [...refunds].map(([id, amount_cents]) => ({
        id,
        amount_cents,
      })),
    });
    check(refundError);
  }
  return { donationId, result: data };
}

export async function reconcileDonation(
  id: string,
  db = createServiceSupabase(),
  provider = createProvider(),
) {
  const donation = await findDonation(id, db);
  if (donation.live_mode !== provider.config.liveMode)
    throw new PaymentError(
      409,
      "A doação pertence a outro ambiente de pagamentos.",
      "environment_mismatch",
    );
  const { data: transactions, error } = await db
    .from("payment_transactions")
    .select("provider_payment_id")
    .eq("donation_id", id);
  check(error);
  const ids = new Set<string>(
    (transactions ?? []).map(
      (item: { provider_payment_id: string }) => item.provider_payment_id,
    ),
  );
  // Search discovers delayed checkout approvals even if every webhook was missed.
  // Known IDs are always fetched separately, including transactions older than the search API's window.
  const orderId = donation.provider_preference_id;
  if (orderId && orderIdPattern.test(orderId)) ids.add(orderId);
  else if (
    !(provider.ordersEnabled && donation.method === "card" && !orderId) &&
    (donation.method === "card" || ids.size === 0)
  ) {
    let offset = 0;
    for (;;) {
      const page = await provider.searchPayments(id, offset);
      for (const item of page.results ?? [])
        if (item.id) ids.add(String(item.id));
      offset += 50;
      if (
        offset >= (page.paging?.total ?? 0) ||
        (page.results?.length ?? 0) < 50
      )
        break;
      if (offset >= 1000)
        throw new PaymentError(
          503,
          "Conciliação requer revisão administrativa.",
          "reconciliation_limit",
        );
    }
  }
  let updated = 0;
  for (const paymentId of ids) {
    const payment = await provider.getPayment(paymentId);
    if (payment.external_reference !== id)
      throw new PaymentError(
        409,
        "Referência inválida na conciliação.",
        "provider_mismatch",
      );
    await applyPayment(payment, db, provider);
    updated++;
  }
  const { error: expiryError } = await db.rpc("expire_donation", {
    p_donation_id: id,
  });
  check(expiryError);
  const { error: updateError } = await db
    .from("donations")
    .update({ last_reconciled_at: new Date().toISOString() })
    .eq("id", id);
  check(updateError);
  return { ok: true, donation_id: id, updated };
}

export async function donationResponse(
  donation: DonationRow,
  db = createServiceSupabase(),
) {
  const { data, error } = await db
    .from("payment_transactions")
    .select("provider_payment_id,status,amount_cents,refunded_cents")
    .eq("donation_id", donation.id);
  check(error);
  const confirmed = (data ?? []).some(
    (item: { status: string; amount_cents: number; refunded_cents: number }) =>
      item.status === "approved" &&
      Number(item.amount_cents) > Number(item.refunded_cents),
  );
  return {
    id: donation.id,
    // Expiration is reconciled by the database, which preserves payments still under processing.
    status: donation.status,
    method: donation.method,
    amount_cents: Number(donation.amount_cents),
    confirmed,
    refunded_cents: (data ?? []).reduce(
      (sum: number, item: { refunded_cents: number }) =>
        sum + Number(item.refunded_cents),
      0,
    ),
    payment_ids: (data ?? []).map(
      (item: { provider_payment_id: string }) => item.provider_payment_id,
    ),
    expires_at: donation.expires_at,
    checkout_url: donation.checkout_url,
    pix: donation.pix_code
      ? {
          code: donation.pix_code,
          qr_base64: donation.pix_qr_base64,
          expires_at: donation.expires_at,
        }
      : null,
  };
}

export async function createDonation(
  value: unknown,
  db = createServiceSupabase(),
  provider = createProvider(),
) {
  const input = donationInputSchema.parse(value);
  if (input.method === "pix" && !provider.config.pixEnabled)
    throw new PaymentError(
      409,
      "Pix indisponível. Utilize o checkout do Mercado Pago.",
      "pix_unavailable",
    );
  const { data: campaign, error: campaignError } = await db
    .from("campaigns")
    .select("id,name,status")
    .eq("id", input.campaign_id)
    .maybeSingle();
  check(campaignError);
  if (!campaign || campaign.status !== "active")
    throw new PaymentError(
      409,
      "Esta campanha não está recebendo doações.",
      "campaign_inactive",
    );
  const fingerprint = requestFingerprint(input);
  const candidateId = randomUUID();
  const { error: insertError } = await db.from("donations").insert({
    id: candidateId,
    campaign_id: input.campaign_id,
    amount_cents: input.amount_cents,
    method: input.method,
    donor_email: input.email ?? null,
    donor_name: input.is_anonymous ? null : (input.name ?? null),
    is_anonymous: input.is_anonymous,
    public_name_consent: input.public_name_consent,
    live_mode: provider.config.liveMode,
    public_amount_consent: input.public_amount_consent,
    status: "created",
    access_token_hash: hashToken(input.access_token),
    idempotency_key: input.idempotency_key,
    request_fingerprint: fingerprint,
    expires_at: new Date(
      Date.now() + (input.method === "pix" ? 60 : 24 * 60) * 60_000,
    ).toISOString(),
  });
  if (insertError && insertError.code !== "23505") check(insertError);
  const { data, error } = await db
    .from("donations")
    .select("*")
    .eq("idempotency_key", input.idempotency_key)
    .single();
  check(error);
  const donation = data as DonationRow;
  if (
    !donation ||
    donation.live_mode !== provider.config.liveMode ||
    donation.request_fingerprint !== fingerprint ||
    !tokenMatches(input.access_token, donation.access_token_hash)
  )
    throw new PaymentError(
      409,
      "Esta solicitação já existe com dados diferentes. Use uma nova solicitação.",
      "idempotency_conflict",
    );
  if (donation.checkout_url || donation.pix_code)
    return donationResponse(donation, db);
  if (!donation.expires_at || Date.parse(donation.expires_at) <= Date.now())
    throw new PaymentError(
      409,
      "A solicitação expirou. Inicie uma nova doação.",
      "expired",
    );
  await provider.verifyRecipient();
  const checkoutClaimToken = randomUUID();
  const { data: claimed, error: claimError } =
    input.method === "card"
      ? await db.rpc("claim_checkout_creation", {
          p_donation_id: donation.id,
          p_claim_token: checkoutClaimToken,
        })
      : await db.rpc("claim_donation_creation", {
          p_donation_id: donation.id,
        });
  check(claimError);
  if (!claimed)
    throw new PaymentError(
      409,
      "Sua solicitação está sendo processada. Aguarde alguns instantes e tente novamente.",
      "creation_in_progress",
    );
  try {
    if (input.method === "pix")
      await initializePix(input, donation, String(campaign.name), db, provider);
    else {
      const checkout = await provider.createCheckout(
        input,
        donation.id,
        String(campaign.name),
        donation.expires_at,
        Boolean(claimed.recovering),
        async () => {
          const { data: started, error: startError } = await db.rpc(
            "begin_checkout_submission",
            {
              p_donation_id: donation.id,
              p_claim_token: checkoutClaimToken,
            },
          );
          check(startError);
          if (!started)
            throw new PaymentError(
              409,
              "A reserva desta solicitação não está mais ativa. Tente novamente.",
              "creation_in_progress",
            );
        },
      );
      const { error: saveError } = await db
        .from("donations")
        .update({
          provider_preference_id: checkout.preferenceId,
          checkout_url: checkout.checkoutUrl,
          expires_at: checkout.expiresAt,
          creation_error: false,
        })
        .eq("id", donation.id);
      check(saveError);
    }
  } catch (error) {
    const failure = db
      .from("donations")
      .update({
        creation_error: true,
        ...(input.method === "card" ? { creation_claimed_at: null } : {}),
      })
      .eq("id", donation.id);
    // Do not clear another request's lease; the POST marker is retained on an uncertain send.
    await (input.method === "card"
      ? failure.eq("checkout_claim_token", checkoutClaimToken)
      : failure);
    // Never print provider errors: SDK errors may include payer data or credentials.
    console.error("payment_creation_failed", {
      donation_id: donation.id,
      code:
        error instanceof PaymentError ? error.code : "provider_request_failed",
    });
    if (error instanceof PaymentError) throw error;
    throw new PaymentError(
      502,
      "O processador não concluiu a solicitação. Aguarde e tente novamente com os mesmos dados.",
      "provider_request_failed",
    );
  }
  return donationResponse(await findDonation(donation.id, db), db);
}

async function initializePix(
  input: DonationInput,
  donation: DonationRow,
  name: string,
  db: Database,
  provider: PaymentProvider,
) {
  const created = await provider.createPix(
    input,
    donation.id,
    name,
    donation.expires_at!,
  );
  if (!created.id)
    throw new PaymentError(
      502,
      "O processador não retornou a cobrança.",
      "provider_id",
    );
  // Query the authoritative resource even after creation before applying any financial status.
  const verified = await provider.getPayment(String(created.id));
  await applyPayment(verified, db, provider);
  const pix = verified.point_of_interaction?.transaction_data;
  if (
    !pix?.qr_code ||
    !pix.qr_code_base64 ||
    !/^[A-Za-z0-9+/=\r\n]+$/.test(pix.qr_code_base64) ||
    pix.qr_code_base64.length > 600000 ||
    pix.qr_code.length > 2048
  )
    throw new PaymentError(
      502,
      "O processador não retornou um código Pix válido.",
      "pix_missing",
    );
  const { error } = await db
    .from("donations")
    .update({
      pix_code: pix.qr_code,
      pix_qr_base64: pix.qr_code_base64,
      expires_at: verified.date_of_expiration ?? donation.expires_at,
      creation_error: false,
    })
    .eq("id", donation.id);
  check(error);
}

export async function readDonation(
  id: string,
  accessToken: string,
  db = createServiceSupabase(),
  provider = createProvider(),
) {
  const donation = await findDonation(id, db);
  if (
    !tokenMatches(accessToken, donation.access_token_hash) ||
    donation.live_mode !== provider.config.liveMode
  )
    throw new PaymentError(404, "Doação não encontrada.", "not_found");
  // The webhook is the primary update path. This recovers missed notifications without trusting browser parameters.
  if (
    !donation.last_reconciled_at ||
    Date.now() - Date.parse(donation.last_reconciled_at) >= 60_000
  ) {
    try {
      await reconcileDonation(id, db, provider);
    } catch (error) {
      console.error("payment_status_reconciliation_failed", {
        donation_id: id,
        code:
          error instanceof PaymentError
            ? error.code
            : "provider_request_failed",
      });
    }
  }
  return donationResponse(await findDonation(id, db), db);
}

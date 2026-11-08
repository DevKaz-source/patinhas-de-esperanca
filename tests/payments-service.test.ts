import { beforeEach, describe, expect, it, vi } from "vitest";
import type { createServiceSupabase } from "@/lib/supabase/service";
import type { PaymentProvider } from "@/lib/payments/provider";
import {
  createDonation,
  readDonation,
  applyPayment,
  reconcileDonation,
} from "@/lib/payments/service";
import { refundDonation } from "@/lib/payments/refunds";
import { type ProviderPayment } from "@/lib/payments/domain";

type Row = Record<string, unknown>;
type Result = { data: unknown; error: { code: string } | null };
const campaignId = "6f50bc8e-3098-4df7-bb03-a2ab854c9f32";
const input = {
  campaign_id: campaignId,
  amount_cents: 2500,
  method: "pix" as const,
  email: "person@example.test",
  cpf: "52998224725",
  access_token: "b".repeat(64),
  idempotency_key: "eeb70d07-dda0-4f40-b24f-90e6ea8236d9",
  is_anonymous: true,
  public_name_consent: false,
  public_amount_consent: false,
};

// This PostgREST double exercises orchestration. Real SQL atomicity/RLS is verified separately by database tests.
function databaseDouble() {
  const tables: Record<string, Row[]> = {
    campaigns: [{ id: campaignId, name: "Campanha", status: "active" }],
    donations: [],
    payment_transactions: [],
    refund_operations: [],
  };
  const rpc = vi.fn(async (name: string, args: Row): Promise<Result> => {
    const donation = tables.donations.find(
      (row) => row.id === args.p_donation_id,
    )!;
    if (name === "claim_donation_creation") {
      if (donation.creation_claimed_at) return { data: false, error: null };
      donation.creation_claimed_at = new Date().toISOString();
      return { data: true, error: null };
    }
    if (name === "expire_donation") return { data: null, error: null };
    if (name === "apply_provider_payment") {
      const existing = tables.payment_transactions.find(
        (row) => row.provider_payment_id === args.p_provider_payment_id,
      );
      const row = {
        donation_id: args.p_donation_id,
        provider_payment_id: args.p_provider_payment_id,
        status: args.p_status,
        amount_cents: args.p_amount_cents,
        refunded_cents: args.p_refunded_cents,
      };
      if (existing) Object.assign(existing, row);
      else tables.payment_transactions.push(row);
      donation.status = args.p_status;
      return { data: { applied: true }, error: null };
    }
    throw new Error(`Unexpected RPC ${name}`);
  });
  const from = (table: string) => {
    const filters: [string, unknown][] = [];
    let mode = "select";
    let value: Row = {};
    const run = (single = false): Result => {
      if (mode === "insert") {
        if (
          tables[table].some(
            (row) => row.idempotency_key === value.idempotency_key,
          )
        )
          return { data: null, error: { code: "23505" } };
        tables[table].push({
          creation_claimed_at: null,
          checkout_url: null,
          pix_code: null,
          pix_qr_base64: null,
          creation_error: false,
          last_reconciled_at: new Date().toISOString(),
          ...value,
        });
        return { data: null, error: null };
      }
      const rows = tables[table].filter((row) =>
        filters.every(([key, filter]) => row[key] === filter),
      );
      if (mode === "update") rows.forEach((row) => Object.assign(row, value));
      return {
        data: single
          ? rows[0]
            ? { ...rows[0] }
            : null
          : rows.map((row) => ({ ...row })),
        error: null,
      };
    };
    const query = {
      select() {
        return query;
      },
      eq(key: string, filter: unknown) {
        filters.push([key, filter]);
        return query;
      },
      insert(row: Row) {
        mode = "insert";
        value = row;
        return query;
      },
      update(row: Row) {
        mode = "update";
        value = row;
        return query;
      },
      async single() {
        return run(true);
      },
      async maybeSingle() {
        return run(true);
      },
      then(resolve: (result: Result) => unknown) {
        return Promise.resolve(run()).then(resolve);
      },
    };
    return query;
  };
  return {
    tables,
    rpc,
    db: { from, rpc } as unknown as ReturnType<typeof createServiceSupabase>,
  };
}

let state: ReturnType<typeof databaseDouble>;
let payment: ProviderPayment;
let provider: PaymentProvider;
beforeEach(() => {
  state = databaseDouble();
  payment = {
    id: 1234,
    collector_id: 9876,
    currency_id: "BRL",
    live_mode: false,
    transaction_amount: 25,
    transaction_amount_refunded: 0,
    status: "pending",
    date_last_updated: "2026-11-07T10:00:00Z",
    point_of_interaction: {
      transaction_data: { qr_code: "000201fixture", qr_code_base64: "YWJj" },
    },
  };
  provider = {
    config: {
      collectorId: "9876",
      liveMode: false,
      pixEnabled: true,
      accessToken: "test",
      webhookSecret: "test",
      siteUrl: "https://campaign.example",
    },
    verifyRecipient: vi.fn().mockResolvedValue(undefined),
    createPix: vi.fn(async (_input, id) => {
      payment.external_reference = id;
      return { ...payment };
    }),
    getPayment: vi.fn(async () => ({ ...payment })),
    searchPayments: vi.fn(async () => ({
      results: [{ id: "1234" }],
      paging: { total: 1, limit: 50, offset: 0 },
    })),
    createCheckout: vi.fn(async () => ({
      preferenceId: "p1",
      checkoutUrl: "https://www.mercadopago.com.br/checkout?pref_id=p1",
      expiresAt: "2026-11-08T10:00:00Z",
    })),
    refund: vi.fn<PaymentProvider["refund"]>(async (id, cents) => {
      payment.transaction_amount_refunded = cents / 100;
      payment.status = cents === 2500 ? "refunded" : "approved";
      return {
        id: 567,
        payment_id: Number(id),
        amount: cents / 100,
        status: "approved",
        api_response: {
          status: 201,
          headers: ["content-type", ["application/json"]],
        },
      };
    }),
    getRefund: vi.fn<PaymentProvider["getRefund"]>(async (id) => ({
      id: 567,
      payment_id: Number(id),
      amount: Number(payment.transaction_amount_refunded),
      status: "approved",
      api_response: {
        status: 200,
        headers: ["content-type", ["application/json"]],
      },
    })),
  } as PaymentProvider;
});

describe("orquestração de pagamentos", () => {
  it("cria Pix pendente e persiste somente token em hash, sem CPF", async () => {
    const response = await createDonation(input, state.db, provider);
    expect(response.status).toBe("pending");
    expect(response.confirmed).toBe(false);
    expect(response.pix?.code).toBe("000201fixture");
    const stored = state.tables.donations[0];
    expect(stored.access_token_hash).not.toBe(input.access_token);
    expect(stored.cpf).toBeUndefined();
    expect(stored.donor_name).toBeNull();
    expect(provider.verifyRecipient).toHaveBeenCalledOnce();
    expect(provider.getPayment).toHaveBeenCalledOnce();
  });
  it("repete a mesma cobrança sem chamar o processador novamente", async () => {
    const first = await createDonation(input, state.db, provider);
    const second = await createDonation(input, state.db, provider);
    expect(second.id).toBe(first.id);
    expect(state.tables.donations).toHaveLength(1);
    expect(provider.createPix).toHaveBeenCalledOnce();
  });
  it("bloqueia alteração de valor sob uma chave existente", async () => {
    await createDonation(input, state.db, provider);
    await expect(
      createDonation({ ...input, amount_cents: 5000 }, state.db, provider),
    ).rejects.toThrow("dados diferentes");
    expect(provider.createPix).toHaveBeenCalledOnce();
  });
  it("bloqueia criação em campanha pausada", async () => {
    state.tables.campaigns[0].status = "paused";
    await expect(createDonation(input, state.db, provider)).rejects.toThrow(
      "não está recebendo",
    );
    expect(provider.createPix).not.toHaveBeenCalled();
  });
  it("aplica aprovação apenas depois de consulta ao processador", async () => {
    const created = await createDonation(input, state.db, provider);
    payment.status = "approved";
    await reconcileDonation(created.id, state.db, provider);
    const response = await readDonation(
      created.id,
      input.access_token,
      state.db,
      provider,
    );
    expect(response.confirmed).toBe(true);
    expect(response.status).toBe("approved");
  });
  it("pagamento recusado continua não confirmado", async () => {
    const created = await createDonation(input, state.db, provider);
    payment.status = "rejected";
    await applyPayment(payment, state.db, provider);
    expect(
      (await readDonation(created.id, input.access_token, state.db, provider))
        .confirmed,
    ).toBe(false);
  });
  it("não revela status sem o token exclusivo da doação", async () => {
    const created = await createDonation(input, state.db, provider);
    await expect(
      readDonation(created.id, "c".repeat(64), state.db, provider),
    ).rejects.toThrow("não encontrada");
  });
  it("não considera redirecionamento do checkout como aprovação", async () => {
    const result = await createDonation(
      { ...input, method: "card", cpf: undefined },
      state.db,
      provider,
    );
    expect(result.confirmed).toBe(false);
    expect(result.status).toBe("created");
    expect(provider.getPayment).not.toHaveBeenCalled();
  });
  it("rejeita associação fraudulenta antes de chamar RPC financeiro", async () => {
    const created = await createDonation(input, state.db, provider);
    const count = state.rpc.mock.calls.length;
    await expect(
      applyPayment(
        { ...payment, external_reference: created.id, transaction_amount: 50 },
        state.db,
        provider,
      ),
    ).rejects.toThrow("valor");
    expect(state.rpc.mock.calls.length).toBe(count);
  });
});

describe("reembolso pelo processador", () => {
  it("reembolso integral tem associação idempotente e status consultado novamente", async () => {
    const created = await createDonation(input, state.db, provider);
    payment.status = "approved";
    await applyPayment(payment, state.db, provider);
    const payload = {
      amount_cents: 2500,
      idempotency_key: "40db4148-cb83-4c6d-bdf2-297616e90fc7",
    };
    const refund = await refundDonation(
      created.id,
      payload,
      campaignId,
      state.db,
      provider,
    );
    expect(refund.status).toBe("approved");
    expect(state.tables.donations[0].status).toBe("refunded");
    await refundDonation(created.id, payload, campaignId, state.db, provider);
    expect(provider.refund).toHaveBeenCalledOnce();
    expect(state.tables.refund_operations).toHaveLength(1);
  });
  it("recusa reembolso maior que o saldo e chave reutilizada com outro valor", async () => {
    const created = await createDonation(input, state.db, provider);
    payment.status = "approved";
    await applyPayment(payment, state.db, provider);
    const key = "40db4148-cb83-4c6d-bdf2-297616e90fc7";
    await expect(
      refundDonation(
        created.id,
        { amount_cents: 5000, idempotency_key: key },
        campaignId,
        state.db,
        provider,
      ),
    ).rejects.toThrow("saldo");
    await refundDonation(
      created.id,
      { amount_cents: 1000, idempotency_key: key },
      campaignId,
      state.db,
      provider,
    );
    await expect(
      refundDonation(
        created.id,
        { amount_cents: 1500, idempotency_key: key },
        campaignId,
        state.db,
        provider,
      ),
    ).rejects.toThrow("outros dados");
  });
});

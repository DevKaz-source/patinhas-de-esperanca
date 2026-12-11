import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createOrdersClient, toProviderPayment } from "@/lib/payments/orders";
import { normalizePayment, type DonationInput } from "@/lib/payments/domain";
import { verifyWebhook } from "@/lib/payments/webhook";

const id = "6f50bc8e-3098-4df7-bb03-a2ab854c9f32";
const orderId = "ORDTST01KS5AJ6HTK2HRQ3XJ3C2JCKP9";
const transactionId = "PAY01JEVQM06WDW16MAQ8B5SC0MSC";
const refundId = "REF01J49MMW3SSBK5PSV3DFR32959";
const config = {
  accessToken: "TEST-fixture",
  webhookSecret: "fixture",
  collectorId: "9876",
  liveMode: false,
  siteUrl: "https://preview.example",
  pixEnabled: false,
};
const input = {
  amount_cents: 2500,
  method: "card",
  idempotency_key: "eeb70d07-dda0-4f40-b24f-90e6ea8236d9",
} as DonationInput;
const created = {
  id: orderId,
  external_reference: id,
  user_id: "9876",
  currency: "BRL",
  total_amount: "25.00",
  total_paid_amount: "0.00",
  status: "created",
  status_detail: "created",
  last_updated_date: "2026-12-10T22:30:00Z",
  checkout_url: `https://www.mercadopago.com.br/checkout/v1/redirect?order_id=${orderId}`,
};
const processed = {
  ...created,
  status: "processed",
  status_detail: "accredited",
  total_paid_amount: "25.00",
  transactions: { payments: [{ id: transactionId, status: "processed" }] },
};
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe("Checkout Pro Orders em homologação", () => {
  it("retém o modo de teste e bloqueia tokens reais", () => {
    expect(() => createOrdersClient({ ...config, liveMode: true })).toThrow(
      "restrito",
    );
    expect(() => createOrdersClient({ ...config, accessToken: "invalid" })).toThrow(
      "restrito",
    );
    vi.stubEnv("VERCEL_ENV", "production");
    expect(() => createOrdersClient(config)).toThrow("restrito");
  });
  it.each([
    { id: 9876, site_id: "MLB", tags: ["normal"] },
    { id: 7777, site_id: "MLB", tags: ["test_user"] },
    { id: 9876, site_id: "MLA", tags: ["test_user"] },
  ])("impede criação com APP_USR sem identidade de teste esperada: %j", async (account) => {
    const network = vi.fn().mockResolvedValue(Response.json(account));
    vi.stubGlobal("fetch", network);
    const lease = vi.fn();
    await expect(
      createOrdersClient({ ...config, accessToken: "APP_USR-fixture" }).createCheckout(
        input, id, "Patinhas", new Date(Date.now() + 300000).toISOString(), false, lease,
      ),
    ).rejects.toMatchObject({ code: "orders_test_identity_unverified" });
    expect(network).toHaveBeenCalledOnce();
    expect(network.mock.calls[0][0]).toBe("https://api.mercadolibre.com/users/me");
    expect(lease).not.toHaveBeenCalled();
  });
  it("aceita APP_USR somente com a conta de teste confirmada antes do POST", async () => {
    const network = vi.fn()
      .mockResolvedValueOnce(Response.json({ id: 9876, site_id: "MLB", tags: ["test_user"] }))
      .mockResolvedValueOnce(Response.json(created));
    vi.stubGlobal("fetch", network);
    await expect(
      createOrdersClient({ ...config, accessToken: "APP_USR-fixture" }).createCheckout(
        input, id, "Patinhas", new Date(Date.now() + 300000).toISOString(),
      ),
    ).resolves.toMatchObject({ preferenceId: orderId });
    expect(network.mock.calls.map(([url]) => url)).toEqual([
      "https://api.mercadolibre.com/users/me",
      "https://api.mercadopago.com/v1/orders",
    ]);
  });
  it("cria um checkout hospedado, sem enviar cartão, e grava a intenção antes do POST", async () => {
    const lease = vi.fn().mockResolvedValue(undefined);
    const network = vi.fn(async (_url: string, req: RequestInit) => {
      expect(lease).toHaveBeenCalledOnce();
      expect(req.headers).toMatchObject({
        "X-Idempotency-Key": input.idempotency_key,
      });
      expect(JSON.parse(String(req.body))).toMatchObject({
        type: "online",
        processing_mode: "manual",
        total_amount: "25.00",
        external_reference: id,
        items: [{ quantity: 1, unit_price: "25.00" }],
        config: {
          online: {
            success_url: `https://preview.example/obrigado?donation=${id}`,
          },
        },
      });
      return Response.json(created);
    });
    vi.stubGlobal("fetch", network);
    const result = await createOrdersClient(config).createCheckout(
      input,
      id,
      "Patinhas",
      new Date(Date.now() + 30 * 60_000).toISOString(),
      false,
      lease,
    );
    expect(result.preferenceId).toBe(orderId);
    expect(network.mock.calls[0][0]).toBe(
      "https://api.mercadopago.com/v1/orders",
    );
    await expect(
      createOrdersClient(config).createCheckout(
        input,
        id,
        "Patinhas",
        new Date(Date.now() + 30 * 60_000).toISOString(),
        true,
        lease,
      ),
    ).rejects.toMatchObject({ code: "creation_uncertain" });
    expect(network).toHaveBeenCalledOnce();
  });
  it("não confirma doação criada ou incompleta e valida o recebedor e o total", () => {
    const donation = { id, amount_cents: 2500 };
    expect(
      normalizePayment(toProviderPayment(created, config), donation, config)
        .p_status,
    ).toBe("pending");
    expect(
      normalizePayment(toProviderPayment(processed, config), donation, config)
        .p_status,
    ).toBe("approved");
    expect(() =>
      toProviderPayment({ ...processed, total_paid_amount: "24.00" }, config),
    ).toThrow();
    expect(() =>
      toProviderPayment({ ...processed, user_id: "8888" }, config),
    ).toThrow();
    expect(() =>
      normalizePayment(
        toProviderPayment(processed, config),
        { id, amount_cents: 1 },
        config,
      ),
    ).toThrow();
  });
  it("identifica reembolso parcial e envia apenas para a transação verificada", async () => {
    const refunded = {
      ...processed,
      status_detail: "partially_refunded",
      transactions: {
        ...processed.transactions,
        refunds: [
          {
            id: refundId,
            transaction_id: transactionId,
            amount: "5.00",
            status: "processed",
          },
        ],
      },
    };
    expect(
      toProviderPayment(refunded, config).transaction_amount_refunded,
    ).toBe("5.00");
    const network = vi
      .fn()
      .mockResolvedValueOnce(Response.json(processed))
      .mockResolvedValueOnce(Response.json(refunded));
    vi.stubGlobal("fetch", network);
    await expect(
      createOrdersClient(config).refund(orderId, 500, input.idempotency_key),
    ).resolves.toMatchObject({
      id: refundId,
      payment_id: orderId,
      amount: 5,
      status: "completed",
    });
    expect(JSON.parse(network.mock.calls[1][1].body)).toEqual({
      transactions: [{ id: transactionId, amount: "5.00" }],
    });
  });
  it("recebe assinaturas para IDs de Order sem ignorar adulterações", () => {
    const ts = "1796943000";
    const requestId = "fixture-request";
    const signature = createHmac("sha256", config.webhookSecret)
      .update(`id:${orderId};request-id:${requestId};ts:${ts};`)
      .digest("hex");
    const request = new Request(
      `https://preview.example/webhook?data.id=${orderId}&type=order`,
      {
        headers: {
          "x-signature": `ts=${ts},v1=${signature}`,
          "x-request-id": requestId,
        },
      },
    );
    expect(
      verifyWebhook(
        request,
        { type: "order", data: { id: orderId } },
        config.webhookSecret,
        Number(ts) * 1000,
      ),
    ).toBe(orderId);
    expect(() =>
      verifyWebhook(
        request,
        { type: "order", data: { id: "ORD-other" } },
        config.webhookSecret,
        Number(ts) * 1000,
      ),
    ).toThrow();
  });
});

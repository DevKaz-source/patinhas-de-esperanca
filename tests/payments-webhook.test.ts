import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyWebhook } from "@/lib/payments/webhook";

const secret = "webhook-test-secret";
const now = 1794045600000;
const body = { type: "payment", data: { id: "12345" } };
function request(
  options: {
    ts?: string;
    id?: string;
    signature?: string;
    requestId?: string;
    urlId?: string;
  } = {},
) {
  const ts = options.ts ?? String(now / 1000);
  const id = options.id ?? "12345";
  const requestId = options.requestId ?? "request-123";
  const digest = createHmac("sha256", secret)
    .update(`id:${id};request-id:${requestId};ts:${ts};`)
    .digest("hex");
  return new Request(
    `https://campaign.example/api/webhooks/mercadopago?data.id=${options.urlId ?? id}`,
    {
      method: "POST",
      headers: {
        "x-request-id": requestId,
        "x-signature": options.signature ?? `ts=${ts},v1=${digest}`,
      },
    },
  );
}
describe("assinatura oficial Mercado Pago", () => {
  it("aceita assinatura válida com timestamp em segundos", () =>
    expect(verifyWebhook(request(), body, secret, now)).toBe("12345"));
  it("aceita timestamp em milissegundos preservando HMAC original", () =>
    expect(verifyWebhook(request({ ts: String(now) }), body, secret, now)).toBe(
      "12345",
    ));
  it("duplicada válida continua autenticada para aplicação atômica idempotente", () => {
    expect(verifyWebhook(request(), body, secret, now)).toBe("12345");
    expect(verifyWebhook(request(), body, secret, now)).toBe("12345");
  });
  it("rejeita assinatura inválida e corpo divergente", () => {
    expect(() =>
      verifyWebhook(
        request({ signature: `ts=${now / 1000},v1=${"a".repeat(64)}` }),
        body,
        secret,
        now,
      ),
    ).toThrow();
    expect(() =>
      verifyWebhook(
        request(),
        { type: "payment", data: { id: "999" } },
        secret,
        now,
      ),
    ).toThrow();
  });
  it("rejeita identificador extra na query", () =>
    expect(() =>
      verifyWebhook(request({ urlId: "12345&data.id=999" }), body, secret, now),
    ).toThrow());
  it("rejeita notificações antigas ou futuras além da tolerância", () => {
    expect(() =>
      verifyWebhook(
        request({ ts: String(now / 1000 - 901) }),
        body,
        secret,
        now,
      ),
    ).toThrow();
    expect(() =>
      verifyWebhook(
        request({ ts: String(now / 1000 + 901) }),
        body,
        secret,
        now,
      ),
    ).toThrow();
  });
  it("não aceita apenas ID não assinado no corpo", () =>
    expect(() =>
      verifyWebhook(
        new Request("https://campaign.example/api/webhooks/mercadopago"),
        body,
        secret,
        now,
      ),
    ).toThrow());
  it("rejeita ausência de x-request-id e timestamps duplicados", () => {
    expect(() =>
      verifyWebhook(request({ requestId: "" }), body, secret, now),
    ).toThrow();
    expect(() =>
      verifyWebhook(
        request({
          signature: `ts=${now / 1000},ts=${now / 1000},v1=${"b".repeat(64)}`,
        }),
        body,
        secret,
        now,
      ),
    ).toThrow();
  });
});

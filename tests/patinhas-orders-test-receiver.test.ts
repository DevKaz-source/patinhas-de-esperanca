import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createReceiver } from "../supabase/functions/patinhas-orders-test/receiver";

const secret = "fixture-sandbox-secret-not-live";
const ts = "1796946300";
const real = "ORDTST01KS5AJ6HTK2HRQ3XJ3C2JCKP9";
const fake = "ORDTST00000000000000000000000000";
function request(id = real, opts: { badMac?: boolean; live?: boolean; mismatch?: boolean; duplicate?: boolean; old?: boolean } = {}) {
  const rid = "test-request";
  const stamp = opts.old ? "1796940000" : ts;
  const mac = createHmac("sha256", opts.badMac ? "wrong" : secret)
    .update(`id:${id.toLowerCase()};request-id:${rid};ts:${stamp};`).digest("hex");
  return new Request(`https://receiver.example/?data.id=${id}${opts.duplicate ? "&data.id="+id : ""}`, {
    method: "POST",
    headers: { "x-request-id": rid, "x-signature": `ts=${stamp},v1=${mac}` },
    body: JSON.stringify({ type: "order", data: { id: opts.mismatch ? fake : id }, live_mode: opts.live ?? false }),
  });
}
describe("receptor isolado de notificações de teste", () => {
  const now = () => Number(ts) * 1000;
  it("aceita Order de teste assinada e encaminha só o ID", async () => {
    const enqueue = vi.fn().mockResolvedValue(undefined);
    const response = await createReceiver(() => secret, enqueue, now)(request());
    expect(response.status).toBe(200);
    expect(enqueue).toHaveBeenCalledWith(real);
  });
  it("aceita simulação assinada sem gravar uma ordem fictícia", async () => {
    const enqueue = vi.fn();
    expect(await (await createReceiver(() => secret, enqueue, now)(request(fake))).json()).toEqual({ received: true, simulated: true });
    expect(enqueue).not.toHaveBeenCalled();
  });
  it("falha fechado sem segredo", async () => {
    const enqueue = vi.fn();
    expect((await createReceiver(() => undefined, enqueue, now)(request())).status).toBe(503);
    expect(enqueue).not.toHaveBeenCalled();
  });
  it.each([{ badMac: true }, { duplicate: true }, { old: true }, { mismatch: true }, { live: true }])(
    "bloqueia notificação inesperada %j",
    async (opts) => {
      const enqueue = vi.fn();
      expect((await createReceiver(() => secret, enqueue, now)(request(real, opts))).status).toBeGreaterThanOrEqual(400);
      expect(enqueue).not.toHaveBeenCalled();
    },
  );
});

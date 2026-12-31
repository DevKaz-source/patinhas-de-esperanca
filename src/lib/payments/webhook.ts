import { WebhookSignatureValidator } from "mercadopago";
import { orderIdPattern, paymentIdPattern } from "./provider-ids";
import { PaymentError } from "./domain";

export function verifyWebhook(
  request: Request,
  body: unknown,
  secret: string,
  now = Date.now(),
) {
  const url = new URL(request.url);
  const ids = url.searchParams.getAll("data.id");
  const bodyRecord =
    body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const data =
    bodyRecord.data && typeof bodyRecord.data === "object"
      ? (bodyRecord.data as Record<string, unknown>)
      : {};
  const dataId = ids[0];
  const requestId = request.headers.get("x-request-id");
  const signature = request.headers.get("x-signature");
  // The signed identifier comes from the URL, never from an unsigned body alone.
  if (
    ids.length !== 1 ||
    !dataId ||
    !paymentIdPattern.test(dataId) ||
    !requestId ||
    requestId.length > 200 ||
    !signature ||
    signature.length > 400 ||
    String(data.id) !== dataId
  )
    throw new PaymentError(401, "Notificação inválida.", "invalid_webhook");
  const parts = signature.split(",").map((part) => part.trim());
  const timestamps = parts.filter((part) => part.startsWith("ts="));
  const hashes = parts.filter((part) => part.startsWith("v1="));
  if (
    timestamps.length !== 1 ||
    hashes.length !== 1 ||
    !/^v1=[a-fA-F0-9]{64}$/.test(hashes[0])
  )
    throw new PaymentError(401, "Assinatura inválida.", "invalid_webhook");
  const timestamp = timestamps[0].slice(3);
  // Provider documentation has examples in both seconds and milliseconds. Preserve original ts for HMAC.
  if (!/^\d{10}(\d{3})?$/.test(timestamp))
    throw new PaymentError(401, "Assinatura inválida.", "invalid_webhook");
  const timestampMs = Number(timestamp) * (timestamp.length === 10 ? 1000 : 1);
  if (Math.abs(now - timestampMs) > 15 * 60_000)
    throw new PaymentError(401, "Notificação expirada.", "stale_webhook");
  try {
    WebhookSignatureValidator.validate({
      xSignature: signature,
      xRequestId: requestId,
      dataId,
      secret,
    });
  } catch {
    throw new PaymentError(401, "Assinatura inválida.", "invalid_webhook");
  }
  const topic = bodyRecord.type ?? url.searchParams.get("type");
  if (topic === "order" || topic === "orders_v2")
    return orderIdPattern.test(dataId) ? dataId : null;
  if (topic !== "payment" || orderIdPattern.test(dataId)) return null;
  return dataId;
}

import { ZodError } from "zod";
import { PaymentError } from "./domain";
import { safeError } from "@/lib/security";

export async function readPaymentJson(request: Request) {
  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/json")
  )
    throw new PaymentError(415, "Envie JSON válido.", "content_type");
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > 12_000)
    throw new PaymentError(413, "Solicitação muito grande.", "body_size");
  const reader = request.body?.getReader();
  if (!reader) throw new PaymentError(400, "Solicitação vazia.", "empty_body");
  let size = 0;
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 12_000) {
      await reader.cancel();
      throw new PaymentError(413, "Solicitação muito grande.", "body_size");
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new PaymentError(400, "JSON inválido.", "invalid_json");
  }
}
export function paymentJson(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store, private", Pragma: "no-cache" },
  });
}
export function paymentFailure(error: unknown) {
  if (error instanceof PaymentError)
    return paymentJson(
      { error: error.message, code: error.code },
      error.status,
    );
  if (error instanceof ZodError)
    return paymentJson(
      {
        error: "Confira o valor, os dados e as autorizações informadas.",
        code: "invalid_input",
        fields: error.issues.map((issue) => issue.path.join(".")),
      },
      400,
    );
  return safeError(error);
}

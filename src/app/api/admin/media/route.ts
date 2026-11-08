import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createServiceSupabase } from "@/lib/supabase/service";
import {
  AppError,
  assertSameOrigin,
  rateLimit,
  safeError,
} from "@/lib/security";
import { prepareUpload } from "@/lib/admin/uploads";
import { removeSchema } from "@/lib/admin/validation";
export const runtime = "nodejs";

async function boundedForm(request: Request) {
  const limit = 4 * 1024 * 1024 + 128 * 1024;
  if (Number(request.headers.get("content-length") ?? 0) > limit)
    throw new AppError(413, "O arquivo deve ter no máximo 4 MB.");
  const reader = request.body?.getReader();
  if (!reader) throw new AppError(400, "Envie um arquivo.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel();
      throw new AppError(413, "O arquivo deve ter no máximo 4 MB.");
    }
    chunks.push(value);
  }
  return new Request(request.url, {
    method: "POST",
    headers: { "content-type": request.headers.get("content-type") ?? "" },
    body: Buffer.concat(chunks),
  }).formData();
}
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { supabase, user } = await requireAdmin();
    await rateLimit(`upload:${user.id}`, 30, 3600);
    const form = await boundedForm(request);
    const campaignId = z.string().uuid().parse(form.get("campaign_id"));
    const requestedPurpose = z
      .enum(["gallery", "document"])
      .parse(form.get("purpose") ?? "gallery");
    const file = form.get("file");
    if (!(file instanceof File))
      throw new AppError(400, "Selecione um arquivo.");
    const { data: campaign } = await supabase
      .from("campaigns")
      .select("id")
      .eq("id", campaignId)
      .maybeSingle();
    if (!campaign) throw new AppError(404, "Campanha não encontrada.");
    let prepared;
    try {
      prepared = await prepareUpload(
        new Uint8Array(await file.arrayBuffer()),
        file.type,
      );
    } catch (error) {
      throw new AppError(
        400,
        error instanceof Error ? error.message : "Arquivo inválido.",
      );
    }
    const service = createServiceSupabase();
    const id = crypto.randomUUID();
    const path = `${campaignId}/${id}.${prepared.extension}`;
    const { error: uploadError } = await service.storage
      .from("campaign-media")
      .upload(path, prepared.bytes, {
        contentType: prepared.mime,
        cacheControl: "300",
        upsert: false,
      });
    if (uploadError)
      throw new AppError(
        502,
        "Não foi possível armazenar o arquivo. Tente novamente.",
      );
    const { data: latest } = await supabase
      .from("campaign_media")
      .select("sort_order")
      .eq("campaign_id", campaignId)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { error } = await supabase.from("campaign_media").insert({
      id,
      campaign_id: campaignId,
      storage_path: path,
      kind: prepared.kind,
      purpose: prepared.kind === "document" ? "document" : requestedPurpose,
      caption: "",
      alt: "",
      sort_order: (latest?.sort_order ?? -1) + 1,
      is_public: false,
      authorized: false,
      redacted: false,
    });
    if (error) {
      await service.storage.from("campaign-media").remove([path]);
      throw new AppError(500, "Não foi possível registrar o arquivo.");
    }
    return Response.json(
      { ok: true, id, kind: prepared.kind },
      { status: 201 },
    );
  } catch (error) {
    return safeError(error);
  }
}
export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const { supabase, user } = await requireAdmin();
    await rateLimit(`media-delete:${user.id}`, 30, 60);
    const { id } = removeSchema.parse(await request.json());
    const { data: media } = await supabase
      .from("campaign_media")
      .select("storage_path,is_cover,campaign_id")
      .eq("id", id)
      .maybeSingle();
    if (!media) throw new AppError(404, "Arquivo não encontrado.");
    if (media.is_cover)
      throw new AppError(
        400,
        "Escolha outra capa antes de remover esta fotografia.",
      );
    const { error } = await supabase
      .from("campaign_media")
      .delete()
      .eq("id", id);
    if (error)
      throw new AppError(
        400,
        "Remova os vínculos deste arquivo em despesas e atualizações antes de excluir.",
      );
    const service = createServiceSupabase();
    const { error: storageError } = await service.storage
      .from("campaign-media")
      .remove([media.storage_path]);
    if (storageError)
      console.warn("media_orphan_cleanup_required", { media_id: id });
    return Response.json({ ok: true });
  } catch (error) {
    return safeError(error);
  }
}

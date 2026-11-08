import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import {
  AppError,
  assertSameOrigin,
  rateLimit,
  safeError,
} from "@/lib/security";
import {
  campaignSchema,
  updateSchema,
  expenseSchema,
  mediaSchema,
  removeSchema,
} from "@/lib/admin/validation";
type Context = { params: Promise<{ resource: string }> };
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const { supabase, user } = await requireAdmin();
    await rateLimit(`admin-content:${user.id}`, 90, 60);
    const { resource } = await context.params;
    const body = await request.json();
    if (resource === "campaign") {
      const { id, ...values } = campaignSchema.parse(body);
      const { error } = await supabase
        .from("campaigns")
        .update(values)
        .eq("id", id)
        .select("id")
        .single();
      if (error)
        throw new AppError(
          400,
          "Não foi possível salvar. Para publicar, complete os dados, custos, políticas e a foto de capa autorizada.",
        );
    } else if (resource === "updates") {
      const input = updateSchema.parse(body);
      if (input.media_id) {
        const { data } = await supabase
          .from("campaign_media")
          .select("id,is_public,authorized")
          .eq("id", input.media_id)
          .eq("campaign_id", input.campaign_id)
          .eq("kind", "image")
          .eq("purpose", "gallery")
          .maybeSingle();
        if (!data)
          throw new AppError(
            400,
            "Escolha uma foto da galeria desta campanha.",
          );
        if (input.published_at && (!data.is_public || !data.authorized))
          throw new AppError(
            400,
            "Publique e autorize a fotografia antes de publicar a atualização.",
          );
      }
      const { error } = await supabase.from("campaign_updates").upsert(input);
      if (error) throw error;
    } else if (resource === "expenses") {
      const { document_ids, ...input } = expenseSchema.parse(body);
      if (document_ids.length) {
        const { data } = await supabase
          .from("campaign_media")
          .select("id,authorized,is_public,redacted")
          .eq("campaign_id", input.campaign_id)
          .eq("purpose", "document")
          .in("id", document_ids);
        if (data?.length !== new Set(document_ids).size)
          throw new AppError(
            400,
            "Escolha arquivos classificados como documentos ou comprovantes.",
          );
        if (
          input.is_public &&
          data.some(
            (media) => !media.authorized || !media.is_public || !media.redacted,
          )
        )
          throw new AppError(
            400,
            "Para publicar, todos os comprovantes precisam estar autorizados, públicos e com dados pessoais ocultados.",
          );
      }
      const { data, error } = await supabase.rpc(
        "save_expense_with_documents",
        { p_expense: input, p_media_ids: document_ids },
      );
      if (error)
        throw new AppError(
          400,
          "Não foi possível salvar a despesa e os comprovantes.",
        );
      if (!data) throw new AppError(500, "A despesa não foi registrada.");
    } else if (resource === "media") {
      const { id, ...input } = mediaSchema.parse(body);
      const { data: current } = await supabase
        .from("campaign_media")
        .select("kind")
        .eq("id", id)
        .maybeSingle();
      if (!current) throw new AppError(404, "Arquivo não encontrado.");
      if (current.kind === "document" && input.purpose !== "document")
        throw new AppError(
          400,
          "PDFs devem permanecer classificados como documentos.",
        );
      if (current.kind === "document" && input.is_public && !input.redacted)
        throw new AppError(
          400,
          "Confirme a remoção dos dados pessoais antes da publicação.",
        );
      if (current.kind === "image" && input.is_public && !input.alt)
        throw new AppError(
          400,
          "Escreva uma descrição acessível para a imagem.",
        );
      const { error } = await supabase
        .from("campaign_media")
        .update(input)
        .eq("id", id);
      if (error) throw error;
    } else if (resource === "cover") {
      const input = z
        .object({ campaign_id: z.string().uuid(), media_id: z.string().uuid() })
        .strict()
        .parse(body);
      const { error } = await supabase.rpc("set_campaign_cover", {
        p_campaign_id: input.campaign_id,
        p_media_id: input.media_id,
      });
      if (error)
        throw new AppError(
          400,
          "A capa deve ser uma fotografia autorizada e publicada.",
        );
    } else if (resource === "order") {
      const input = z
        .object({
          campaign_id: z.string().uuid(),
          media_ids: z.array(z.string().uuid()).max(500),
        })
        .strict()
        .parse(body);
      const { error } = await supabase.rpc("reorder_campaign_media", {
        p_campaign_id: input.campaign_id,
        p_media_ids: input.media_ids,
      });
      if (error) throw error;
    } else throw new AppError(404, "Recurso não encontrado.");
    return Response.json({ ok: true });
  } catch (error) {
    return safeError(error);
  }
}
export async function DELETE(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const { supabase, user } = await requireAdmin();
    await rateLimit(`admin-delete:${user.id}`, 30, 60);
    const { resource } = await context.params;
    const { id } = removeSchema.parse(await request.json());
    const table =
      resource === "updates"
        ? "campaign_updates"
        : resource === "expenses"
          ? "expenses"
          : null;
    if (!table)
      throw new AppError(
        400,
        "Este recurso não pode ser excluído por esta rota.",
      );
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) throw error;
    return Response.json({ ok: true });
  } catch (error) {
    return safeError(error);
  }
}

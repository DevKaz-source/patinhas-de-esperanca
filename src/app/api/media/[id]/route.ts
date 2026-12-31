import { z } from "zod";
import { createServiceSupabase } from "@/lib/supabase/service";
import { getAdmin } from "@/lib/auth";
import { AppError, safeError } from "@/lib/security";
export const runtime = "nodejs";
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const id = z
      .string()
      .uuid()
      .parse((await context.params).id);
    const service = createServiceSupabase();
    const published = await service
      .rpc("published_media_download", { p_id: id })
      .maybeSingle<{ storage_path: string; kind: string; purpose: string }>();
    if (published.error)
      throw new AppError(502, "Arquivo temporariamente indisponível.");
    let media = published.data;
    if (!media) {
      const admin = await getAdmin();
      if (admin) {
        const result = await admin.supabase
          .from("campaign_media")
          .select("storage_path,kind,purpose")
          .eq("id", id)
          .maybeSingle();
        media = result.data;
      }
    }
    if (!media) throw new AppError(404, "Arquivo indisponível.");
    const { data, error } = await service.storage
      .from("campaign-media")
      .createSignedUrl(
        media.storage_path,
        60,
        media.purpose === "document"
          ? {
              download: `documento-campanha.${media.kind === "document" ? "pdf" : "webp"}`,
            }
          : undefined,
      );
    if (error || !data)
      throw new AppError(502, "Arquivo temporariamente indisponível.");
    return new Response(null, {
      status: 307,
      headers: {
        Location: data.signedUrl,
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return safeError(error);
  }
}

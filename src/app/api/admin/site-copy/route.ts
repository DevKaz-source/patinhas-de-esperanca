import { requireAdmin } from "@/lib/auth";
import {
  assertSameOrigin,
  rateLimit,
  safeError,
  AppError,
} from "@/lib/security";
import { pageCopySchema } from "@/lib/site-copy";
export async function GET() {
  try {
    const { supabase } = await requireAdmin("owner");
    const { data, error } = await supabase
      .from("site_settings")
      .select("value")
      .eq("key", "public_copy")
      .maybeSingle();
    if (error) throw error;
    return Response.json(data?.value ?? {}, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return safeError(error);
  }
}
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { supabase, user } = await requireAdmin("owner");
    await rateLimit(`site-copy:${user.id}`, 30, 60);
    const values = pageCopySchema.parse(await request.json());
    const { error } = await supabase
      .from("site_settings")
      .upsert({ key: "public_copy", value: values });
    if (error) throw new AppError(500, "Não foi possível salvar os textos.");
    return Response.json({ ok: true });
  } catch (error) {
    return safeError(error);
  }
}

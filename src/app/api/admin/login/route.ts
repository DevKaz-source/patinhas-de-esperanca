import { createServerSupabase } from "@/lib/supabase/server";
import {
  assertSameOrigin,
  rateLimit,
  clientIp,
  safeError,
  AppError,
} from "@/lib/security";
import { loginSchema } from "@/lib/admin/validation";
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await rateLimit(`login:${clientIp(request)}`, 8, 900);
    const input = loginSchema.parse(await request.json());
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.auth.signInWithPassword(input);
    if (error || !data.user)
      throw new AppError(401, "E-mail ou senha inválidos.");
    const { data: admin } = await supabase
      .from("admin_users")
      .select("active")
      .eq("user_id", data.user.id)
      .eq("active", true)
      .maybeSingle();
    if (!admin) {
      await supabase.auth.signOut();
      throw new AppError(403, "Esta conta não tem acesso administrativo.");
    }
    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return safeError(error);
  }
}

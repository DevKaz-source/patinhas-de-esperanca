import { createServerSupabase } from "@/lib/supabase/server";
import { assertSameOrigin, safeError } from "@/lib/security";
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const client = await createServerSupabase();
    await client.auth.signOut({ scope: "local" });
    return Response.json({ ok: true });
  } catch (error) {
    return safeError(error);
  }
}

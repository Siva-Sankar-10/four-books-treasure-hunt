import { createClient } from "npm:@supabase/supabase-js@2";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const url = Deno.env.get("SUPABASE_URL")!;
const publishable = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!;
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
function reply(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });
}
async function requireMaster(req: Request) {
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) throw new Error("Login required");
  const auth = createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await auth.auth.getUser(jwt);
  if (error || !data.user) throw new Error("Invalid login");
  const { data: admin, error: adminError } = await db.from("hunt_admins").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (adminError) throw adminError;
  if (!admin) throw new Error("Master access required");
  return data.user;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    await requireMaster(req);
    const body = await req.json();
    const stage_no = Number(body?.stage_no);
    const book_title = typeof body?.book_title === "string" ? body.book_title.trim() : "";
    const riddle = typeof body?.riddle === "string" ? body.riddle.trim() : "";
    const hint = typeof body?.hint === "string" ? body.hint.trim() : "";
    if (![1,2,3].includes(stage_no)) return reply({ error: "Invalid chapter number" }, 400);
    if (!book_title || book_title.length > 100) return reply({ error: "Book title is required (maximum 100 characters)." }, 400);
    if (riddle.length > 5000 || hint.length > 2000) return reply({ error: "Riddle or hint is too long." }, 400);
    const { error } = await db.from("hunt_stages").update({
      book_title, riddle, hint, updated_at: new Date().toISOString(),
    }).eq("stage_no", stage_no);
    if (error) throw error;
    return reply({ status: "success", stage_no });
  } catch (e) { return reply({ error: e instanceof Error ? e.message : "Save failed" }, 400); }
});

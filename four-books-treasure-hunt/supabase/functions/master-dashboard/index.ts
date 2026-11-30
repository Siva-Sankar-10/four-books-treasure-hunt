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
    const [stages, progress, tokens] = await Promise.all([
      db.from("hunt_stages").select("stage_no,book_title,riddle,hint,duration_seconds,hint_after_seconds").order("stage_no"),
      db.from("hunt_stage_progress").select("stage_no,started_at,deadline_at,completed_at").order("stage_no"),
      db.from("hunt_qr_tokens").select("stage_no,created_at,first_scanned_at,revoked_at").order("created_at", { ascending: false }).limit(30),
    ]);
    if (stages.error) throw stages.error;
    if (progress.error) throw progress.error;
    if (tokens.error) throw tokens.error;
    return reply({ stages: stages.data, progress: progress.data, qr_tokens: tokens.data });
  } catch (e) { return reply({ error: e instanceof Error ? e.message : "Dashboard failed" }, 400); }
});

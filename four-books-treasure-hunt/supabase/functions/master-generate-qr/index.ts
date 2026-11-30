import { createClient } from "npm:@supabase/supabase-js@2";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}
function makeToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join("");
}
const url = Deno.env.get("SUPABASE_URL")!;
const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!jwt || !publishableKey) return json({ error: "Login required" }, 401);
    const auth = createClient(url, publishableKey, { global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: authError } = await auth.auth.getUser(jwt);
    if (authError || !userData.user) return json({ error: "Invalid login" }, 401);
    const { data: admin, error: adminError } = await db.from("hunt_admins").select("user_id").eq("user_id", userData.user.id).maybeSingle();
    if (adminError) throw adminError;
    if (!admin) return json({ error: "Master access required" }, 403);
    const { error: revokeError } = await db.from("hunt_qr_tokens").update({ revoked_at: new Date().toISOString() }).eq("stage_no", 1).is("first_scanned_at", null).is("revoked_at", null);
    if (revokeError) throw revokeError;
    const token = makeToken();
    const { error } = await db.from("hunt_qr_tokens").insert({ stage_no: 1, token_hash: await sha256(token) });
    if (error) throw error;
    return json({ status: "success", stage_no: 1, token });
  } catch (error) {
    console.error("master-generate-qr:", error);
    return json({ error: "Unable to generate the initial QR." }, 500);
  }
});

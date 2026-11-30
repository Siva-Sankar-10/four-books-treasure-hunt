import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

async function hash(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const { token } = await req.json();
    if (typeof token !== "string" || token.length < 32 || token.length > 200) {
      return Response.json({ error: "Invalid QR token" }, { status: 400, headers: cors });
    }

    const { data, error } = await db.rpc("start_hunt_stage", {
      p_token_hash: await hash(token),
    });

    if (error) throw error;

    return Response.json(data, { headers: cors });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "QR scan failed" },
      { status: 400, headers: cors },
    );
  }
});
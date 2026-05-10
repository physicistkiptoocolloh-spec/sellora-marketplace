import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.104.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

function decodeJwt(token: string) {
  const parts = token.split(".");
  const payload = JSON.parse(atob(parts[1]));
  return payload;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const token = req.headers.get("Authorization")?.split(" ")[1];

    if (!token) {
      return new Response(
        JSON.stringify({ error: "No authorization token" }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const decoded = decodeJwt(token);
    const userId = decoded.sub;

    const { blockedUserId, action } = await req.json();

    if (!blockedUserId || !["block", "unblock"].includes(action)) {
      return new Response(
        JSON.stringify({
          error: "blockedUserId and valid action (block/unblock) are required",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? ""
    );

    const profileResult = await supabase
      .from("profiles")
      .select("blocked_users")
      .eq("user_id", userId)
      .single();

    if (profileResult.error) {
      throw profileResult.error;
    }

    let blockedUsers = profileResult.data?.blocked_users || [];

    if (action === "block") {
      if (!blockedUsers.includes(blockedUserId)) {
        blockedUsers = [...blockedUsers, blockedUserId];
      }
    } else if (action === "unblock") {
      blockedUsers = blockedUsers.filter((id) => id !== blockedUserId);
    }

    const { data, error } = await supabase
      .from("profiles")
      .update({ blocked_users: blockedUsers })
      .eq("user_id", userId)
      .select();

    if (error) {
      return new Response(JSON.stringify({ error: error.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

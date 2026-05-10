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

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    // Check if user is admin
    const rolesResult = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);

    const isAdmin = rolesResult.data?.some((r) => r.role === "admin");

    if (!isAdmin) {
      return new Response(
        JSON.stringify({ error: "Unauthorized: Admin role required" }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const { kycSubmissionId, status, reviewNotes } = await req.json();

    if (
      !kycSubmissionId ||
      !["approved", "rejected"].includes(status)
    ) {
      return new Response(
        JSON.stringify({
          error: "kycSubmissionId and valid status (approved/rejected) are required",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const { data, error } = await supabase
      .from("kyc_submissions")
      .update({
        status,
        review_notes: reviewNotes,
        reviewed_by: userId,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", kycSubmissionId)
      .select();

    if (error) {
      return new Response(JSON.stringify({ error: error.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (status === "approved") {
      const kycData = data?.[0];
      if (kycData?.user_id) {
        await supabase
          .from("profiles")
          .update({ verified: true })
          .eq("user_id", kycData.user_id);
      }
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

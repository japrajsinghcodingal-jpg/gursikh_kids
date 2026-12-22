/**
 * GurSikh Kids — Seva Buddy AI Cloudflare Worker
 *
 * Deploy this file as a Cloudflare Worker.
 * Add GROQ_API_KEY as a Worker secret in Cloudflare; never put the key in GitHub.
 */
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json; charset=utf-8"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    if (request.method !== "POST") {
      return json({ error: "Seva Buddy AI is ready for POST requests." }, 405);
    }
    if (!env.GROQ_API_KEY) {
      return json({ error: "The AI service has not been configured yet. Add the GROQ_API_KEY secret to this Worker." }, 503);
    }

    try {
      const body = await request.json();
      if (!Array.isArray(body.messages) || body.messages.length === 0) {
        return json({ error: "Please send a message so Seva Buddy can help." }, 400);
      }
      const messages = body.messages
        .filter(m => m && ["system", "user", "assistant"].includes(m.role) && typeof m.content === "string")
        .slice(-13);
      if (!messages.some(m => m.role === "user")) {
        return json({ error: "A user question is required." }, 400);
      }

      const upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${env.GROQ_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: env.GROQ_MODEL || "llama-3.3-70b-versatile",
          messages,
          temperature: 0.4,
          max_tokens: 800
        })
      });

      const result = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        const detail = result?.error?.message || `AI provider returned HTTP ${upstream.status}.`;
        return json({ error: detail }, upstream.status === 429 ? 429 : 502);
      }
      const reply = result?.choices?.[0]?.message?.content;
      if (typeof reply !== "string" || !reply.trim()) {
        return json({ error: "The AI provider returned an empty answer. Please try again." }, 502);
      }
      return json({ reply: reply.trim() });
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Unexpected AI service error." }, 500);
    }
  }
};

// Vertex Track — sincroniza gastos do Meta Ads a cada poucos minutos (chamado pelo pg_cron).
// Faz o mesmo que syncInsights (api/_lib/meta-sync.js), para hoje e ontem, em todos os projetos.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const GRAPH = Deno.env.get("META_GRAPH_VERSION") || "v23.0";
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const h = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json" };
const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);

Deno.serve(async (req) => {
  // a chave fica no Vault do Supabase (secret "vt_sync_key"); só o pg_cron a conhece
  const k = await fetch(`${SB_URL}/rest/v1/rpc/vt_sync_key`, { method: "POST", headers: h, body: "{}" }).then((r) => r.json()).catch(() => null);
  if (!k || typeof k !== "string" || req.headers.get("x-sync-key") !== k) return new Response("unauthorized", { status: 401 });
  const until = day(new Date()), since = day(new Date(Date.now() - 864e5));
  const accRes = await fetch(`${SB_URL}/rest/v1/ad_accounts?platform=eq.meta&select=project_id,account_id,access_token`, { headers: h });
  const accounts = await accRes.json();
  const out: unknown[] = [];
  for (const a of accounts || []) {
    let url: string | null = `https://graph.facebook.com/${GRAPH}/act_${a.account_id}/insights?` + new URLSearchParams({
      level: "ad", time_increment: "1", limit: "500",
      time_range: JSON.stringify({ since, until }),
      fields: "campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,spend,impressions,clicks,inline_link_clicks,actions",
      access_token: a.access_token,
    });
    let rows = 0;
    try {
      while (url) {
        const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error?.message || `meta_${r.status}`);
        const now = new Date().toISOString();
        const body = (j.data || []).map((t: any) => ({
          project_id: a.project_id, account_id: a.account_id, date: t.date_start,
          campaign_id: t.campaign_id, campaign_name: t.campaign_name,
          adset_id: t.adset_id, adset_name: t.adset_name, ad_id: t.ad_id, ad_name: t.ad_name,
          spend: Number(t.spend || 0), impressions: Number(t.impressions || 0), clicks: Number(t.clicks || 0),
          link_clicks: Number(t.inline_link_clicks || 0),
          landing_views: Number(((t.actions || []).find((g: any) => g.action_type === "landing_page_view") || {}).value || 0),
          updated_at: now,
        }));
        if (body.length) {
          const w = await fetch(`${SB_URL}/rest/v1/ad_insights?on_conflict=project_id,ad_id,date`, {
            method: "POST", headers: { ...h, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(body),
          });
          if (!w.ok) throw new Error(`db_${w.status}: ${(await w.text()).slice(0, 200)}`);
        }
        rows += body.length;
        url = j.paging?.next || null;
      }
      out.push({ project: a.project_id, account: a.account_id, rows });
    } catch (e) {
      out.push({ project: a.project_id, account: a.account_id, error: String((e as Error).message).slice(0, 200) });
    }
  }
  return Response.json({ ok: true, since, until, out });
});

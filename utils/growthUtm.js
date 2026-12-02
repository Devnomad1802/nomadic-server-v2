// UTM link building + validation. Requires utm_source/medium/campaign; preserves
// existing valid query params; encodes correctly. Pure + testable.
export function buildUtmUrl({ url, source, medium, campaign, content, term }) {
  if (!url) throw new Error("Destination URL required");
  if (!source) throw new Error("utm_source required");
  if (!medium) throw new Error("utm_medium required");
  if (!campaign) throw new Error("utm_campaign required");
  let u;
  try { u = new URL(url); } catch { throw new Error("Invalid destination URL"); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Destination must be http(s)");
  const p = u.searchParams; // preserves existing params
  p.set("utm_source", source.trim());
  p.set("utm_medium", medium.trim());
  p.set("utm_campaign", campaign.trim());
  if (content && content.trim()) p.set("utm_content", content.trim());
  if (term && term.trim()) p.set("utm_term", term.trim());
  return u.toString();
}

export function validateCampaignInput(body = {}) {
  const errors = {};
  if (!body.name || !String(body.name).trim()) errors.name = "Campaign name (utm_campaign) is required";
  if (!body.utmSource || !String(body.utmSource).trim()) errors.utmSource = "utm_source is required";
  if (!body.utmMedium || !String(body.utmMedium).trim()) errors.utmMedium = "utm_medium is required";
  if (body.destinationUrl) {
    try { new URL(body.destinationUrl); } catch { errors.destinationUrl = "Invalid destination URL"; }
  } else errors.destinationUrl = "Destination URL is required";
  if (body.spend != null && (isNaN(Number(body.spend)) || Number(body.spend) < 0)) errors.spend = "Spend must be a non-negative number";
  return { valid: Object.keys(errors).length === 0, errors };
}

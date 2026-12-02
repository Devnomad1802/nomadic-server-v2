// Growth & Marketing admin API. EVERY endpoint is admin-protected server-side
// (isAdmin) — frontend route protection is not relied upon. Mounted at
// /api/admin/growth. Read endpoints return honest envelopes; write/action
// endpoints perform genuine protected operations (or honest pending states).
import { Router } from "express";
import { isAdmin } from "../middlewares/isAdmin.js";
import { catchAsync } from "../middlewares/index.js";
import {
  getOverview, getTraffic, getRealtime, getSearch, getSitemaps, inspectUrl,
  runPerformanceAudit, getConversions, listCampaigns, createCampaign, updateCampaign,
  buildTrackingUrl, getSeoIssues, runSeoAudit, getIntegrations, testIntegration, syncIntegration,
} from "../controllers/growth.js";

export const growthRoutes = Router();

growthRoutes.get("/overview", isAdmin, catchAsync(getOverview));
growthRoutes.get("/traffic", isAdmin, catchAsync(getTraffic));
growthRoutes.get("/traffic/realtime", isAdmin, catchAsync(getRealtime));
growthRoutes.get("/search", isAdmin, catchAsync(getSearch));
growthRoutes.get("/indexing/sitemaps", isAdmin, catchAsync(getSitemaps));
growthRoutes.post("/indexing/inspect", isAdmin, catchAsync(inspectUrl));
growthRoutes.post("/performance/audit", isAdmin, catchAsync(runPerformanceAudit));
growthRoutes.get("/conversions", isAdmin, catchAsync(getConversions));

growthRoutes.get("/campaigns", isAdmin, catchAsync(listCampaigns));
growthRoutes.post("/campaigns", isAdmin, catchAsync(createCampaign));
growthRoutes.patch("/campaigns/:id", isAdmin, catchAsync(updateCampaign));
growthRoutes.post("/campaigns/build-url", isAdmin, catchAsync(buildTrackingUrl));

growthRoutes.get("/seo-audit/issues", isAdmin, catchAsync(getSeoIssues));
growthRoutes.post("/seo-audit/run", isAdmin, catchAsync(runSeoAudit));

growthRoutes.get("/integrations", isAdmin, catchAsync(getIntegrations));
growthRoutes.post("/integrations/:provider/test", isAdmin, catchAsync(testIntegration));
growthRoutes.post("/integrations/:provider/sync", isAdmin, catchAsync(syncIntegration));

export default growthRoutes;

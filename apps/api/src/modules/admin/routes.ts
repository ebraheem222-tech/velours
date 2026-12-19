import { Router } from "express";
import type { Services } from "../../lib/context";
import { catalogAdminRoutes } from "./catalog";
import { contentRoutes } from "./content";
import { insightRoutes } from "./insights";
import { marketingRoutes } from "./marketing";
import { orderAdminRoutes } from "./orders";
import { staffRoutes } from "./staff";

export function adminRoutes(svc: Services) {
  const r = Router();
  r.use(staffRoutes(svc));
  r.use(insightRoutes(svc));
  r.use(orderAdminRoutes(svc));
  r.use(catalogAdminRoutes(svc));
  r.use(marketingRoutes(svc));
  r.use(contentRoutes(svc));
  return r;
}

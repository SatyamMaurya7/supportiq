import { prisma } from "@supportiq/db";
import { decrypt } from "../crypto";
import { LocalProvider } from "./local";
import { ShopifyProvider } from "./shopify";
import type { OrderProvider } from "./types";

export * from "./types";

export async function getProvider(orgId: string): Promise<OrderProvider | null> {
  const i = await prisma.orderIntegration.findUnique({ where: { orgId } });
  if (!i || !i.enabled) return null;
  if (i.provider === "LOCAL") return new LocalProvider(orgId);
  if (i.provider === "SHOPIFY" && i.shopDomain && i.tokenEnc) {
    try {
      return new ShopifyProvider(i.shopDomain, decrypt(i.tokenEnc));
    } catch (e) {
      console.error("order provider setup failed", e);
      return null;
    }
  }
  return null;
}
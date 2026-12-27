import { ProviderError, type OrderInfo, type OrderProvider } from "./types";
export const SHOP_RE = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
const version = () => process.env.SHOPIFY_API_VERSION ?? "2026-10";
type ShopifyOrder = {
  name?: string;
  email?: string | null;
  contact_email?: string | null;
  phone?: string | null;
  customer?: {
    phone?: string | null;
  } | null;
  shipping_address?: {
    phone?: string | null;
  } | null;
  cancelled_at?: string | null;
  financial_status?: string | null;
  fulfillment_status?: string | null;
  total_price?: string | null;
  currency?: string | null;
  line_items?: {
    title: string;
    quantity: number;
  }[];
  fulfillments?: {
    tracking_number?: string | null;
    tracking_company?: string | null;
    tracking_url?: string | null;
  }[];
};
export class ShopifyProvider implements OrderProvider {
  constructor(
    private shop: string,
    private token: string,
  ) {
    if (!SHOP_RE.test(shop)) throw new ProviderError("Invalid Shopify store domain");
  }
  private async get(path: string) {
    let res: Response;
    try {
      res = await fetch(`https://${this.shop}/admin/api/${version()}${path}`, {
        headers: { "X-Shopify-Access-Token": this.token },
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      throw new ProviderError("Shopify is not reachable right now");
    }
    if (res.status === 401 || res.status === 403) throw new ProviderError("Shopify rejected the access token");
    if (!res.ok) throw new ProviderError(`Shopify error (${res.status})`);
    return res.json();
  }
  async ping() {
    await this.get("/shop.json");
  }
  async findByNumber(orderNumber: string): Promise<OrderInfo | null> {
    const j = (await this.get(`/orders.json?name=${encodeURIComponent("#" + orderNumber)}&status=any&limit=1`)) as {
      orders?: ShopifyOrder[];
    };
    const o = j.orders?.[0];
    if (!o || String(o.name ?? "").replace(/\D/g, "") !== orderNumber) return null;
    const ful = [...(o.fulfillments ?? [])].reverse().find((x) => x.tracking_number);
    return {
      number: orderNumber,
      email: (o.email ?? o.contact_email ?? null)?.toLowerCase() ?? null,
      phone: o.phone ?? o.customer?.phone ?? o.shipping_address?.phone ?? null,
      cancelled: !!o.cancelled_at,
      paymentStatus: o.financial_status ?? "unknown",
      fulfillment:
        o.fulfillment_status === "fulfilled"
          ? "fulfilled"
          : o.fulfillment_status === "partial"
            ? "partial"
            : "unfulfilled",
      trackingNumber: ful?.tracking_number ?? null,
      carrier: ful?.tracking_company ?? null,
      trackingUrl: ful?.tracking_url ?? null,
      total: o.total_price ?? null,
      currency: o.currency ?? null,
      items: (o.line_items ?? []).map((i) => ({ title: i.title, qty: i.quantity })),
    };
  }
}

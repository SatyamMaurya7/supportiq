import { prisma } from "@supportiq/db";
import type { OrderInfo, OrderProvider } from "./types";
export class LocalProvider implements OrderProvider {
  constructor(private orgId: string) {}
  async ping() {
    await prisma.localOrder.count({ where: { orgId: this.orgId } });
  }
  async findByNumber(orderNumber: string): Promise<OrderInfo | null> {
    const o = await prisma.localOrder.findUnique({
      where: { orgId_orderNumber: { orgId: this.orgId, orderNumber } },
    });
    if (!o) return null;
    const f = o.fulfillment === "fulfilled" || o.fulfillment === "partial" ? o.fulfillment : "unfulfilled";
    return {
      number: o.orderNumber,
      email: o.email?.toLowerCase() ?? null,
      phone: o.phone,
      cancelled: o.cancelled,
      paymentStatus: o.paymentStatus,
      fulfillment: f,
      trackingNumber: o.trackingNumber,
      carrier: o.carrier,
      trackingUrl: o.trackingUrl,
      total: o.total,
      currency: o.currency,
      items: Array.isArray(o.items)
        ? (o.items as {
            title: string;
            qty: number;
          }[])
        : [],
    };
  }
}

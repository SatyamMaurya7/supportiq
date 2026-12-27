export class ProviderError extends Error {}
export type OrderInfo = {
  number: string;
  email: string | null;
  phone: string | null;
  cancelled: boolean;
  paymentStatus: string;
  fulfillment: "unfulfilled" | "partial" | "fulfilled";
  trackingNumber: string | null;
  carrier: string | null;
  trackingUrl: string | null;
  total: string | null;
  currency: string | null;
  items: {
    title: string;
    qty: number;
  }[];
};
export interface OrderProvider {
  ping(): Promise<void>;
  findByNumber(orderNumber: string): Promise<OrderInfo | null>;
}

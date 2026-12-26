import { getProvider, ProviderError, type OrderInfo } from "./orders";

export type OrderReply = {
  answer: string;
  needsHuman: boolean;
  sources: { documentId: string; title: string; score: number }[];
  reason: string;
};

const WHAT = /\b(order|parcel|package|shipment|awb|tracking)\b|ऑर्डर|पार्सल/i;
const ASK = /\b(where|status|track|kahan|kab|kidhar|aaya|arrived|reach|delayed|late|not (received|delivered))\b|कहाँ|कहां|स्टेटस/i;
const hasIntent = (t: string) => (WHAT.test(t) && ASK.test(t)) || /#\d{3,8}/.test(t);

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const PHONE_RE = /\+?\d[\d\s-]{8,14}\d/g;
const NUM_RE = /#?\b(\d{3,8})\b/g;

function extract(text: string) {
  const emails = text.match(EMAIL_RE);
  let rest = text.replace(EMAIL_RE, " ");
  const phones = rest.match(PHONE_RE);
  rest = rest.replace(PHONE_RE, " "); 
  const nums = [...rest.matchAll(NUM_RE)];
  return {
    email: emails?.at(-1)?.toLowerCase() ?? null,
    phone: phones?.at(-1) ?? null,
    number: nums.at(-1)?.[1] ?? null,
  };
}

const last10 = (p: string) => p.replace(/\D/g, "").slice(-10);

export function verifyOrder(order: OrderInfo, email: string | null, phone: string | null): boolean {
  if (email && order.email && email.toLowerCase() === order.email.toLowerCase()) return true;
  if (phone && order.phone && last10(phone).length === 10 && last10(phone) === last10(order.phone)) return true;
  return false;
}

function describe(o: OrderInfo): string {
  const state = o.cancelled
    ? "this order was cancelled."
    : o.fulfillment === "fulfilled"
      ? "shipped."
      : o.fulfillment === "partial"
        ? "partly shipped."
        : "not shipped yet, we are preparing it.";
  const lines = [`Order #${o.number}: ${state}`];
  if (!o.cancelled && o.trackingNumber) {
    lines.push(`Carrier: ${o.carrier ?? "-"}, tracking number: ${o.trackingNumber}`);
    if (o.trackingUrl) lines.push(`Track here: ${o.trackingUrl}`);
  }
  if (o.items.length) lines.push(`Items: ${o.items.map((i) => `${i.qty} x ${i.title}`).join(", ")}`);
  if (o.total) lines.push(`Total: ${o.currency ?? ""} ${o.total}`.trim());
  lines.push("Is there anything else I can help you with?");
  return lines.join("\n");
}

const reply = (answer: string, needsHuman = false, reason = "order_lookup"): OrderReply => ({
  answer,
  needsHuman,
  sources: [],
  reason,
});

const failures = new Map<string, number>();

/**
 * Order sawal ho aur company ka integration on ho to template se jawab. Warna null (RAG chalega).
 * customerTexts: is chat ke customer messages, purane se naye.
 */
export async function tryOrderReply(
  orgId: string,
  conversationId: string,
  customerTexts: string[]
): Promise<OrderReply | null> {
  const msgs = customerTexts.slice(-6);
  const last = msgs.at(-1);
  if (!last) return null;

  const now = extract(last);
  const lastIntent = hasIntent(last);
  if (!lastIntent && !now.email && !now.phone && !now.number) return null;
  if (!lastIntent && !msgs.slice(0, -1).some(hasIntent)) return null;

  const provider = await getProvider(orgId);
  if (!provider) return null;

  const all = extract(msgs.join("\n"));
  if (!all.number) return reply("Sure, I can check that. Please share your order number (for example #1001).");
  if (!all.email && !all.phone) {
    return reply("Thanks. For your security, please also share the email or phone number used for this order.");
  }

  let order: OrderInfo | null;
  try {
    order = await provider.findByNumber(all.number);
  } catch (e) {
    if (e instanceof ProviderError) {
      return reply("I can't fetch order details right now. A human agent will help you.", true, "order_provider_down");
    }
    throw e;
  }

  if (!order || !verifyOrder(order, all.email, all.phone)) {
    const n = (failures.get(conversationId) ?? 0) + 1;
    failures.set(conversationId, n);
    if (n >= 5) {
      return reply("I could not verify this order. Let me connect you with a human agent.", true, "order_verify_failed");
    }
    return reply(
      "I couldn't verify this order with the details you gave. Please check the order number and the email or phone used on the order, or ask for a human agent."
    );
  }

  failures.delete(conversationId);
  return reply(describe(order));
}
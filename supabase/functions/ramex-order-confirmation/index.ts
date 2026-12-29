import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]!));
const money = (value: unknown) => "KSh " + Number(value || 0).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const brevoKey = Deno.env.get("BREVO_API_KEY");
  const fromEmail = Deno.env.get("RAMEX_FROM_EMAIL");
  if (!url || !anonKey || !serviceKey || !brevoKey || !fromEmail) {
    return json({ error: "Email service is not fully configured." }, 503);
  }

  const authorization = req.headers.get("Authorization") || "";
  const customerClient = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: { user }, error: authError } = await customerClient.auth.getUser();
  if (authError || !user) return json({ error: "Please sign in to confirm this order." }, 401);

  let payload: { order_id?: string };
  try { payload = await req.json(); } catch { return json({ error: "Invalid request body." }, 400); }
  const orderId = String(payload.order_id || "");
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return json({ error: "A valid order ID is required." }, 400);

  const admin = createClient(url, serviceKey);
  const { data: order, error: orderError } = await admin.from("orders")
    .select("id,order_number,customer_id,recipient_name,phone,county,town,delivery_address,subtotal,delivery_fee,total_amount,payment_method,payment_status,order_status,created_at,fulfilment_method,pickup_station_id,discount_code,discount_amount,voucher_code,voucher_amount")
    .eq("id", orderId).maybeSingle();
  if (orderError || !order) return json({ error: "Order not found." }, 404);
  if (order.customer_id !== user.id) return json({ error: "You are not authorised to access this order." }, 403);

  const buyerEmail = user.email;
  if (!buyerEmail) return json({ error: "Your account does not have an email address." }, 422);

  const { data: existing } = await admin.from("order_email_notifications")
    .select("id,status").eq("order_id", orderId).eq("email_type", "placed").maybeSingle();
  if (existing?.status === "sent") return json({ ok: true, already_sent: true });

  const { data: items, error: itemsError } = await admin.from("order_items")
    .select("product_name,quantity,unit_price,line_total").eq("order_id", orderId).order("created_at", { ascending: true });
  if (itemsError || !items?.length) return json({ error: "Order items could not be loaded." }, 500);

  let pickup: { name: string; address: string; town: string; county: string } | null = null;
  if (order.fulfilment_method === "pickup" && order.pickup_station_id) {
    const { data } = await admin.from("pickup_stations").select("name,address,town,county")
      .eq("id", order.pickup_station_id).maybeSingle();
    pickup = data;
  }

  const { data: log, error: logError } = await admin.from("order_email_notifications")
    .upsert({
      order_id: orderId, email_type: "placed", recipient_email: buyerEmail,
      status: "pending", error_message: null,
    }, { onConflict: "order_id,email_type" }).select("id").single();
  if (logError || !log) return json({ error: "Could not create the email delivery record." }, 500);

  const orderNumber = String(order.order_number || order.id);
  const buyerName = String(order.recipient_name || user.user_metadata?.full_name || "Customer");
  const itemRows = items.map(item =>
    `<tr><td style="padding:10px 0;border-bottom:1px solid #e8edf4">${esc(item.product_name)} × ${Number(item.quantity)}</td><td style="padding:10px 0;border-bottom:1px solid #e8edf4;text-align:right">${money(item.line_total)}</td></tr>`
  ).join("");
  const fulfilment = order.fulfilment_method === "pickup" ? "Pickup" : "Delivery";
  const destination = order.fulfilment_method === "pickup"
    ? [pickup?.name || "RAMEX pickup station", pickup?.address, pickup?.town, pickup?.county].filter(Boolean).join(", ")
    : [order.delivery_address, order.town, order.county].filter(Boolean).join(", ");
  const paymentMethod = String(order.payment_method || "Not specified").replace(/_/g, " ");
  const paymentStatus = String(order.payment_status || "pending").replace(/_/g, " ");
  const paymentMessage = order.payment_status === "paid"
    ? "Payment has been recorded for this order."
    : order.payment_method === "cash_on_delivery"
      ? "Payment is due when your order is delivered."
      : order.payment_method === "mpesa"
        ? "Your M-Pesa payment request may appear on your phone. Follow the prompt to complete payment. Your order remains unpaid until payment is confirmed."
        : "Your order has been received. Complete the payment step if one is still pending.";
  const safeNumber = esc(orderNumber);
  const subject = `We received your RAMEX order ${orderNumber}`;
  const htmlContent = `<!doctype html><html><body style="margin:0;background:#f4f6fa;font-family:Arial,sans-serif;color:#172033">
    <div style="max-width:620px;margin:28px auto;background:#fff;border-radius:14px;overflow:hidden">
      <div style="background:#102b55;color:#fff;padding:26px 30px"><h1 style="margin:0;font-size:24px">RAMEX Online Shop</h1><p style="margin:8px 0 0;color:#dce7f7">Shop Smart. Live Better.</p></div>
      <div style="padding:28px 30px"><p>Hello ${esc(buyerName)},</p><h2 style="margin-bottom:8px">We've received your order!</h2>
      <p>Thank you for shopping with RAMEX. Your order has been recorded successfully.</p>
      <p style="background:#f2f5fa;padding:14px;border-radius:8px">Order number: <strong>${safeNumber}</strong><br>Placed: ${esc(new Date(order.created_at).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" }))}</p>
      <h3>Order summary</h3><table style="width:100%;border-collapse:collapse">${itemRows}</table>
      <table style="width:100%;margin-top:12px;border-collapse:collapse">
        <tr><td style="padding:6px 0">Subtotal</td><td style="text-align:right">${money(order.subtotal)}</td></tr>
        <tr><td style="padding:6px 0">Delivery fee</td><td style="text-align:right">${money(order.delivery_fee)}</td></tr>
        ${Number(order.discount_amount || 0) > 0 ? `<tr><td style="padding:6px 0">Promocode discount</td><td style="text-align:right">−${money(order.discount_amount)}</td></tr>` : ""}
        ${Number(order.voucher_amount || 0) > 0 ? `<tr><td style="padding:6px 0">Voucher discount</td><td style="text-align:right">−${money(order.voucher_amount)}</td></tr>` : ""}
        <tr><td style="padding:12px 0;border-top:1px solid #dce3ed"><strong>Total</strong></td><td style="padding:12px 0;border-top:1px solid #dce3ed;text-align:right"><strong>${money(order.total_amount)}</strong></td></tr>
      </table>
      <h3>${fulfilment} details</h3><p>${esc(destination || "Details will be confirmed by RAMEX.")}<br>Recipient: ${esc(buyerName)}<br>Phone: ${esc(order.phone)}</p>
      <h3>Payment</h3><p>Method: ${esc(paymentMethod)}<br>Status: ${esc(paymentStatus)}<br>${esc(paymentMessage)}</p>
      <p style="margin-top:28px">We'll email you as your order progresses. Thank you for choosing RAMEX.</p><p>Kind regards,<br><strong>RAMEX Online Shop</strong></p></div></div></body></html>`;

  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { accept: "application/json", "api-key": brevoKey, "content-type": "application/json" },
      body: JSON.stringify({
        sender: { name: "RAMEX Online Shop", email: fromEmail },
        to: [{ email: buyerEmail, name: buyerName }],
        subject, htmlContent, tags: ["ramex-order-placed"],
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const reason = String(result.message || "Brevo rejected the email.").slice(0, 500);
      await admin.from("order_email_notifications").update({ status: "failed", error_message: reason }).eq("id", log.id);
      return json({ error: reason }, 502);
    }
    await admin.from("order_email_notifications").update({
      status: "sent", provider_message_id: result.messageId || null,
      sent_at: new Date().toISOString(), error_message: null,
    }).eq("id", log.id);
    return json({ ok: true, recipient: buyerEmail, order_number: orderNumber });
  } catch (error) {
    await admin.from("order_email_notifications").update({
      status: "failed", error_message: String(error).slice(0, 500),
    }).eq("id", log.id);
    return json({ error: "Email service request failed." }, 502);
  }
});

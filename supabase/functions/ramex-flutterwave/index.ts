import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const flwSecret = Deno.env.get("FLW_SECRET_KEY");
  const webhookHash = Deno.env.get("FLW_WEBHOOK_SECRET_HASH");
  const adminHeaders = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
  };

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON body" }, 400); }

  const verifyTransaction = async (transactionId: string, expectedTxRef?: string) => {
    if (!flwSecret) throw new Error("Flutterwave is not configured. Add FLW_SECRET_KEY in Supabase secrets.");
    const response = await fetch(`https://api.flutterwave.com/v3/transactions/${encodeURIComponent(transactionId)}/verify`, {
      headers: { Authorization: `Bearer ${flwSecret}`, Accept: "application/json" },
    });
    const payload = await response.json();
    if (!response.ok || payload?.status !== "success" || !payload?.data) {
      throw new Error("Flutterwave could not verify this transaction.");
    }
    const tx = payload.data;
    if (expectedTxRef && tx.tx_ref !== expectedTxRef) throw new Error("Transaction reference does not match.");
    return tx;
  };

  const applyVerifiedPayment = async (tx: any) => {
    const txRef = String(tx.tx_ref || "");
    if (!txRef) throw new Error("Missing transaction reference.");
    const tr = await fetch(`${supabaseUrl}/rest/v1/payment_transactions?select=id,order_id,amount,status&tx_ref=eq.${encodeURIComponent(txRef)}&provider=eq.flutterwave`, { headers: adminHeaders });
    const rows = await tr.json();
    if (!tr.ok || !Array.isArray(rows) || !rows.length) throw new Error("RAMEX payment record not found.");
    const payment = rows[0];
    const or = await fetch(`${supabaseUrl}/rest/v1/orders?select=id,total_amount,payment_status,order_status,payment_method& id=eq.${encodeURIComponent(payment.order_id)}`.replace("& id", "&id"), { headers: adminHeaders });
    const orders = await or.json();
    if (!or.ok || !Array.isArray(orders) || !orders.length) throw new Error("RAMEX order not found.");
    const order = orders[0];
    const paid = tx.status === "successful"
      && String(tx.currency).toUpperCase() === "KES"
      && Number(tx.amount) === Number(payment.amount)
      && Number(tx.amount) === Number(order.total_amount)
      && txRef === tx.tx_ref
      && order.payment_method === "flutterwave_card"
      && order.order_status !== "cancelled"
      && order.payment_status !== "refunded";
    if (!paid) {
      await fetch(`${supabaseUrl}/rest/v1/payment_transactions?id=eq.${payment.id}`, {
        method: "PATCH", headers: { ...adminHeaders, Prefer: "return=minimal" },
        body: JSON.stringify({ status: "failed", provider_response: tx, provider_transaction_id: String(tx.id) }),
      });
      return { success: false, order_id: order.id };
    }
    const p = await fetch(`${supabaseUrl}/rest/v1/payment_transactions?id=eq.${payment.id}`, {
      method: "PATCH", headers: { ...adminHeaders, Prefer: "return=minimal" },
      body: JSON.stringify({ status: "success", provider_response: tx, provider_transaction_id: String(tx.id) }),
    });
    if (!p.ok) throw new Error("Could not update RAMEX payment record.");
    const o = await fetch(`${supabaseUrl}/rest/v1/orders?id=eq.${order.id}&payment_status=neq.paid&order_status=neq.cancelled&payment_method=eq.flutterwave_card`, {
      method: "PATCH", headers: { ...adminHeaders, Prefer: "return=minimal" },
      body: JSON.stringify({ payment_status: "paid", order_status: "placed" }),
    });
    if (!o.ok) throw new Error("Could not confirm RAMEX order.");
    return { success: true, order_id: order.id };
  };

  if (body?.action === "webhook") {
    const signature = req.headers.get("verif-hash");
    if (!webhookHash || signature !== webhookHash) return json({ error: "Invalid webhook signature" }, 401);
    const transactionId = String(body?.data?.id || "");
    if (!transactionId) return json({ received: true, ignored: true });
    try {
      const tx = await verifyTransaction(transactionId);
      await applyVerifiedPayment(tx);
      return json({ received: true });
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Webhook processing failed" }, 400);
    }
  }

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return json({ error: "Sign in before paying." }, 401);
  const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: authorization },
  });
  if (!userResponse.ok) return json({ error: "Your session has expired. Sign in again." }, 401);
  const user = await userResponse.json();

  if (body?.action === "verify") {
    const txRef = String(body?.tx_ref || "");
    const transactionId = String(body?.transaction_id || "");
    if (!txRef || !transactionId) return json({ error: "Missing payment reference." }, 400);
    const lookup = await fetch(`${supabaseUrl}/rest/v1/payment_transactions?select=id,order_id,tx_ref&tx_ref=eq.${encodeURIComponent(txRef)}&provider=eq.flutterwave`, { headers: adminHeaders });
    const payments = await lookup.json();
    if (!lookup.ok || !Array.isArray(payments) || !payments.length) return json({ error: "Payment reference not found." }, 404);
    const orderResponse = await fetch(`${supabaseUrl}/rest/v1/orders?select=id,customer_id& id=eq.${encodeURIComponent(payments[0].order_id)}`.replace("& id", "&id"), { headers: adminHeaders });
    const orderRows = await orderResponse.json();
    if (!orderResponse.ok || !Array.isArray(orderRows) || !orderRows.length || orderRows[0].customer_id !== user.id) return json({ error: "Order not found." }, 404);
    try {
      const tx = await verifyTransaction(transactionId, txRef);
      const result = await applyVerifiedPayment(tx);
      return json({ ...result, message: result.success ? "Payment confirmed. Your RAMEX order is paid." : "Payment has not been confirmed. Please check your payment status." });
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Payment verification failed." }, 400);
    }
  }

  if (body?.action !== "initialize") return json({ error: "Unsupported action." }, 400);
  if (!flwSecret) return json({ error: "Flutterwave test credentials are not configured yet. Complete merchant signup and add FLW_SECRET_KEY in Supabase Edge Function secrets." }, 503);
  const orderId = String(body?.order_id || "");
  if (!orderId) return json({ error: "Missing order ID." }, 400);
  const orderResponse = await fetch(`${supabaseUrl}/rest/v1/orders?select=id,customer_id,order_number,total_amount,payment_method,payment_status,order_status,recipient_name,phone&id=eq.${encodeURIComponent(orderId)}&customer_id=eq.${encodeURIComponent(user.id)}`, { headers: adminHeaders });
  const orders = await orderResponse.json();
  if (!orderResponse.ok || !Array.isArray(orders) || !orders.length) return json({ error: "Order not found." }, 404);
  const order = orders[0];
  if (order.payment_method !== "flutterwave_card" || order.payment_status === "paid" || order.order_status === "cancelled") {
    return json({ error: "This order is not eligible for card payment." }, 409);
  }
  const email = String(user.email || "");
  if (!email) return json({ error: "Your account needs a valid email address for card checkout." }, 400);
  const amount = Number(order.total_amount);
  if (!Number.isFinite(amount) || amount <= 0) return json({ error: "Invalid order amount." }, 400);

  const txRef = `RMX-${order.order_number}-${crypto.randomUUID()}`;
  const insert = await fetch(`${supabaseUrl}/rest/v1/payment_transactions`, {
    method: "POST", headers: { ...adminHeaders, Prefer: "return=minimal" },
    body: JSON.stringify({ order_id: order.id, provider: "flutterwave", tx_ref: txRef, amount, phone: order.phone, status: "pending" }),
  });
  if (!insert.ok) return json({ error: "Could not create the RAMEX payment record." }, 500);

  const siteUrl = Deno.env.get("RAMEX_SITE_URL") || "https://rooneyogongo343-web.github.io/RAMEXONLINESHOP/";
  const checkout = await fetch("https://api.flutterwave.com/v3/payments", {
    method: "POST",
    headers: { Authorization: `Bearer ${flwSecret}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      tx_ref: txRef, amount: amount.toFixed(2), currency: "KES",
      redirect_url: siteUrl,
      payment_options: "card",
      customer: { email, name: order.recipient_name, phone_number: order.phone },
      customizations: { title: "RAMEX Online Shop", description: `Payment for order ${order.order_number}` },
      meta: { order_id: order.id, order_number: order.order_number },
    }),
  });
  const checkoutPayload = await checkout.json();
  if (!checkout.ok || checkoutPayload?.status !== "success" || !checkoutPayload?.data?.link) {
    await fetch(`${supabaseUrl}/rest/v1/payment_transactions?tx_ref=eq.${encodeURIComponent(txRef)}`, {
      method: "PATCH", headers: { ...adminHeaders, Prefer: "return=minimal" },
      body: JSON.stringify({ status: "failed", provider_response: checkoutPayload }),
    });
    return json({ error: checkoutPayload?.message || "Flutterwave could not create the secure checkout." }, 502);
  }
  return json({ checkout_url: checkoutPayload.data.link, tx_ref: txRef, order_number: order.order_number });
});
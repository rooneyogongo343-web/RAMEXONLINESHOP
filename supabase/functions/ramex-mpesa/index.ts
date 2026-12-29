import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,callbackToken=Deno.env.get("MPESA_CALLBACK_TOKEN")!;
 let body:any;try{body=await req.json()}catch{return json({error:"Invalid JSON body"},400)}
 const adminHeaders={apikey:service,Authorization:`Bearer ${service}`,"Content-Type":"application/json"};
 if(body?.action==="callback"||body?.Body?.stkCallback){
  const supplied=new URL(req.url).searchParams.get("token");
  if(!callbackToken||supplied!==callbackToken)return json({error:"Unauthorized callback"},401);
  const cb=body?.Body?.stkCallback;
  if(!cb?.CheckoutRequestID)return json({received:true,ignored:true});
  const items=cb.CallbackMetadata?.Item||[];
  const val=(n:string)=>items.find((x:any)=>x.Name===n)?.Value;
  const callbackResult=await fetch(`${url}/rest/v1/rpc/confirm_mpesa_callback`,{
   method:"POST",
   headers:adminHeaders,
   body:JSON.stringify({
    p_checkout_request_id:String(cb.CheckoutRequestID),
    p_result_code:Number(cb.ResultCode),
    p_receipt:val("MpesaReceiptNumber")?String(val("MpesaReceiptNumber")):null,
    p_amount:val("Amount")===undefined?null:Number(val("Amount")),
    p_phone:val("PhoneNumber")===undefined?null:String(val("PhoneNumber")),
    p_payload:cb
   })
  });
  const applied=await callbackResult.json().catch(()=>null);
  if(!callbackResult.ok)return json({error:"Could not safely reconcile the M-Pesa callback"},500);
  return json(applied||{received:true});
 }
 const auth=req.headers.get("Authorization")||"";if(!auth.startsWith("Bearer "))return json({error:"Sign in before paying"},401);
 const ur=await fetch(`${url}/auth/v1/user`,{headers:{apikey:anon,Authorization:auth}});if(!ur.ok)return json({error:"Your session has expired. Sign in again."},401);
 const user=await ur.json();
 const ck=Deno.env.get("MPESA_CONSUMER_KEY"),cs=Deno.env.get("MPESA_CONSUMER_SECRET"),short=Deno.env.get("MPESA_SHORTCODE"),pass=Deno.env.get("MPESA_PASSKEY"),callback=Deno.env.get("MPESA_CALLBACK_URL"),env=Deno.env.get("MPESA_ENVIRONMENT")||"sandbox";
 if(!ck||!cs||!short||!pass||!callback||!callbackToken)return json({error:"M-Pesa is not configured yet. Add Daraja credentials and callback settings in Supabase Edge Function secrets."},503);
 const orderId=String(body?.order_id||""),raw=String(body?.phone||"").replace(/\D/g,"");
 const phone=raw.startsWith("0")?"254"+raw.slice(1):raw.startsWith("254")?raw:"";
 if(!/^(2547|2541)\d{8}$/.test(phone))return json({error:"Enter a valid Kenyan M-Pesa phone number."},400);
 const or=await fetch(`${url}/rest/v1/orders?select=id,customer_id,order_number,total_amount,payment_status,order_status,payment_method&id=eq.${encodeURIComponent(orderId)}&customer_id=eq.${encodeURIComponent(user.id)}`,{headers:adminHeaders});
 const os=await or.json();if(!Array.isArray(os)||!os.length)return json({error:"Order not found."},404);
 const order=os[0];if(order.payment_method!=="mpesa")return json({error:"This order was not created with M-Pesa as its payment method."},409);if(order.payment_status==="paid"||order.order_status==="cancelled")return json({error:"This order cannot accept a new payment."},409);
 const pendingUrl=`${url}/rest/v1/payment_transactions?select=id&order_id=eq.${encodeURIComponent(order.id)}&provider=eq.mpesa&status=in.(initiated,pending)`;
 const pendingResponse=await fetch(pendingUrl,{headers:adminHeaders});
 const pendingTransactions=await pendingResponse.json();
 if(!pendingResponse.ok)return json({error:"Could not verify existing payment attempts. Please try again."},502);
 if(Array.isArray(pendingTransactions)&&pendingTransactions.length)return json({error:"An M-Pesa payment request is already in progress for this order. Complete or wait for that request before trying again."},409);
 const amount=Math.ceil(Number(order.total_amount));if(!Number.isFinite(amount)||amount<1)return json({error:"Invalid order amount."},400);
 const host=env==="production"?"https://api.safaricom.co.ke":"https://sandbox.safaricom.co.ke";
 const reservationResponse=await fetch(`${url}/rest/v1/payment_transactions`,{
  method:"POST",
  headers:{...adminHeaders,Prefer:"return=representation"},
  body:JSON.stringify({order_id:order.id,provider:"mpesa",amount,phone,status:"initiated",provider_response:{phase:"reserving_stk_request"}})
 });
 const reservations=await reservationResponse.json().catch(()=>[]);
 if(!reservationResponse.ok||!Array.isArray(reservations)||!reservations.length){
  if(reservationResponse.status===409)return json({error:"An M-Pesa payment request is already in progress for this order."},409);
  return json({error:"Could not reserve a secure M-Pesa payment attempt. Please try again."},500);
 }
 const reservation=reservations[0];
 const markFailed=async(reason:any)=>{
  await fetch(`${url}/rest/v1/payment_transactions?id=eq.${encodeURIComponent(reservation.id)}&status=eq.initiated`,{
   method:"PATCH",headers:{...adminHeaders,Prefer:"return=minimal"},
   body:JSON.stringify({status:"failed",provider_response:reason})
  });
 };
 try{
  const basic=btoa(`${ck}:${cs}`);
  const tr=await fetch(`${host}/oauth/v1/generate?grant_type=client_credentials`,{headers:{Authorization:`Basic ${basic}`}});
  const td=await tr.json();
  if(!tr.ok||!td.access_token){await markFailed(td);return json({error:"Could not authenticate with Safaricom Daraja."},502);}
  const ts=new Date().toISOString().replace(/[-:TZ.]/g,"").slice(0,14),pwd=btoa(`${short}${pass}${ts}`);
  const cburl=(callback.endsWith("/")?callback.slice(0,-1):callback)+"?token="+encodeURIComponent(callbackToken);
  const sr=await fetch(`${host}/mpesa/stkpush/v1/processrequest`,{
   method:"POST",
   headers:{Authorization:`Bearer ${td.access_token}`,"Content-Type":"application/json"},
   body:JSON.stringify({BusinessShortCode:short,Password:pwd,Timestamp:ts,TransactionType:"CustomerPayBillOnline",Amount:amount,PartyA:Number(phone),PartyB:short,PhoneNumber:Number(phone),CallBackURL:cburl,AccountReference:String(order.order_number||order.id).slice(0,12),TransactionDesc:"RAMEX order payment"})
  });
  const stk=await sr.json();
  if(!sr.ok||!stk.CheckoutRequestID){await markFailed(stk);return json({error:stk.errorMessage||stk.ResponseDescription||"Safaricom could not start the payment."},502);}
  const update=await fetch(`${url}/rest/v1/payment_transactions?id=eq.${encodeURIComponent(reservation.id)}`,{
   method:"PATCH",headers:{...adminHeaders,Prefer:"return=minimal"},
   body:JSON.stringify({merchant_request_id:stk.MerchantRequestID,checkout_request_id:stk.CheckoutRequestID,status:"pending",provider_response:stk})
  });
  if(!update.ok)return json({error:"Safaricom started the payment but RAMEX could not finish saving its payment reference. Contact support before retrying."},500);
  return json({message:"M-Pesa prompt sent. Enter your PIN on your phone to complete payment.",checkout_request_id:stk.CheckoutRequestID,order_id:order.id});
 }catch(error){
  await markFailed({error:error instanceof Error?error.message:"Unknown Daraja error"});
  return json({error:"M-Pesa could not start the payment. Please try again."},502);
 }
});
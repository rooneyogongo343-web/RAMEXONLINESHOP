import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, ShoppingCart, UserRound, Menu, ChevronDown, Truck, ShieldCheck, Headphones, MapPin, Plus, Minus, X, ArrowRight, PackageCheck, Store, SlidersHorizontal, Star, Smartphone, Shirt, House, Sparkles, Dumbbell, Baby, BookOpen, Watch, LayoutGrid, LogOut, Package, RefreshCw, Heart, Bell, Share2 } from 'lucide-react';
import { createClient, type User } from '@supabase/supabase-js';
import SellerAdmin from './SellerAdmin';
import { PickupAdminPortal, PickupPartnerPortal, PickupStaffPortal } from './PickupPortals';

type Product = { id: string; name: string; category_id: string | null; category?: { name: string } | null; price: number; compare_at_price: number | null; stock_quantity: number; image_urls: string[]; description?: string | null; is_featured: boolean; };
type Order = { id: string; order_number: string; total_amount: number; delivery_fee?:number; payment_status: string; order_status: string; created_at: string; recipient_name?: string; phone?: string; county?: string; town?: string; delivery_address?: string; tracking_number?: string | null; payment_method?: string; fulfilment_method?:string; pickup_station_id?:string|null; pickup_stations?:{name:string;address:string;town:string;county:string}[]|null; pickup_events?:{event_type:string;notes:string|null;created_at:string}[]; discount_code?:string|null; discount_amount?:number; voucher_code?:string|null; voucher_amount?:number; order_items?: {id:string;product_name:string;quantity:number;fulfillment_status:string;supplier_tracking_number:string|null}[]; }; 
type PickupStation = {id:string;name:string;county:string;town:string;address:string;phone:string|null};
type SavedAddress = { id:string; recipient_name:string; phone:string; county:string; town:string; estate:string|null; building:string|null; delivery_instructions:string|null; is_default:boolean; };
type ReturnRequest = {id:string;order_id:string;reason:string;status:string;created_at:string};
type CustomerNotification = {id:string;title:string;message:string;notification_type:string;read_at:string|null;created_at:string};
type ProductRating = {average:number;count:number;latest:string|null};
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;
const categories = [
  { name: 'All Products', icon: LayoutGrid },
  { name: "Men's Footwear", icon: Shirt },
  { name: 'Hoodies & Fleece', icon: Shirt },
  { name: 'Jackets', icon: Shirt },
  { name: 'Streetwear', icon: Shirt },
  { name: 'Accessories', icon: Watch }
];
const money = (value: number) => 'KSh ' + Number(value || 0).toLocaleString('en-KE');
const fallbackImage = 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=700&q=80';
const fashionCategory = (p: Product): string | null => {
  const productName = (p.name || '').toLowerCase();
  const categoryName = (p.category?.name || '').toLowerCase().trim();
  const source = categoryName + ' ' + productName;
  if (/shoe|sneaker|trainer|boot|loafer|sandal|slide|footwear/.test(source)) return "Men's Footwear";
  if (/hoodie|fleece|sweatshirt|pullover/.test(source)) return 'Hoodies & Fleece';
  if (/jacket|bomber|windbreaker|puffer|coat/.test(source)) return 'Jackets';
  if (/cap|hat|belt|wallet|sunglasses|bag|backpack|watch|accessor/.test(source)) return 'Accessories';
  if (/t[ -]?shirt|\btee\b|shirt|trouser|jogger|cargo|jean|denim|shorts|tracksuit|sweatpant|sweater|knitwear|vest|streetwear|apparel|clothing/.test(source)) return 'Streetwear';
  if (/^(fashion|streetwear|apparel|clothing|men'?s wear|menswear)$/.test(categoryName)) return 'Streetwear';
  return null;
};
const fashionSizes = (p: Product) => fashionCategory(p) === "Men's Footwear"
  ? ['EU 40','EU 41','EU 42','EU 43','EU 44','EU 45']
  : fashionCategory(p) === 'Accessories' ? ['One size'] : ['S','M','L','XL','XXL'];
const fashionColors = ['Black','White','Grey','Navy','Brown','Beige'];

export default function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [flashSalePercent, setFlashSalePercent] = useState(0);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [category, setCategory] = useState('All Products');
  const [cart, setCart] = useState<Record<string, number>>(() => { try { return JSON.parse(window.localStorage.getItem('ramex_cart') || '{}') as Record<string, number>; } catch { return {}; } });
  const [selectedVariants, setSelectedVariants] = useState<Record<string,{size:string;colour:string}>>(() => { try { return JSON.parse(window.localStorage.getItem('ramex_variants') || '{}') as Record<string,{size:string;colour:string}>; } catch { return {}; } });
  const [cartOpen, setCartOpen] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [notice, setNotice] = useState('');
  const [sort, setSort] = useState('featured');
  const [user, setUser] = useState<User | null>(null);
  const [profileName, setProfileName] = useState('');
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login'|'signup'>('login');
  const [authBusy, setAuthBusy] = useState(false);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'mpesa'|'cash_on_delivery'|'flutterwave_card'>('mpesa');
  const [promoInput,setPromoInput]=useState('');
  const [voucherInput,setVoucherInput]=useState('');
  const [appliedPromo,setAppliedPromo]=useState('');
  const [appliedVoucher,setAppliedVoucher]=useState('');
  const [discountPreview,setDiscountPreview]=useState<{discount_amount:number;voucher_amount:number;payable_amount:number}|null>(null);
  const [discountBusy,setDiscountBusy]=useState(false);
  const [delivery, setDelivery] = useState({name:'',phone:'',county:'',town:'',address:'',note:''});
  const [deliveryZone,setDeliveryZone]=useState<{id:string;fee:number;estimated_days_min:number;estimated_days_max:number}|null>(null);
  const [deliveryZoneLoading,setDeliveryZoneLoading]=useState(false);
  const [fulfilmentMethod,setFulfilmentMethod]=useState<'delivery'|'pickup'>('delivery');
  const [pickupStations,setPickupStations]=useState<PickupStation[]>([]);
  const [pickupStationId,setPickupStationId]=useState('');
  const [orders, setOrders] = useState<Order[]>([]);
  const [returnRequests,setReturnRequests]=useState<ReturnRequest[]>([]);
  const [returnTarget,setReturnTarget]=useState<Order|null>(null);
  const [returnReason,setReturnReason]=useState('damaged');
  const [returnDetails,setReturnDetails]=useState('');
  const [returnBusy,setReturnBusy]=useState(false);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [saveAddress, setSaveAddress] = useState(false);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [wishlistIds,setWishlistIds]=useState<string[]>([]);
  const [wishlistOpen,setWishlistOpen]=useState(false);
  const [reviewTarget,setReviewTarget]=useState<Product|null>(null);
  const [reviewOrderId,setReviewOrderId]=useState('');
  const [reviewRating,setReviewRating]=useState(5);
  const [reviewText,setReviewText]=useState('');
  const [reviewBusy,setReviewBusy]=useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [orderLoading, setOrderLoading] = useState(false);
  const [notifications,setNotifications]=useState<CustomerNotification[]>([]);
  const [notificationsOpen,setNotificationsOpen]=useState(false);
  const [appInfoOpen,setAppInfoOpen]=useState(false);
  const [productRatings,setProductRatings]=useState<Record<string,ProductRating>>({});

  const loadProducts = useCallback(async () => {
    if (!supabase) { setLoadingProducts(false); return; }
    setLoadingProducts(true);
    const { data, error } = await supabase.from('products')
      .select('id,name,category_id,price,compare_at_price,stock_quantity,image_urls,description,is_featured,categories(name)')
      .eq('status','approved').gt('stock_quantity',0).order('is_featured',{ascending:false}).order('created_at',{ascending:false});
    if (error) setNotice('Could not load the product catalogue. Please refresh in a moment.');
    else setProducts((data || []) as unknown as Product[]);
    setLoadingProducts(false);
  }, []);

  useEffect(() => {
    loadProducts();
    if (!supabase) return;
    supabase.auth.getSession().then(({data}) => setUser(data.session?.user ?? null));
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event,session) => setUser(session?.user ?? null));
    return () => subscription.unsubscribe();
  }, [loadProducts]);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.from('ramex_campaigns').select('discount_percent').eq('id','christmas_flash_sale').maybeSingle()
      .then(({data,error}) => {
        if (!active) return;
        setFlashSalePercent(error ? 0 : Number(data?.discount_percent || 0));
      });
    return () => { active = false; };
  }, []);


  useEffect(() => {
    if (!supabase) return;
    try {
      let visitorKey = window.localStorage.getItem('ramex_visitor_key');
      if (!visitorKey) { visitorKey = window.crypto?.randomUUID?.() || 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => { const r=Math.random()*16|0; return (ch==='x'?r:(r&0x3|0x8)).toString(16); }); window.localStorage.setItem('ramex_visitor_key', visitorKey); }
      let referrerHost = '';
      try { const utm=new URLSearchParams(window.location.search).get('utm_source'); referrerHost = utm ? 'utm:'+utm.slice(0,80) : (document.referrer ? new URL(document.referrer).hostname : ''); } catch { referrerHost = ''; }
      void supabase.rpc('track_site_traffic_event', { p_visitor_key: visitorKey, p_event_type: 'page_view', p_page_path: window.location.pathname + window.location.search, p_referrer_host: referrerHost || null, p_product_id: null });
    } catch { /* Analytics must never interrupt shopping if browser storage is unavailable. */ }
  }, []);

  useEffect(() => {
    window.localStorage.setItem('ramex_cart', JSON.stringify(cart));
  }, [cart]);
  useEffect(() => {
    window.localStorage.setItem('ramex_variants', JSON.stringify(selectedVariants));
  }, [selectedVariants]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!user || !supabase) { setProfileName(''); return; }
    supabase.from('profiles').select('full_name').eq('id',user.id).maybeSingle().then(({data}) => setProfileName(data?.full_name || user.user_metadata?.full_name || 'Customer'));
  }, [user]);

  useEffect(()=>{if(!user||!supabase){setWishlistIds([]);setNotifications([]);return;}supabase.from('customer_wishlist').select('product_id').eq('customer_id',user.id).then(({data,error})=>{if(!error)setWishlistIds((data||[]).map(x=>x.product_id));});},[user]);

  const loadNotifications=useCallback(async()=>{if(!user||!supabase){setNotifications([]);return;}const {data,error}=await supabase.from('user_notifications').select('id,title,message,notification_type,read_at,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(40);if(!error)setNotifications((data||[]) as CustomerNotification[]);},[user]);
  useEffect(()=>{if(!user||!supabase){setNotifications([]);return;}loadNotifications();const channel=supabase.channel('ramex-customer-notifications-'+user.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'user_notifications',filter:'user_id=eq.'+user.id},payload=>setNotifications(xs=>[payload.new as CustomerNotification,...xs].slice(0,40))).subscribe();return()=>{void supabase.removeChannel(channel);};},[user,loadNotifications]);
  const markNotificationRead=async(id:string)=>{if(!supabase||!user)return;const readAt=new Date().toISOString();const {error}=await supabase.from('user_notifications').update({read_at:readAt}).eq('id',id).eq('user_id',user.id);if(!error)setNotifications(xs=>xs.map(n=>n.id===id?{...n,read_at:readAt}:n));};
  const markAllNotificationsRead=async()=>{if(!supabase||!user)return;const readAt=new Date().toISOString();const {error}=await supabase.from('user_notifications').update({read_at:readAt}).eq('user_id',user.id).is('read_at',null);if(!error)setNotifications(xs=>xs.map(n=>({...n,read_at:n.read_at||readAt})));};
  useEffect(()=>{if(!supabase||!products.length){setProductRatings({});return;}let active=true;const ids=products.map(p=>p.id);supabase.from('product_reviews').select('product_id,rating,review,created_at').in('product_id',ids).eq('is_visible',true).order('created_at',{ascending:false}).then(({data,error})=>{if(!active||error)return;const grouped:Record<string,{sum:number;count:number;latest:string|null}>={};for(const row of data||[]){const item=grouped[row.product_id]||(grouped[row.product_id]={sum:0,count:0,latest:null});item.sum+=Number(row.rating);item.count+=1;if(!item.latest&&row.review)item.latest=row.review;}const next:Record<string,ProductRating>={};for(const [id,item] of Object.entries(grouped))next[id]={average:item.sum/item.count,count:item.count,latest:item.latest};setProductRatings(next);});return()=>{active=false;};},[products]);

  const startReview=async(p:Product)=>{if(!user||!supabase){setAuthOpen(true);setAuthMode('login');return;}const {data,error}=await supabase.from('order_items').select('order_id,orders!inner(customer_id,order_status)').eq('product_id',p.id).eq('orders.customer_id',user.id).eq('orders.order_status','delivered').limit(1).maybeSingle();if(error||!data){setNotice('Reviews are available after this product has been delivered to you.');return;}setReviewTarget(p);setReviewOrderId(data.order_id);setReviewRating(5);setReviewText('');};
  const submitReview=async(e:React.FormEvent)=>{e.preventDefault();if(!supabase||!user||!reviewTarget)return;setReviewBusy(true);const {error}=await supabase.from('product_reviews').insert({product_id:reviewTarget.id,customer_id:user.id,order_id:reviewOrderId,rating:reviewRating,review:reviewText.trim()||null,is_visible:true});if(error)setNotice(error.code==='23505'?'You have already reviewed this product.':'Review could not be submitted: '+error.message);else{setNotice('Thank you. Your verified-purchase review has been submitted.');setReviewTarget(null);}setReviewBusy(false);};

  const toggleWishlist=async(id:string)=>{if(!user||!supabase){setAuthOpen(true);setAuthMode('login');return;}if(wishlistIds.includes(id)){const {error}=await supabase.from('customer_wishlist').delete().eq('customer_id',user.id).eq('product_id',id);if(error)setNotice('Could not remove favourite: '+error.message);else setWishlistIds(xs=>xs.filter(x=>x!==id));}else{const {error}=await supabase.from('customer_wishlist').insert({customer_id:user.id,product_id:id});if(error)setNotice('Could not save favourite: '+error.message);else setWishlistIds(xs=>[...xs,id]);}};

  const searchMatches = useMemo(() => search.trim().length < 2 ? [] : products.filter(p => fashionCategory(p) !== null && p.name.toLowerCase().includes(search.trim().toLowerCase())).slice(0,5), [products,search]);
  const featuredProducts = useMemo(() => products.filter(p => p.is_featured && fashionCategory(p)).slice(0,4), [products]);
  const visibleProducts = useMemo(() => {
    let list = products.filter(p => fashionCategory(p) !== null && (category === 'All Products' || fashionCategory(p) === category) && p.name.toLowerCase().includes(search.toLowerCase()));
    if (sort === 'low') list = [...list].sort((a,b) => Number(a.price)-Number(b.price));
    if (sort === 'high') list = [...list].sort((a,b) => Number(b.price)-Number(a.price));
    return list;
  }, [products,category,search,sort]);
  const cartCount = Object.values(cart).reduce((a,b) => a+b, 0);
  const cartBaseTotal = products.reduce((sum,p) => sum + Number(p.price)*(cart[p.id] || 0), 0);
  const cartTotal = Math.round(cartBaseTotal * (1 - flashSalePercent / 100) * 100) / 100;
  const salePrice = (price:number) => Math.round(Number(price) * (1 - flashSalePercent / 100) * 100) / 100;
  const checkoutPayable = (discountPreview ? Number(discountPreview.payable_amount) : cartTotal) + (fulfilmentMethod==='delivery'?Number(deliveryZone?.fee||0):0);
  useEffect(()=>{setDiscountPreview(null);setAppliedPromo('');setAppliedVoucher('');},[cartTotal]);
  const scrollToProducts = () => document.getElementById('shop')?.scrollIntoView({behavior:'smooth'});
  const shareProduct = async (product:Product) => {
    const url = new URL(window.location.href);
    url.search = '';
    url.searchParams.set('product', product.id);
    url.hash = 'shop';
    const shareUrl = url.toString();
    try {
      if (navigator.share) {
        await navigator.share({title:product.name,text:'Check out '+product.name+' on RAMEX Online Shop.',url:shareUrl});
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        setNotice('Product link copied. Send it to your friends.');
      } else {
        const field=document.createElement('textarea');
        field.value=shareUrl; field.setAttribute('readonly','');
        field.style.position='absolute'; field.style.left='-9999px';
        document.body.appendChild(field); field.select();
        const copied=document.execCommand('copy'); document.body.removeChild(field);
        setNotice(copied?'Product link copied. Send it to your friends.':'Could not copy the link. Please copy the page address.');
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) setNotice('Could not share this product. Please try again.');
    }
  };
  useEffect(() => {
    if (!products.length) return;
    const productId = new URLSearchParams(window.location.search).get('product');
    if (!productId) return;
    const sharedProduct = products.find(product => product.id === productId && fashionCategory(product) !== null);
    if (!sharedProduct) return;
    setSearch(sharedProduct.name);
    window.setTimeout(() => document.getElementById('shop')?.scrollIntoView({behavior:'smooth'}), 150);
  }, [products]);
  const add = (id: string) => { const product=products.find(p=>p.id===id); if(!product)return; const variant=selectedVariants[id]; if(!variant?.size||!variant?.colour){setNotice('Choose your size and colour before adding this item.');return;} if((cart[id]||0)>=Math.min(20,product.stock_quantity)){setNotice('You have added all available stock for this product.');return;} setCart(c => ({...c,[id]:Math.min(20,product.stock_quantity,(c[id]||0)+1)}));
    try { const visitorKey=window.localStorage.getItem('ramex_visitor_key'); if(visitorKey&&supabase) void supabase.rpc('track_site_traffic_event',{p_visitor_key:visitorKey,p_event_type:'product_view',p_page_path:window.location.pathname+'#shop',p_referrer_host:null,p_product_id:id}); } catch { /* Keep cart usable when tracking is unavailable. */ } setNotice('Added to your cart'); };
  const changeQty = (id: string, delta: number) => setCart(c => { const product=products.find(p=>p.id===id); const next={...c,[id]:Math.min(product?.stock_quantity??20,Math.max(0,(c[id]||0)+delta))}; if(!next[id]) delete next[id]; return next; });

  const sendWhatsAppOrder = () => {
    if (!delivery.name.trim() || !delivery.phone.trim()) { setNotice('Enter the customer name and phone number before sending your order.'); return; }
    if (fulfilmentMethod==='delivery' && (!delivery.county.trim() || !delivery.town.trim() || !delivery.address.trim() || !deliveryZone)) { setNotice('Complete the delivery address and choose a supported delivery town first.'); return; }
    if (fulfilmentMethod==='pickup' && !pickupStations.some(x=>x.id===pickupStationId)) { setNotice('Choose an available pickup station first.'); return; }
    if (products.some(p=>cart[p.id] && (!selectedVariants[p.id]?.size || !selectedVariants[p.id]?.colour))) { setNotice('Choose a size and colour for every item before sending the order.'); return; }
    const selectedStation = pickupStations.find(x=>x.id===pickupStationId);
    const town = fulfilmentMethod==='pickup' ? (selectedStation?.town || 'Pickup station to be confirmed') : (delivery.town || 'Town to be confirmed');
    const lines = products.filter(p=>cart[p.id]).map(p=>{
      const variant=selectedVariants[p.id];
      const quantity=cart[p.id];
      return `• ${p.name} — ${variant?.size || 'Size not selected'}, ${variant?.colour || 'Colour not selected'} × ${quantity} = ${money(salePrice(p.price)*quantity)}`;
    });
    const message = [
      'Hello RAMEX Fashion! I would like to place an order:',
      '',
      ...lines,
      '',
      `Subtotal: ${money(cartTotal)}`,
      `Delivery: ${fulfilmentMethod==='pickup'?'Pickup at '+(selectedStation?.name || 'selected station'): 'Delivery to '+town}`,
      `Delivery fee: ${money(fulfilmentMethod==='delivery'?Number(deliveryZone?.fee||0):0)}`,
      `Total: ${money(checkoutPayable)}`,
      '',
      `Customer: ${delivery.name || profileName || 'To be provided'}`,
      `Phone: ${delivery.phone || 'To be provided'}`,
      `Town: ${town}`,
      `Address / pickup details: ${fulfilmentMethod==='pickup'?(selectedStation?.address || 'To be confirmed'):(delivery.address || 'To be provided')}`,
      delivery.note ? `Delivery notes: ${delivery.note}` : '',
      '',
      'Please confirm availability, delivery arrangements and payment instructions.'
    ].filter(Boolean).join('\n');
    window.open('https://wa.me/254769529801?text='+encodeURIComponent(message),'_blank','noopener,noreferrer');
  };

  const loadSavedAddresses = async () => {
    if (!user || !supabase) return;
    const {data,error} = await supabase.from('customer_addresses').select('id,recipient_name,phone,county,town,estate,building,delivery_instructions,is_default').eq('customer_id',user.id).order('is_default',{ascending:false}).order('created_at',{ascending:false});
    if (error) setNotice('Unable to load saved addresses.');
    else setSavedAddresses((data || []) as SavedAddress[]);
  };

  useEffect(()=>{if(checkoutOpen&&user)loadSavedAddresses();},[checkoutOpen,user]);
  useEffect(()=>{if(!checkoutOpen||!supabase)return;let active=true;supabase.from('pickup_stations').select('id,name,county,town,address,phone').eq('is_active',true).order('name').then(({data,error})=>{if(!active)return;if(error)setNotice('Pickup stations could not be loaded.');else{const rows=(data||[]) as PickupStation[];setPickupStations(rows);if(!rows.some(x=>x.id===pickupStationId))setPickupStationId(rows[0]?.id||'');}});return()=>{active=false;};},[checkoutOpen]);
  useEffect(()=>{
    const county=delivery.county.trim(),town=delivery.town.trim();
    setDeliveryZone(null);
    if(fulfilmentMethod==='pickup'||!supabase||!county||!town){setDeliveryZoneLoading(false);return;}
    let active=true;
    setDeliveryZoneLoading(true);
    const timer=window.setTimeout(async()=>{
      const {data,error}=await supabase.from('delivery_zones')
        .select('id,fee,estimated_days_min,estimated_days_max')
        .eq('is_active',true).ilike('county',county).ilike('town',town).maybeSingle();
      if(!active)return;
      setDeliveryZone(error?null:(data as {id:string;fee:number;estimated_days_min:number;estimated_days_max:number}|null));
      setDeliveryZoneLoading(false);
    },300);
    return ()=>{active=false;window.clearTimeout(timer);};
  },[delivery.county,delivery.town,fulfilmentMethod]);


  const chooseSavedAddress = (id:string) => {
    setSelectedAddressId(id);
    const a = savedAddresses.find(x=>x.id===id);
    if (!a) return;
    setDelivery({name:a.recipient_name,phone:a.phone,county:a.county,town:a.town,address:[a.estate,a.building].filter(Boolean).join(', '),note:a.delivery_instructions||''});
  };

  const openOrders = async () => {
    if (!user || !supabase) { setAuthOpen(true); return; }
    setOrdersOpen(true); setOrderLoading(true);
    const {data,error} = await supabase.from('orders').select('id,order_number,total_amount,delivery_fee,payment_status,order_status,created_at,recipient_name,phone,county,town,delivery_address,tracking_number,payment_method,fulfilment_method,pickup_station_id,pickup_stations(name,address,town,county),pickup_events(event_type,notes,created_at),discount_code,discount_amount,voucher_code,voucher_amount,order_items(id,product_name,quantity,fulfillment_status,supplier_tracking_number)').eq('customer_id',user.id).order('created_at',{ascending:false});
    if(error) setNotice('Unable to load your orders right now.');
    setOrders((data || []) as Order[]);
    const returns=await supabase.from('return_requests').select('id,order_id,reason,status,created_at').eq('customer_id',user.id).order('created_at',{ascending:false});
    if(returns.error)setNotice('Your orders loaded, but return history could not be refreshed.');
    else setReturnRequests((returns.data||[]) as ReturnRequest[]);
    await loadSavedAddresses(); setOrderLoading(false);
  };

  const submitReturn = async (e:React.FormEvent) => {
    e.preventDefault();
    if(!supabase||!user||!returnTarget)return;
    setReturnBusy(true);
    const {error}=await supabase.from('return_requests').insert({
      order_id:returnTarget.id,customer_id:user.id,reason:returnReason,details:returnDetails.trim()||null
    });
    if(error)setNotice(error.code==='23505'?'A return request already exists for this order.':error.message);
    else{setNotice('Your return request has been submitted for RAMEX review.');setReturnTarget(null);setReturnDetails('');await openOrders();}
    setReturnBusy(false);
  };

  const submitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) { setNotice('Store connection is not configured yet.'); return; }
    setAuthBusy(true);
    try {
      if (authMode === 'signup') {
        const {data,error} = await supabase.auth.signUp({email:authEmail,password:authPassword,options:{data:{full_name:authName}}});
        if(error) throw error;
        if(data.session && data.user) {
          const {error:profileError} = await supabase.from('profiles').upsert({id:data.user.id,full_name:authName,role:'customer'},{onConflict:'id',ignoreDuplicates:true});
          if(profileError) throw profileError;
          setAuthOpen(false); setNotice('Welcome to RAMEX. Your customer account is ready.');
        } else {
          setAuthOpen(false); setNotice('Account created. Check your email to confirm, then sign in.');
        }
      } else {
        const {data,error} = await supabase.auth.signInWithPassword({email:authEmail,password:authPassword});
        if(error) throw error;
        if(data.user) {
          const {data:existing} = await supabase.from('profiles').select('id').eq('id',data.user.id).maybeSingle();
          if(!existing) {
            const {error:profileError} = await supabase.from('profiles').insert({id:data.user.id,full_name:data.user.user_metadata?.full_name || authEmail.split('@')[0],role:'customer'});
            if(profileError) throw profileError;
          }
        }
        setAuthOpen(false); setNotice('You are now signed in to RAMEX.');
      }
      setAuthPassword('');
    } catch(err) { setNotice(err instanceof Error ? err.message : 'Account request failed. Please try again.'); }
    finally { setAuthBusy(false); }
  };

  const signOut = async () => { if(!supabase) return; await supabase.auth.signOut(); setOrders([]); setNotice('You have signed out.'); };

  useEffect(() => {
    if (!user || !supabase) return;
    const params = new URLSearchParams(window.location.search);
    const txRef = params.get('tx_ref');
    const transactionId = params.get('transaction_id');
    const status = params.get('status');
    if (!txRef || !status) return;
    let active = true;
    (async () => {
      if (transactionId) {
        const { data, error } = await supabase.functions.invoke('ramex-flutterwave', {
          body: { action: 'verify', tx_ref: txRef, transaction_id: transactionId }
        });
        if (!active) return;
        if (error) setNotice('We could not verify the card payment yet. Please check My Orders shortly.');
        else if (data?.success) setNotice('Card payment confirmed. Your RAMEX order is paid.');
        else setNotice(data?.message || 'Payment was not confirmed. Your order remains unpaid.');
      } else {
        setNotice(status === 'cancelled' ? 'Card payment was cancelled. Your order remains unpaid.' : 'Card payment was not completed.');
      }
      params.delete('status'); params.delete('tx_ref'); params.delete('transaction_id');
      const clean = window.location.pathname + (params.toString() ? '?' + params.toString() : '') + window.location.hash;
      window.history.replaceState({}, '', clean);
      openOrders();
    })();
    return () => { active = false; };
  }, [user]);

  const applyCheckoutCodes = async () => {
    if(!supabase||!user){setAuthOpen(true);return;}
    const promo=promoInput.trim().toUpperCase();
    const voucher=voucherInput.trim().toUpperCase();
    if(!promo&&!voucher){setAppliedPromo('');setAppliedVoucher('');setDiscountPreview(null);setNotice('No promocode or voucher entered.');return;}
    setDiscountBusy(true);
    const {data,error}=await supabase.rpc('preview_checkout_discounts',{
      p_subtotal:cartBaseTotal,p_discount_code:promo||null,p_voucher_code:voucher||null
    });
    if(error){setDiscountPreview(null);setAppliedPromo('');setAppliedVoucher('');setNotice(error.message);}
    else{
      const row=Array.isArray(data)?data[0]:data;
      setAppliedPromo(promo);setAppliedVoucher(voucher);
      setDiscountPreview({discount_amount:Number(row?.discount_amount||0),voucher_amount:Number(row?.voucher_amount||0),payable_amount:Number(row?.payable_amount||0)});
      setNotice('Your promocode and voucher have been checked.');
    }
    setDiscountBusy(false);
  };

  const clearCheckoutCodes=()=>{setPromoInput('');setVoucherInput('');setAppliedPromo('');setAppliedVoucher('');setDiscountPreview(null);};

  const placeOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if(!supabase || !user) { setCheckoutOpen(false); setAuthOpen(true); return; }
    if(!Object.keys(cart).length) return;
    const selectedStation=pickupStations.find(x=>x.id===pickupStationId);
    if(fulfilmentMethod==='delivery'&&!deliveryZone){setNotice('Delivery is not configured for this town yet. Please contact RAMEX support or choose a supported town.');return;}
    if(fulfilmentMethod==='pickup'&&!selectedStation){setNotice('Choose an available RAMEX pickup station.');return;}
    setCheckoutBusy(true);
    const items = Object.entries(cart).map(([product_id,quantity])=>({product_id,quantity}));
    const selectedOptions = products.filter(p=>cart[p.id]).map(p=>`${p.name}: ${selectedVariants[p.id]?.size || 'Size not selected'}, ${selectedVariants[p.id]?.colour || 'Colour not selected'}`).join(' | ');
    const customerOrderNote = [delivery.note.trim(), selectedOptions ? 'ITEM OPTIONS: '+selectedOptions : ''].filter(Boolean).join(' · ');
    const orderCounty=fulfilmentMethod==='pickup'?selectedStation!.county:delivery.county;
    const orderTown=fulfilmentMethod==='pickup'?selectedStation!.town:delivery.town;
    const orderAddress=fulfilmentMethod==='pickup'?selectedStation!.address:delivery.address;
    const {data,error} = await supabase.rpc('place_order',{
      p_recipient_name:delivery.name,p_phone:delivery.phone,p_county:orderCounty,p_town:orderTown,
      p_delivery_address:orderAddress,p_items:items,p_customer_note:customerOrderNote || null,p_payment_method:paymentMethod,p_discount_code:appliedPromo||null,p_voucher_code:appliedVoucher||null,
      p_fulfilment_method:fulfilmentMethod,p_pickup_station_id:fulfilmentMethod==='pickup'?pickupStationId:null
    });
    if (error) {
      setNotice(error.message);
    } else {
      const placed = Array.isArray(data) ? data[0] : data;
      // Automatically email the buyer as soon as checkout creates the order.
      // Pass the active customer JWT explicitly so the Edge Function can authenticate the buyer.
      const orderIdForReceipt = placed?.order_id || (placed as any)?.id;
      const { data: activeSession } = await supabase.auth.getSession();
      let confirmationEmail: any = null;
      let confirmationEmailError: any = null;
      if (orderIdForReceipt && activeSession.session?.access_token) {
        const result = await supabase.functions.invoke('ramex-order-confirmation', {
          body: { order_id: orderIdForReceipt },
          headers: { Authorization: `Bearer ${activeSession.session.access_token}` }
        });
        confirmationEmail = result.data;
        confirmationEmailError = result.error;
      } else {
        confirmationEmailError = new Error(!orderIdForReceipt ? 'The new order ID was not returned.' : 'Your customer session expired before the receipt email could be sent.');
      }
      if (confirmationEmailError || confirmationEmail?.error || !confirmationEmail?.ok) {
        console.error('RAMEX automatic order confirmation email failed:', confirmationEmailError?.message || confirmationEmail?.error || 'No success response from email service.');
      } else {
        console.info('RAMEX automatic order confirmation email sent:', confirmationEmail.order_number);
      }
      if (fulfilmentMethod==='delivery'&&saveAddress && !selectedAddressId) {
        const {error:addressError} = await supabase.from('customer_addresses').insert({customer_id:user.id,recipient_name:delivery.name,phone:delivery.phone,county:delivery.county,town:delivery.town,estate:delivery.address,delivery_instructions:delivery.note||null,is_default:savedAddresses.length===0});
        if (addressError) setNotice('Order created, but address could not be saved: '+addressError.message);
        else await loadSavedAddresses();
      }
      if (Number(placed?.total_amount||0)===0) {
        setCart({}); setCheckoutOpen(false); setCartOpen(false); clearCheckoutCodes();
        setNotice('Your voucher covered the full order. Your order is confirmed with no payment due.');
        loadProducts(); openOrders();
      } else if (paymentMethod === 'flutterwave_card') {
        const { data: payment, error: paymentError } = await supabase.functions.invoke('ramex-flutterwave', {
          body: { action: 'initialize', order_id: placed?.order_id }
        });
        if (paymentError || !payment?.checkout_url) {
          await supabase.rpc('cancel_unpaid_order', { p_order_id: placed?.order_id });
          setNotice(payment?.error || paymentError?.message || 'Card checkout could not start. Your unpaid order was cancelled.');
          loadProducts();
        } else {
          setCheckoutOpen(false);
          setCheckoutBusy(false);
          window.location.assign(payment.checkout_url);
          return;
        }
      } else if (paymentMethod === 'mpesa') {
        const { data: payment, error: paymentError } = await supabase.functions.invoke('ramex-mpesa', {
          body: { order_id: placed?.order_id, phone: delivery.phone }
        });
        let paymentMessage = payment?.error || '';
        let safeToCancel = false;
        if (paymentError) {
          const response = (paymentError as unknown as { context?: Response }).context;
          if (response) {
            safeToCancel = response.status < 500;
            try { paymentMessage = (await response.clone().json())?.error || paymentError.message; } catch { paymentMessage = paymentError.message; }
          } else { paymentMessage = paymentError.message; }
        }
        if (paymentError || payment?.error) {
          if (safeToCancel) await supabase.rpc('cancel_unpaid_order', { p_order_id: placed?.order_id });
          setCart({}); setCheckoutOpen(false); setCartOpen(false); clearCheckoutCodes();
          setNotice(paymentMessage || 'M-Pesa could not be started. Your order remains unpaid; please contact RAMEX support with your order number.');
          loadProducts(); openOrders();
        } else {
          setCart({}); setCheckoutOpen(false); setCartOpen(false); clearCheckoutCodes();
          setNotice(payment?.message || 'M-Pesa prompt sent. Enter your PIN on your phone to complete payment.');
          loadProducts(); openOrders();
        }
      } else {
        setCart({}); setCheckoutOpen(false); setCartOpen(false); clearCheckoutCodes();
        setNotice('Order '+(placed?.order_number || '')+' placed successfully. Pay cash on delivery.');
        loadProducts();
      }
    }
    setCheckoutBusy(false);
  };

  const appMode = import.meta.env.VITE_APP_MODE || 'shop';
  const route = appMode === 'seller' ? '/seller' : appMode === 'pickup-staff' ? '/pickup-staff' : appMode === 'pickup-partner' ? '/pickup-partner' : appMode === 'admin' ? '/admin' : (window.location.pathname.replace(/\/+$/, '') || '/');
  if (route === '/admin') return <SellerAdmin onRequireAuth={()=>{}} standalone />;
  if (route === '/admin/pickup') return <PickupAdminPortal />;
  if (route === '/seller') return <SellerAdmin onRequireAuth={()=>{}} sellerPortal />;
  if (route === '/pickup-partner') return <PickupPartnerPortal />;
  if (route === '/pickup-staff') return <PickupStaffPortal />;

  return <div className="site-shell">
    <div className="top-strip"><span>Welcome to RAMEX — your everyday marketplace</span><span className="top-right"><Truck size={14}/> Delivery across Kenya <span className="top-divider">|</span> Help Centre</span></div>
    <header className="main-header">
      <button className="icon-btn mobile-toggle" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Open menu"><Menu/></button>
      <a className="brand" href="#" aria-label="RAMEX Online Shop home"><img className="ramex-logo" src={`${import.meta.env.BASE_URL}ramex-logo.svg`} alt="RAMEX Online Shop — Shop Smart. Live Better."/></a>
      <div className="search-wrap search-wrap-live"><Search size={19}/><input value={search} onFocus={()=>setSearchOpen(true)} onChange={e=>{setSearch(e.target.value);setSearchOpen(true);}} onKeyDown={e=>{if(e.key==="Enter"){setSearchOpen(false);scrollToProducts();}if(e.key==="Escape")setSearchOpen(false);}} placeholder="Search products by name..." aria-label="Search RAMEX products"/><button onClick={()=>{setSearchOpen(false);scrollToProducts();}}>Search</button>{searchOpen&&search.trim().length>=2&&<div className="search-suggestions">{searchMatches.length?searchMatches.map(p=><button key={p.id} type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>{setSearch(p.name);setSearchOpen(false);scrollToProducts();}}><img src={p.image_urls?.[0]||fallbackImage} alt=""/><span><b>{p.name}</b><small>{money(p.price)}</small></span><ArrowRight size={15}/></button>):<div className="search-no-match">No matching products yet. Try another search.</div>}</div>}</div>
      <div className="header-actions">
        <button className="header-action" onClick={()=>user ? openOrders() : setAuthOpen(true)}><UserRound/><span>{user ? (profileName || 'My Account') : 'My Account'}</span></button>
        {user && <button className="header-action notification-trigger" onClick={()=>{setNotificationsOpen(true);loadNotifications();}} aria-label="Notifications"><span className="notification-icon"><Bell/><i>{notifications.filter(n=>!n.read_at).length}</i></span><span>Notifications</span></button>}
        {user && <button className="header-action" onClick={signOut}><LogOut/><span>Sign out</span></button>}
        <button className="header-action cart-trigger" onClick={()=>setCartOpen(true)} aria-label={`Shopping trolley, ${cartCount} items`} title="Shopping trolley"><span className="cart-icon"><ShoppingCart/><i>{cartCount}</i></span></button>
      </div>
    </header>
    <nav className={'category-nav '+(mobileMenu?'show':'')}><div className="nav-inner"><button className="browse-btn" onClick={()=>setMobileMenu(!mobileMenu)}><LayoutGrid size={17}/> Shop by Category <ChevronDown size={15}/></button><a href="#shop">Today's Deals</a><a href="#shop">New Arrivals</a><a href="#track-order">Track Order</a><a href="#trust-centre">Quality & trust</a><a href="#footer">Contact Us</a><span className="nav-promise">Your trusted online shopping destination</span></div></nav>
    <main>
      {flashSalePercent>0&&<section className="ramex-flash-banner"><div><span className="flash-kicker">SEASONAL SPECIAL</span><h2>RAMEX CHRISTMAS FLASH SALE</h2><p>Enjoy {flashSalePercent}% OFF marketplace finds. No code needed — savings are applied automatically at checkout.</p><small>RAMEX-funded offer · Sellers receive their normal agreed proceeds.</small></div><div className="flash-discount">{flashSalePercent}%<span>OFF</span></div></section>}<section className="hero"><div className="hero-copy"><div className="eyebrow"><Sparkles size={15}/> EVERYDAY STYLE, DELIVERED ACROSS KENYA</div><h1>Wear your style.<br/><span>Own your everyday.</span></h1><p>Discover men's footwear, hoodies, fleece jackets and everyday streetwear. Shop fresh looks with convenient delivery across Kenya.</p><div className="hero-buttons"><button className="primary-btn" onClick={scrollToProducts}>Shop the collection <ArrowRight size={17}/></button><a href="#categories" className="secondary-btn">Explore categories</a></div><div className="hero-proof"><span><ShieldCheck/> Carefully selected fashion</span><span><Truck/> Kenya-wide delivery options</span></div><div className="hero-local-note"><MapPin size={15}/> Your everyday fashion destination</div></div><div className="hero-art"><div className="hero-orb orb-one"></div><div className="hero-orb orb-two"></div><img src="https://images.unsplash.com/photo-1607082349566-187342175e2f?auto=format&fit=crop&w=1000&q=90" alt="A selection of shopping bags and gifts"/><div className="float-card"><span className="float-icon"><PackageCheck/></span><span><b>Discover more in one place</b><small>Products from participating businesses</small></span></div><div className="hero-bubble">SHOP<br/><b>SMART</b></div></div></section>
      <section className="fashion-delivery-strip" id="why-ramEx"><span><Truck size={18}/> <b>Same-day delivery in Nairobi</b></span><i></i><span>24–48 hr upcountry delivery via G4S, Wells Fargo & Matatu parcels</span><i></i><span><ShieldCheck size={18}/> Exchange available for wrong sizes</span></section><section className="ramex-trust-centre" id="trust-centre"><div className="ramex-trust-heading"><span className="section-kicker">SHOP WITH MORE CONFIDENCE</span><h2>Quality matters. Trust matters.</h2><p>Here is how RAMEX works to make shopping safer and more transparent. Our approval badge means a listing has passed RAMEX's marketplace review — it is not a laboratory certification or a guarantee against counterfeit goods.</p></div><div className="ramex-trust-grid"><details className="ramex-trust-card"><summary><span className="ramex-trust-icon"><ShieldCheck/></span><span><b>Marketplace-reviewed listings</b><small>What the RAMEX-approved badge means</small></span></summary><p>Products must be submitted by an approved seller and pass the RAMEX listing approval process before appearing in the shop. We review listing information and suitability. Customers should still check the product photos, description, seller details and available options before ordering.</p></details><details className="ramex-trust-card"><summary><span className="ramex-trust-icon"><Store/></span><span><b>Seller accountability</b><small>Who is offering the product?</small></span></summary><p>Seller applications collect business and contact details, including physical shop information, and require acceptance of RAMEX seller terms. RAMEX may request supporting evidence or conduct further checks before approving or retaining a seller.</p></details><details className="ramex-trust-card"><summary><span className="ramex-trust-icon"><Star/></span><span><b>Verified-purchase reviews</b><small>Feedback from delivered orders</small></span></summary><p>Product reviews are restricted to customers whose order for that product has been marked delivered. This helps shoppers distinguish purchase-based feedback from unverified comments.</p></details><details className="ramex-trust-card"><summary><span className="ramex-trust-icon"><PackageCheck/></span><span><b>Order and after-sales support</b><small>Help if something is not right</small></span></summary><p>Sign in to follow order updates and submit an eligible return request. For a wrong size or an item that does not match its listing, contact RAMEX promptly and include clear photos and your order number so the issue can be reviewed.</p></details></div><div className="ramex-trust-note"><b>Our promise:</b> We will keep improving seller checks, listing reviews and customer protection. If you suspect a counterfeit, misleading description or poor-quality item, contact RAMEX before using or altering it.</div></section>
<section className="category-section track-order-section" id="track-order"><div className="section-heading"><div><span className="section-kicker">ORDER UPDATES</span><h2>Track your RAMEX order</h2><p>Follow your order from confirmation to delivery. Sign in to view your personal order updates and courier reference.</p></div><button className="primary-btn" onClick={openOrders}><Truck size={17}/> Track My Order <ArrowRight size={16}/></button></div></section><section className="benefit-row fashion-benefits"><div><Truck/><span><b>Kenya-wide delivery</b><small>Nairobi and upcountry options</small></span></div><div><ShieldCheck/><span><b>Size confidence</b><small>Exchange for wrong sizes</small></span></div><div><Headphones/><span><b>Customer support</b><small>We're here to help</small></span></div><div><Store/><span><b>Curated fashion</b><small>Everyday looks, one store</small></span></div></section>
<section className="featured-shelf" aria-label="Featured products"><div className="featured-shelf-heading"><div><span className="section-kicker">THE LATEST EDIT</span><h2>Featured styles</h2><p>Explore selected pieces from the RAMEX fashion collection.</p></div><button className="text-link" onClick={scrollToProducts}>Shop all products <ArrowRight size={16}/></button></div>{featuredProducts.length?<div className="featured-shelf-grid">{featuredProducts.map(p=><button className="featured-tile" key={p.id} onClick={()=>{setSearch(p.name);setCategory("All Products");scrollToProducts();}}><img src={p.image_urls?.[0]||fallbackImage} alt={p.name}/><span><b>{p.name}</b><strong>{money(salePrice(p.price))}</strong></span><ArrowRight size={17}/></button>)}</div>:<div className="featured-empty">New featured products will appear here as sellers publish approved listings.</div>}</section>\n      <section className="category-section" id="categories"><div className="section-heading"><div><span className="section-kicker">FIND YOUR LOOK</span><h2>Shop fashion categories</h2></div><button className="text-link" onClick={()=>{setCategory('All Products');scrollToProducts();}}>View all categories <ArrowRight size={16}/></button></div><div className="category-grid">{categories.map(({name,icon:Icon})=><button key={name} className={'category-tile '+(category===name?'active':'')} onClick={()=>{setCategory(name);scrollToProducts();}}><span className="category-icon"><Icon/></span><b>{name}</b></button>)}</div></section>
      <section className="products-section" id="shop"><div className="section-heading products-heading"><div><span className="section-kicker">THE RAMEX COLLECTION</span><h2>{category==='All Products'?'Shop all styles':category}</h2><p>Choose your size and colour before adding an item to your bag.</p></div><div className="sort-control"><SlidersHorizontal size={16}/><select value={sort} onChange={e=>setSort(e.target.value)} aria-label="Sort products"><option value="featured">Featured</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option></select><button className="icon-btn" onClick={loadProducts} title="Refresh products"><RefreshCw size={14}/></button></div></div>
        {loadingProducts ? <div className="empty-results"><RefreshCw/><h3>Loading the live catalogue…</h3><p>Connecting to RAMEX inventory.</p></div> : visibleProducts.length ? <div className="product-grid">{visibleProducts.map(p=><article className="product-card" key={p.id}><div className="product-image"><img src={p.image_urls?.[0] || fallbackImage} alt={p.name}/>{p.is_featured&&<span className="product-tag">FEATURED</span>}{flashSalePercent>0&&<span className="flash-product-tag">{flashSalePercent}% OFF</span>}<button className={'wishlist-btn '+(wishlistIds.includes(p.id)?'saved':'')} onClick={()=>toggleWishlist(p.id)} aria-label={wishlistIds.includes(p.id)?'Remove from favourites':'Save to favourites'}><Heart size={17} fill={wishlistIds.includes(p.id)?'currentColor':'none'}/></button></div><div className="product-info"><span className="product-category">{fashionCategory(p) || 'RAMEX Fashion'}</span><span className="ramex-reviewed-tag"><ShieldCheck size={12}/> RAMEX-approved listing</span><h3>{p.name}</h3><div className="rating"><Star size={14} fill="currentColor"/><b>{productRatings[p.id]?productRatings[p.id].average.toFixed(1)+' / 5':'No reviews yet'}</b><span>({productRatings[p.id]?.count||0} reviews · {p.stock_quantity} in stock)</span></div>{productRatings[p.id]?.latest&&<p className="review-snippet">“{productRatings[p.id].latest}”</p>}<div className="price-line">{flashSalePercent>0&&<del>{money(p.price)}</del>}<strong>{money(salePrice(p.price))}</strong>{p.compare_at_price&&p.compare_at_price>p.price&&<del>{money(p.compare_at_price)}</del>}</div><div className="fashion-variant-selects"><label>Size<select value={selectedVariants[p.id]?.size||''} onChange={e=>setSelectedVariants(v=>({...v,[p.id]:{size:e.target.value,colour:v[p.id]?.colour||''}}))}><option value="">Select size</option>{fashionSizes(p).map(size=><option key={size} value={size}>{size}</option>)}</select></label><label>Colour<select value={selectedVariants[p.id]?.colour||''} onChange={e=>setSelectedVariants(v=>({...v,[p.id]:{size:v[p.id]?.size||'',colour:e.target.value}}))}><option value="">Select colour</option>{fashionColors.map(colour=><option key={colour} value={colour}>{colour}</option>)}</select></label></div><div className="product-card-actions"><button className="add-btn add-to-cart-icon" onClick={()=>add(p.id)} aria-label={`Add ${p.name} to trolley`} title="Add selected size and colour to bag"><ShoppingCart size={19}/><span className="add-btn-label">Add</span></button><button className="share-product-btn" onClick={()=>shareProduct(p)} aria-label={`Share ${p.name}`} title="Share product"><Share2 size={18}/><span>Share</span></button></div><button className="text-link review-product-btn" onClick={()=>startReview(p)}>Write a review</button></div></article>)}</div> : <div className="empty-results"><Package/><h3>{products.length===0?'Our catalogue is getting ready':'No products found'}</h3><p>{products.length===0?'No approved products are published yet. Seller applications and product listings will appear here once approved.':'Try another search or choose a different category.'}</p><button className="secondary-btn" onClick={()=>{setSearch('');setCategory('All Products');loadProducts();}}>Refresh catalogue</button></div>}
      </section>
      <SellerAdmin onRequireAuth={()=>{setAuthOpen(true);setAuthMode('signup');}} />
      <section className="newsletter"><div><span className="section-kicker">THE RAMEX UPDATE</span><h2>Good finds, straight to your inbox.</h2><p>Get updates on new arrivals, offers and shopping news.</p></div><div className="newsletter-note">RAMEX marketplace updates are coming soon.</div></section>
    </main>
    <footer id="footer"><div className="footer-main"><div className="footer-brand"><a className="brand" href="#" aria-label="RAMEX Online Shop home"><img className="ramex-logo" src={`${import.meta.env.BASE_URL}ramex-logo.svg`} alt="RAMEX Online Shop — Shop Smart. Live Better."/></a><p>Everyday fashion, footwear and streetwear. Find your fit and get your order delivered across Kenya.</p><div className="footer-location"><MapPin size={16}/> Serving customers across Kenya</div></div><div><h4>Shop fashion</h4><a href="#shop">All styles</a><a href="#categories">Men's footwear</a><a href="#categories">Hoodies & jackets</a></div><div><h4>Customer care</h4><a href="#footer">Contact us</a><a href="#footer">Delivery information</a><a href="#trust-centre">Quality & authenticity</a><a href="#footer">Returns & refunds</a></div><div><h4>My RAMEX</h4><a href="#footer" onClick={e=>{e.preventDefault();openOrders();}}>My orders</a><a href="#shop" onClick={e=>{e.preventDefault();setWishlistOpen(true);}}>My favourites ({wishlistIds.length})</a><a href="#footer" onClick={e=>{e.preventDefault();setAuthOpen(true);}}>My account</a></div><div><h4>Partner & portal access</h4><a href="/seller">Seller portal / seller login</a><a href="/pickup-partner">Apply as a pickup partner</a><a href="/pickup-staff">Pickup staff sign-in</a><a href="/admin">RAMEX administrator sign-in</a></div></div><div className="footer-bottom"><span>© {new Date().getFullYear()} RAMEX Online Shop. All rights reserved.</span><span>Everyday fashion for Kenya <span className="kenya-heart">♥</span></span></div></footer>

    {cartOpen&&<div className="drawer-backdrop" onClick={()=>setCartOpen(false)}><aside className="cart-drawer" onClick={e=>e.stopPropagation()}><div className="drawer-head"><div><span className="section-kicker">YOUR SHOPPING</span><h2>Shopping cart ({cartCount})</h2></div><button className="icon-btn" onClick={()=>setCartOpen(false)}><X/></button></div>{cartCount===0?<div className="cart-empty"><ShoppingCart/><h3>Your cart is waiting</h3><p>Add a few things you love and they'll appear here.</p><button className="primary-btn" onClick={()=>{setCartOpen(false);scrollToProducts();}}>Start shopping</button></div>:<><div className="cart-items">{products.filter(p=>cart[p.id]).map(p=><div className="cart-item" key={p.id}><img src={p.image_urls?.[0]||fallbackImage} alt={p.name}/><div className="cart-item-info"><b>{p.name}</b><small className="cart-variant-note">{selectedVariants[p.id]?.size || 'Size pending'} · {selectedVariants[p.id]?.colour || 'Colour pending'}</small>{flashSalePercent>0&&<del>{money(p.price)}</del>}<strong>{money(salePrice(p.price))}</strong><div className="qty-control"><button onClick={()=>changeQty(p.id,-1)}><Minus size={13}/></button><span>{cart[p.id]}</span><button disabled={cart[p.id]>=Math.min(20,p.stock_quantity)} onClick={()=>changeQty(p.id,1)}><Plus size={13}/></button></div></div><button className="remove-item" onClick={()=>setCart(c=>{const n={...c};delete n[p.id];return n;})}><X size={16}/></button></div>)}</div><div className="cart-summary"><div><span>Subtotal</span><b>{money(cartTotal)}</b></div>{flashSalePercent>0&&<small className="cart-sale-note">You saved {money(cartBaseTotal-cartTotal)} with the RAMEX {flashSalePercent}% Flash Sale.</small>}<small>Delivery fees are calculated for your town at checkout.</small><button className="primary-btn checkout-btn" onClick={()=>{if(!user){setAuthOpen(true);return;}setCheckoutOpen(true);}}>{user?'Proceed to checkout':'Sign in to checkout'} <ArrowRight size={17}/></button><p>Your cart is saved on this device. Product availability is checked again when you place an order.</p></div></>}</aside></div>}

    {authOpen&&<div className="modal-backdrop" onClick={()=>setAuthOpen(false)}><section className="ramex-modal" onClick={e=>e.stopPropagation()}><div className="modal-heading"><div><span className="section-kicker">YOUR RAMEX ACCOUNT</span><h2>{authMode==='login'?'Welcome back':'Create your account'}</h2></div><button className="icon-btn" onClick={()=>setAuthOpen(false)}><X/></button></div><form onSubmit={submitAuth} className="stack-form">{authMode==='signup'&&<label>Full name<input required value={authName} onChange={e=>setAuthName(e.target.value)} placeholder="Your full name"/></label>}<label>Email address<input required type="email" value={authEmail} onChange={e=>setAuthEmail(e.target.value)} placeholder="you@example.com"/></label><label>Password<input required minLength={8} type="password" value={authPassword} onChange={e=>setAuthPassword(e.target.value)} placeholder="At least 8 characters"/></label><button className="primary-btn" disabled={authBusy}>{authBusy?'Please wait…':authMode==='login'?'Sign in':'Create account'}</button></form><p className="modal-switch">{authMode==='login'?'New to RAMEX?':'Already have an account?'} <button onClick={()=>setAuthMode(authMode==='login'?'signup':'login')}>{authMode==='login'?'Create an account':'Sign in'}</button></p></section></div>}

    {checkoutOpen&&<div className="modal-backdrop" onClick={()=>setCheckoutOpen(false)}><section className="ramex-modal checkout-modal" onClick={e=>e.stopPropagation()}><div className="modal-heading"><div><span className="section-kicker">SECURE ORDER DETAILS</span><h2>Delivery or pickup & payment</h2></div><button className="icon-btn" onClick={()=>setCheckoutOpen(false)}><X/></button></div><form className="stack-form" onSubmit={placeOrder}><div className="payment-choice"><b>How would you like to receive your order?</b><label className="payment-option"><input type="radio" name="ramex-fulfilment" checked={fulfilmentMethod==='delivery'} onChange={()=>setFulfilmentMethod('delivery')}/> <span><strong>Home / business delivery</strong><small>Delivered to your address where RAMEX has an active delivery zone.</small></span></label><label className="payment-option"><input type="radio" name="ramex-fulfilment" checked={fulfilmentMethod==='pickup'} onChange={()=>setFulfilmentMethod('pickup')}/> <span><strong>Collect from a RAMEX pickup station</strong><small>Choose a registered station and collect when your order is ready.</small></span></label></div>{fulfilmentMethod==='pickup'?<label>Choose pickup station<select required value={pickupStationId} onChange={e=>setPickupStationId(e.target.value)}><option value="">Select a pickup station</option>{pickupStations.map(s=><option key={s.id} value={s.id}>{s.name} · {s.town}, {s.county}</option>)}</select>{pickupStations.find(s=>s.id===pickupStationId)&&<small className="form-hint">{pickupStations.find(s=>s.id===pickupStationId)?.address}</small>}{pickupStations.length===0&&<small className="form-hint">No pickup stations are currently available. Please choose delivery.</small>}</label>:<>{savedAddresses.length>0&&<label>Use a saved delivery address<select value={selectedAddressId} onChange={e=>chooseSavedAddress(e.target.value)}><option value="">Enter a new address</option>{savedAddresses.map(a=><option key={a.id} value={a.id}>{a.recipient_name} · {a.town}, {a.county}{a.is_default?' (Default)':''}</option>)}</select></label>}</>}<label>Recipient name<input required value={delivery.name} onChange={e=>setDelivery({...delivery,name:e.target.value})}/></label><label>Phone number<input required type="tel" value={delivery.phone} onChange={e=>setDelivery({...delivery,phone:e.target.value})} placeholder="07XX XXX XXX"/></label>{fulfilmentMethod==='delivery'&&<><div className="form-pair"><label>County<input required value={delivery.county} onChange={e=>setDelivery({...delivery,county:e.target.value})} placeholder="e.g. Nairobi"/></label><label>Town<input required value={delivery.town} onChange={e=>setDelivery({...delivery,town:e.target.value})}/></label></div><label>Estate, building & delivery address<textarea required rows={2} value={delivery.address} onChange={e=>setDelivery({...delivery,address:e.target.value})}/></label><label>Delivery instructions (optional)<textarea rows={2} value={delivery.note} onChange={e=>setDelivery({...delivery,note:e.target.value})}/></label><div className="checkout-total"><span>Delivery fee</span><b>{deliveryZoneLoading?'Checking…':deliveryZone?money(Number(deliveryZone.fee)):'Not available for this town'}</b></div>{deliveryZone&&<small className="form-hint">Estimated delivery: {deliveryZone.estimated_days_min}–{deliveryZone.estimated_days_max} days.</small>}{!deliveryZoneLoading&&delivery.county.trim()&&delivery.town.trim()&&!deliveryZone&&<small className="form-hint">This town is not configured yet. Please contact RAMEX or choose a supported delivery town.</small>}<label className="save-address-option"><input type="checkbox" checked={saveAddress} onChange={e=>setSaveAddress(e.target.checked)}/> Save this delivery address to my RAMEX account</label></>}<div className="promo-voucher-box"><b>Promocodes & vouchers</b><p>Apply a RAMEX discount code, gift voucher or both before placing your order.</p><label>Promocode<input value={promoInput} onChange={e=>{setPromoInput(e.target.value.toUpperCase());setDiscountPreview(null);setAppliedPromo('');}} placeholder="e.g. RAMEX10" autoCapitalize="characters"/></label><label>Gift voucher code<input value={voucherInput} onChange={e=>{setVoucherInput(e.target.value.toUpperCase());setDiscountPreview(null);setAppliedVoucher('');}} placeholder="Enter voucher code" autoCapitalize="characters"/></label><div className="promo-actions"><button type="button" className="secondary-btn" onClick={applyCheckoutCodes} disabled={discountBusy}>{discountBusy?'Checking…':'Apply code(s)'}</button>{(appliedPromo||appliedVoucher)&&<button type="button" className="text-link" onClick={clearCheckoutCodes}>Remove</button>}</div>{discountPreview&&<div className="discount-breakdown">{discountPreview.discount_amount>0&&<div><span>RAMEX & promocode savings</span><b>−{money(discountPreview.discount_amount)}</b></div>}{appliedVoucher&&<div><span>Voucher ({appliedVoucher})</span><b>−{money(discountPreview.voucher_amount)}</b></div>}</div>}</div><div className="payment-choice"><b>Choose payment method</b>
      <label className="payment-option"><input type="radio" name="ramex-payment" checked={paymentMethod==='mpesa'} onChange={()=>setPaymentMethod('mpesa')}/> <span><strong>M-Pesa · STK Push</strong><small>A payment prompt will be sent to the phone number above. Enter your M-Pesa PIN to pay.</small></span></label>
      <label className="payment-option"><input type="radio" name="ramex-payment" checked={paymentMethod==='cash_on_delivery'} onChange={()=>setPaymentMethod('cash_on_delivery')}/> <span><strong>Cash on Delivery</strong><small>Pay when your order arrives.</small></span></label>
      <label className="payment-option payment-option-disabled"><input type="radio" name="ramex-payment" disabled/> <span><strong>Debit / Credit Card · Coming soon</strong><small>Secure card payments are being prepared for Kenya.</small></span></label></div><div className="checkout-total"><span>Order total</span><b>{money(checkoutPayable)}</b></div><button type="button" className="whatsapp-order-btn" onClick={sendWhatsAppOrder}><span>Send order details on WhatsApp</span><small>+254 769 529 801 · Confirm order with our team</small></button><button className="primary-btn" disabled={checkoutBusy||(fulfilmentMethod==='delivery'&&(deliveryZoneLoading||!deliveryZone))||(fulfilmentMethod==='pickup'&&(!pickupStationId||pickupStations.length===0))}>{checkoutBusy?'Processing…':fulfilmentMethod==='delivery'&&deliveryZoneLoading?'Checking delivery…':fulfilmentMethod==='delivery'&&!deliveryZone?'Delivery unavailable for this town':fulfilmentMethod==='pickup'&&!pickupStationId?'Choose a pickup station':checkoutPayable===0?'Confirm voucher-covered order':paymentMethod==='mpesa'?'Pay with M-Pesa · '+money(checkoutPayable):'Place order · Cash on delivery · '+money(checkoutPayable)}</button></form></section></div>}

    {wishlistOpen&&<div className="modal-backdrop" onClick={()=>setWishlistOpen(false)}><section className="ramex-modal orders-modal" onClick={e=>e.stopPropagation()}><div className="modal-heading"><div><span className="section-kicker">YOUR SAVED PICKS</span><h2>My favourites</h2></div><button className="icon-btn" onClick={()=>setWishlistOpen(false)}><X/></button></div>{products.filter(p=>wishlistIds.includes(p.id) && fashionCategory(p) !== null).length?<div className="product-grid">{products.filter(p=>wishlistIds.includes(p.id) && fashionCategory(p) !== null).map(p=><article className="product-card" key={p.id}><div className="product-image"><img src={p.image_urls?.[0]||fallbackImage} alt={p.name}/></div><div className="product-info"><h3>{p.name}</h3>{flashSalePercent>0&&<del>{money(p.price)}</del>}<strong>{money(salePrice(p.price))}</strong><button className="add-btn add-to-cart-icon" onClick={()=>{add(p.id);setWishlistOpen(false);}} aria-label={`Add ${p.name} to trolley`} title="Add to trolley"><ShoppingCart size={19}/></button><button className="text-link" onClick={()=>toggleWishlist(p.id)}>Remove from favourites</button></div></article>)}</div>:<div className="empty-results"><Heart/><h3>No saved favourites yet</h3><p>Tap the heart on a product to save it here.</p></div>}</section></div>}

    {reviewTarget&&<div className="modal-backdrop" onClick={()=>setReviewTarget(null)}><section className="ramex-modal" onClick={e=>e.stopPropagation()}><div className="modal-heading"><div><span className="section-kicker">VERIFIED PURCHASE</span><h2>Review {reviewTarget.name}</h2></div><button className="icon-btn" onClick={()=>setReviewTarget(null)}><X/></button></div><form className="stack-form" onSubmit={submitReview}><label>Rating<select value={reviewRating} onChange={e=>setReviewRating(Number(e.target.value))}><option value={5}>★★★★★ — Excellent</option><option value={4}>★★★★☆ — Good</option><option value={3}>★★★☆☆ — Average</option><option value={2}>★★☆☆☆ — Below expectations</option><option value={1}>★☆☆☆☆ — Poor</option></select></label><label>Your review<textarea rows={4} maxLength={1000} value={reviewText} onChange={e=>setReviewText(e.target.value)} placeholder="Share your experience with this product…"/></label><small className="form-hint">Only customers with a delivered order can submit a review. One review per product per customer.</small><button className="primary-btn" disabled={reviewBusy}>{reviewBusy?'Submitting…':'Submit review'}</button></form></section></div>}

    {notificationsOpen&&<div className="modal-backdrop" onClick={()=>setNotificationsOpen(false)}><section className="ramex-modal orders-modal notifications-modal" onClick={e=>e.stopPropagation()}><div className="modal-heading"><div><span className="section-kicker">YOUR RAMEX ACCOUNT</span><h2>Notifications</h2><small>{notifications.filter(n=>!n.read_at).length} unread updates</small></div><div className="orders-actions"><button className="text-link" onClick={markAllNotificationsRead}>Mark all read</button><button className="icon-btn" onClick={()=>setNotificationsOpen(false)}><X/></button></div></div>{notifications.length?<div className="notification-list">{notifications.map(n=><article className={'notification-item '+(!n.read_at?'unread':'')} key={n.id}><div className="notification-item-head"><b>{n.title}</b><small>{new Date(n.created_at).toLocaleString('en-KE',{dateStyle:'medium',timeStyle:'short'})}</small></div><p>{n.message}</p>{!n.read_at&&<button className="text-link" onClick={()=>markNotificationRead(n.id)}>Mark as read</button>}</article>)}</div>:<div className="empty-results"><Bell/><h3>No notifications yet</h3><p>Order confirmations and status updates will appear here.</p></div>}</section></div>}

    {returnTarget&&<div className="modal-backdrop" onClick={()=>setReturnTarget(null)}><section className="ramex-modal" onClick={e=>e.stopPropagation()}><div className="modal-heading"><div><span className="section-kicker">CUSTOMER CARE</span><h2>Request a return</h2><small>{returnTarget.order_number}</small></div><button className="icon-btn" onClick={()=>setReturnTarget(null)}><X/></button></div><form className="stack-form" onSubmit={submitReturn}><label>Reason for return<select value={returnReason} onChange={e=>setReturnReason(e.target.value)}><option value="damaged">Item arrived damaged</option><option value="wrong_item">Wrong item received</option><option value="missing_item">Item or parts missing</option><option value="not_as_described">Not as described</option><option value="other">Other reason</option></select></label><label>More details (optional)<textarea rows={4} maxLength={1500} value={returnDetails} onChange={e=>setReturnDetails(e.target.value)} placeholder="Describe the issue and the outcome you are requesting."/></label><small className="form-hint">Returns are reviewed under the RAMEX returns policy. Submitting a request does not automatically issue a refund.</small><button className="primary-btn" disabled={returnBusy}>{returnBusy?'Submitting…':'Submit return request'}</button></form></section></div>}

    {ordersOpen&&<div className="modal-backdrop" onClick={()=>setOrdersOpen(false)}><section className="ramex-modal orders-modal" onClick={e=>e.stopPropagation()}><div className="modal-heading"><div><span className="section-kicker">CUSTOMER ACCOUNT</span><h2>My orders</h2></div><div className="orders-actions"><button className="secondary-btn refresh-orders" onClick={openOrders}><RefreshCw size={14}/> Refresh</button><button className="icon-btn" onClick={()=>setOrdersOpen(false)}><X/></button></div></div><section className="saved-addresses"><h3>Saved delivery addresses</h3>{savedAddresses.length?savedAddresses.map(a=><div className="saved-address-row" key={a.id}><span><b>{a.recipient_name}</b><small>{a.phone} · {a.town}, {a.county} · {[a.estate,a.building].filter(Boolean).join(', ')}</small></span>{a.is_default&&<em>Default</em>}<button className="danger-btn" onClick={async()=>{const {error}=await supabase!.from('customer_addresses').delete().eq('id',a.id);if(error)setNotice(error.message);else{setSavedAddresses(xs=>xs.filter(x=>x.id!==a.id));setNotice('Saved address removed.');}}}>Remove</button></div>):<p>No saved addresses yet. Save one during checkout for faster future orders.</p>}</section>{orderLoading?<p>Loading your orders…</p>:orders.length?<div className="order-list">{orders.map(o=>{const stages=['placed','confirmed','processing','shipped','delivered'];const terminal=['cancelled','refunded'].includes(o.order_status);const stageIndex=stages.indexOf(o.order_status);return <article className="order-card" key={o.id}><div className="order-card-head"><div><b>{o.order_number}</b><small>Placed {new Date(o.created_at).toLocaleDateString('en-KE',{day:'numeric',month:'short',year:'numeric'})}</small></div><div className="order-total"><strong>{money(o.total_amount)}</strong><span className={'order-status status-'+o.payment_status}>{o.payment_status.replace(/_/g,' ')}</span></div></div><div className="order-detail-grid"><span><small>{o.fulfilment_method==='pickup'?'Pickup at':'Delivery to'}</small><b>{o.fulfilment_method==='pickup'?(o.pickup_stations?.[0]?.name||'RAMEX pickup station'):(o.recipient_name||'Customer')} · {o.phone||'—'}</b><small>{o.fulfilment_method==='pickup'?[o.pickup_stations?.[0]?.address,o.pickup_stations?.[0]?.town,o.pickup_stations?.[0]?.county].filter(Boolean).join(', '):[o.delivery_address,o.town,o.county].filter(Boolean).join(', ')}</small></span><span><small>Payment</small><b>{(o.payment_method||'').replace(/_/g,' ')||'—'}</b><small>Order status: {o.order_status.replace(/_/g,' ')}</small><small>Delivery fee: {money(Number(o.delivery_fee||0))}</small></span></div>{(Number(o.discount_amount||0)>0||Number(o.voucher_amount||0)>0)&&<div className="order-discounts">{Number(o.discount_amount||0)>0&&<span>Promocode {o.discount_code||''}: −{money(Number(o.discount_amount))}</span>}{Number(o.voucher_amount||0)>0&&<span>Voucher {o.voucher_code||''}: −{money(Number(o.voucher_amount))}</span>}</div>}{terminal?<div className={'order-terminal '+o.order_status}>{o.order_status==='cancelled'?'This order was cancelled.':'This order has been refunded.'}</div>:<div className="tracking-timeline">{stages.map((stage,i)=><div className={'tracking-step '+(stageIndex>=i?'complete':'')} key={stage}><span className="tracking-dot">{stageIndex>=i?'✓':i+1}</span><small>{stage[0].toUpperCase()+stage.slice(1)}</small></div>)}</div>}{o.tracking_number&&<div className="tracking-number"><Truck size={15}/> Tracking reference: <b>{o.tracking_number}</b></div>}{o.fulfilment_method==='pickup'&&<div className="order-item-tracking"><b>Pickup instructions</b><small>Bring your order number and the phone number used at checkout. The pickup team will verify your details before handing over the parcel.</small>{(o.pickup_events||[]).map(ev=><div key={ev.event_type}><span>{ev.event_type.replace(/_/g,' ')}<small>{new Date(ev.created_at).toLocaleString('en-KE')}</small></span>{ev.notes&&<small>{ev.notes}</small>}</div>)}</div>}{Boolean(o.order_items?.length)&&<div className="order-item-tracking"><b>Items & seller updates</b>{(o.order_items ?? []).map(item=><div key={item.id}><span>{item.product_name} × {item.quantity}<small>{(item.fulfillment_status||'pending').replace(/_/g,' ')}</small></span>{item.supplier_tracking_number&&<small>Tracking: {item.supplier_tracking_number}</small>}</div>)}</div>}{(()=>{const request=returnRequests.find(r=>r.order_id===o.id);return request?<div className="order-terminal">Return request: {request.status.replace(/_/g,' ')}</div>:o.order_status==='delivered'&&o.payment_status==='paid'?<button className="secondary-btn" onClick={()=>{setReturnTarget(o);setReturnReason('damaged');setReturnDetails('');}}>Request return / refund</button>:null})()}</article>})}</div>:<div className="empty-results"><Package/><h3>No orders yet</h3><p>Your placed orders will appear here.</p></div>}</section></div>}
    <button type="button" className="ramex-app-float" onClick={()=>setAppInfoOpen(true)} aria-label="Get the RAMEX app"><span className="ramex-app-float-icon"><Smartphone size={20}/></span><span className="ramex-app-float-copy"><b>Get RAMEX App</b><small>Android app download</small></span><ArrowRight size={17}/></button>
    {appInfoOpen&&<div className="modal-backdrop ramex-app-backdrop" onClick={()=>setAppInfoOpen(false)}><section className="ramex-modal ramex-app-modal" role="dialog" aria-modal="true" aria-labelledby="ramex-app-title" onClick={e=>e.stopPropagation()}><button type="button" className="icon-btn ramex-app-close" onClick={()=>setAppInfoOpen(false)} aria-label="Close"><X size={18}/></button><span className="ramex-app-modal-icon"><Smartphone size={30}/></span><span className="section-kicker">RAMEX MOBILE</span><h2 id="ramex-app-title">RAMEX for Android</h2><p>Install the RAMEX shopping app on your Android phone. This first release is a test build; your orders and account continue to use the secure RAMEX online service.</p><a className="primary-btn" href="https://github.com/rooneyogongo343-web/RAMEXONLINESHOP/releases/latest/download/app-debug.apk" target="_blank" rel="noreferrer">Download Android APK</a><button type="button" className="secondary-btn" onClick={()=>setAppInfoOpen(false)}>Continue shopping on the website</button></section></div>}
        {notice&&<div className="toast"><span>{notice}</span><button onClick={()=>setNotice('')}><X size={15}/></button></div>}
  </div>;
}

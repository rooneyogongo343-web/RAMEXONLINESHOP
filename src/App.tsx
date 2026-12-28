import { useMemo, useState } from 'react';
import { Search, ShoppingCart, UserRound, Menu, Heart, ChevronDown, Truck, ShieldCheck, Headphones, MapPin, Plus, Minus, X, ArrowRight, PackageCheck, Store, SlidersHorizontal, Star, Smartphone, Shirt, House, Sparkles, Dumbbell, Baby, BookOpen, Watch, LayoutGrid } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';

type Product = { id: number; name: string; category: string; price: number; oldPrice?: number; rating: number; reviews: number; image: string; tag?: string; };
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

const products: Product[] = [
  { id: 1, name: 'Wireless Bluetooth Headphones', category: 'Electronics', price: 2499, oldPrice: 3499, rating: 4.8, reviews: 124, image: 'https://images.unsplash.com/photo-1505594861731-4f7b2c8b9a1b?auto=format&fit=crop&w=700&q=85', tag: 'BESTSELLER' },
  { id: 2, name: 'Classic Everyday Sneakers', category: 'Fashion', price: 2890, oldPrice: 3990, rating: 4.6, reviews: 86, image: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=700&q=85', tag: 'SALE' },
  { id: 3, name: 'Modern Minimalist Wrist Watch', category: 'Fashion', price: 1950, rating: 4.7, reviews: 59, image: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=700&q=85' },
  { id: 4, name: 'Premium Home Coffee Maker', category: 'Home & Living', price: 6499, oldPrice: 7999, rating: 4.5, reviews: 42, image: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=700&q=85', tag: 'POPULAR' },
  { id: 5, name: 'Smart Fitness Watch', category: 'Electronics', price: 3799, oldPrice: 4999, rating: 4.4, reviews: 103, image: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=700&q=85' },
  { id: 6, name: 'Everyday Travel Backpack', category: 'Fashion', price: 2200, rating: 4.6, reviews: 71, image: 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=700&q=85' },
  { id: 7, name: 'Elegant Living Room Lamp', category: 'Home & Living', price: 3150, rating: 4.3, reviews: 28, image: 'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=700&q=85' },
  { id: 8, name: 'Wireless Portable Speaker', category: 'Electronics', price: 1850, oldPrice: 2400, rating: 4.7, reviews: 94, image: 'https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?auto=format&fit=crop&w=700&q=85', tag: 'DEAL' }
];
const categories = [
  { name: 'All Products', icon: LayoutGrid }, { name: 'Electronics', icon: Smartphone }, { name: 'Fashion', icon: Shirt },
  { name: 'Home & Living', icon: House }, { name: 'Beauty', icon: Sparkles }, { name: 'Sports', icon: Dumbbell },
  { name: 'Baby & Kids', icon: Baby }, { name: 'Books', icon: BookOpen }, { name: 'Accessories', icon: Watch }
];
const money = (value: number) => 'KSh ' + value.toLocaleString('en-KE');

export default function App() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All Products');
  const [cart, setCart] = useState<Record<number, number>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [notice, setNotice] = useState('');
  const [sort, setSort] = useState('featured');
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const visibleProducts = useMemo(() => {
    let list = products.filter(p => (category === 'All Products' || p.category === category) && p.name.toLowerCase().includes(search.toLowerCase()));
    if (sort === 'low') list = [...list].sort((a,b) => a.price-b.price);
    if (sort === 'high') list = [...list].sort((a,b) => b.price-a.price);
    if (sort === 'rating') list = [...list].sort((a,b) => b.rating-a.rating);
    return list;
  }, [category, search, sort]);
  const cartCount = Object.values(cart).reduce((a,b) => a+b, 0);
  const cartTotal = products.reduce((sum,p) => sum + p.price*(cart[p.id] || 0), 0);
  const add = (id: number) => { setCart(c => ({...c, [id]: (c[id] || 0)+1})); setNotice('Added to your cart'); window.setTimeout(() => setNotice(''), 2200); };
  const changeQty = (id: number, delta: number) => setCart(c => { const next = {...c, [id]: Math.max(0, (c[id] || 0)+delta)}; if (!next[id]) delete next[id]; return next; });
  const scrollToProducts = () => document.getElementById('shop')?.scrollIntoView({behavior:'smooth'});

  return <div className="site-shell">
    <div className="top-strip"><span>Welcome to RAMEX — your everyday marketplace</span><span className="top-right"><Truck size={14}/> Delivery across Kenya <span className="top-divider">|</span> Help Centre</span></div>
    <header className="main-header">
      <button className="icon-btn mobile-toggle" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Open menu"><Menu/></button>
      <a className="brand" href="#" aria-label="RAMEX Online Shop home"><img className="ramex-logo" src={`${import.meta.env.BASE_URL}ramex-logo.svg`} alt="RAMEX Online Shop — Shop Smart. Live Better."/></a>
      <div className="search-wrap"><Search size={19}/><input value={search} onChange={e=>{setSearch(e.target.value); if(e.target.value) scrollToProducts();}} placeholder="Search products, brands and categories..."/><button onClick={scrollToProducts}>Search</button></div>
      <div className="header-actions"><button className="header-action" onClick={()=>setNotice('Customer accounts will be enabled when Supabase is connected.')}><UserRound/><span>My Account</span></button><button className="header-action cart-trigger" onClick={()=>setCartOpen(true)}><span className="cart-icon"><ShoppingCart/><i>{cartCount}</i></span><span>Cart</span></button></div>
    </header>
    <nav className={'category-nav '+(mobileMenu?'show':'')}><div className="nav-inner"><button className="browse-btn" onClick={()=>setMobileMenu(!mobileMenu)}><LayoutGrid size={17}/> Shop by Category <ChevronDown size={15}/></button><a href="#shop">Today's Deals</a><a href="#shop">New Arrivals</a><a href="#why-ramEx">Why RAMEX</a><a href="#footer">Contact Us</a><span className="nav-promise">Your trusted online shopping destination</span></div></nav>

    <main>
      <section className="hero">
        <div className="hero-copy"><div className="eyebrow"><Sparkles size={15}/> THE SMARTER WAY TO SHOP</div><h1>Everything you need.<br/><span>Delivered with ease.</span></h1><p>Discover great finds across electronics, fashion, home essentials and more — all in one convenient marketplace.</p><div className="hero-buttons"><button className="primary-btn" onClick={scrollToProducts}>Start Shopping <ArrowRight size={17}/></button><a href="#categories" className="secondary-btn">Explore categories</a></div><div className="hero-proof"><span><ShieldCheck/> Secure shopping</span><span><Truck/> Kenya-wide delivery</span></div></div>
        <div className="hero-art"><div className="hero-orb orb-one"></div><div className="hero-orb orb-two"></div><img src="https://images.unsplash.com/photo-1607082349566-187342175e2f?auto=format&fit=crop&w=1000&q=90" alt="Shopping bags and gifts"/><div className="float-card"><span className="float-icon"><PackageCheck/></span><span><b>Shop with confidence</b><small>Simple. Convenient. Reliable.</small></span></div><div className="hero-bubble">RAMEX<br/><b>FINDS</b></div></div>
      </section>
      <section className="benefit-row" id="why-ramEx"><div><Truck/><span><b>Delivery across Kenya</b><small>Convenient delivery options</small></span></div><div><ShieldCheck/><span><b>Shopping you can trust</b><small>Clear product information</small></span></div><div><Headphones/><span><b>Customer support</b><small>We're here to help</small></span></div><div><Store/><span><b>Growing marketplace</b><small>More choices in one place</small></span></div></section>

      <section className="category-section" id="categories"><div className="section-heading"><div><span className="section-kicker">FIND YOUR FAVOURITES</span><h2>Shop by category</h2></div><button className="text-link" onClick={()=>{setCategory('All Products');scrollToProducts();}}>View all categories <ArrowRight size={16}/></button></div><div className="category-grid">{categories.map(({name,icon:Icon})=><button key={name} className={'category-tile '+(category===name?'active':'')} onClick={()=>{setCategory(name);scrollToProducts();}}><span className="category-icon"><Icon/></span><b>{name}</b></button>)}</div></section>

      <section className="products-section" id="shop"><div className="section-heading products-heading"><div><span className="section-kicker">HANDPICKED FOR YOU</span><h2>{category==='All Products'?'Popular right now':category}</h2><p>Explore products picked for everyday living.</p></div><div className="sort-control"><SlidersHorizontal size={16}/><select value={sort} onChange={e=>setSort(e.target.value)} aria-label="Sort products"><option value="featured">Featured</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option><option value="rating">Top rated</option></select></div></div>
        {visibleProducts.length ? <div className="product-grid">{visibleProducts.map(p=><article className="product-card" key={p.id}><div className="product-image"><img src={p.image} alt={p.name}/>{p.tag&&<span className="product-tag">{p.tag}</span>}<button className="wish-btn" aria-label="Save product" onClick={()=>setNotice('Sign in to save your favourite products.')}><Heart size={18}/></button></div><div className="product-info"><span className="product-category">{p.category}</span><h3>{p.name}</h3><div className="rating"><Star size={14} fill="currentColor"/><b>{p.rating}</b><span>({p.reviews} reviews)</span></div><div className="price-line"><strong>{money(p.price)}</strong>{p.oldPrice&&<del>{money(p.oldPrice)}</del>}</div><button className="add-btn" onClick={()=>add(p.id)}><Plus size={16}/> Add to cart</button></div></article>)}</div> : <div className="empty-results"><Search/><h3>No products found</h3><p>Try another search or choose a different category.</p><button className="secondary-btn" onClick={()=>{setSearch('');setCategory('All Products');}}>Clear filters</button></div>}
      </section>
      <section className="seller-banner"><div className="seller-icon"><Store/></div><div><span className="section-kicker">GROW WITH RAMEX</span><h2>Have products to sell?</h2><p>We're building a marketplace that connects customers with great products and sellers across Kenya.</p></div><button className="seller-btn" onClick={()=>setNotice('Seller registration will open when marketplace accounts are activated.')}>Become a seller <ArrowRight size={16}/></button></section>
      <section className="newsletter"><div><span className="section-kicker">THE RAMEX UPDATE</span><h2>Good finds, straight to your inbox.</h2><p>Get updates on new arrivals, offers and shopping news.</p></div><form onSubmit={e=>{e.preventDefault();setSubscribed(true);}}><input type="email" required placeholder="Enter your email address" value={email} onChange={e=>setEmail(e.target.value)}/><button className="primary-btn">Subscribe <ArrowRight size={16}/></button>{subscribed&&<small className="success-msg">Thanks for your interest! Newsletter signup will activate with the backend.</small>}</form></section>
    </main>
    <footer id="footer"><div className="footer-main"><div className="footer-brand"><a className="brand" href="#" aria-label="RAMEX Online Shop home"><img className="ramex-logo" src={`${import.meta.env.BASE_URL}ramex-logo.svg`} alt="RAMEX Online Shop — Shop Smart. Live Better."/></a><p>Your everyday marketplace. Discover more, shop conveniently and get what you need delivered across Kenya.</p><div className="footer-location"><MapPin size={16}/> Serving customers across Kenya</div></div><div><h4>Shop</h4><a href="#shop">All products</a><a href="#categories">Categories</a><a href="#shop">Today's deals</a><a href="#shop">New arrivals</a></div><div><h4>Customer care</h4><a href="#footer">Contact us</a><a href="#footer">Delivery information</a><a href="#footer">Returns & refunds</a><a href="#footer">FAQs</a></div><div><h4>Sell on RAMEX</h4><a href="#footer" onClick={e=>{e.preventDefault();setNotice('Seller registration is coming soon.');}}>Become a seller</a><a href="#footer">Seller guidelines</a><a href="#footer">Partner with us</a></div></div><div className="footer-bottom"><span>© {new Date().getFullYear()} RAMEX Online Shop. All rights reserved.</span><span>Made for shoppers across Kenya <span className="kenya-heart">♥</span></span></div></footer>

    {cartOpen&&<div className="drawer-backdrop" onClick={()=>setCartOpen(false)}><aside className="cart-drawer" onClick={e=>e.stopPropagation()}><div className="drawer-head"><div><span className="section-kicker">YOUR SHOPPING</span><h2>Shopping cart ({cartCount})</h2></div><button className="icon-btn" onClick={()=>setCartOpen(false)}><X/></button></div>{cartCount===0?<div className="cart-empty"><ShoppingCart/><h3>Your cart is waiting</h3><p>Add a few things you love and they'll appear here.</p><button className="primary-btn" onClick={()=>{setCartOpen(false);scrollToProducts();}}>Start shopping</button></div>:<><div className="cart-items">{products.filter(p=>cart[p.id]).map(p=><div className="cart-item" key={p.id}><img src={p.image} alt={p.name}/><div className="cart-item-info"><b>{p.name}</b><strong>{money(p.price)}</strong><div className="qty-control"><button onClick={()=>changeQty(p.id,-1)}><Minus size={13}/></button><span>{cart[p.id]}</span><button onClick={()=>changeQty(p.id,1)}><Plus size={13}/></button></div></div><button className="remove-item" onClick={()=>setCart(c=>{const n={...c};delete n[p.id];return n;})}><X size={16}/></button></div>)}</div><div className="cart-summary"><div><span>Subtotal</span><b>{money(cartTotal)}</b></div><small>Delivery fees are calculated at checkout.</small><button className="primary-btn checkout-btn" onClick={()=>setNotice('Checkout will be activated after Supabase and payment integration are configured.')}>Proceed to checkout <ArrowRight size={17}/></button><p>Secure checkout · Kenya-wide delivery</p></div></>}</aside></div>}
    {notice&&<div className="toast"><span>{notice}</span><button onClick={()=>setNotice('')}><X size={15}/></button></div>}
  </div>;
}
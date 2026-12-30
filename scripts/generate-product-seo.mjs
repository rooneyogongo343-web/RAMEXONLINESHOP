import fs from 'node:fs';
import path from 'node:path';

const siteUrl = 'https://ramexonlineshop.co.ke';
const supabaseUrl = process.env.VITE_SUPABASE_URL;
const anonKey = process.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !anonKey) {
  throw new Error('Product SEO generation requires the public Supabase URL and anon key.');
}

const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[ch]));
const slugify = value => String(value || 'product')
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'product';
const fashionProduct = product => {
  const source = String(product.name || '').toLowerCase() + ' ' +
    String(product.categories?.name || '').toLowerCase();
  return /shoe|sneaker|trainer|boot|loafer|sandal|slide|footwear|hoodie|fleece|sweatshirt|pullover|jacket|bomber|windbreaker|puffer|coat|cap|hat|belt|wallet|sunglasses|bag|backpack|watch|accessor|t[ -]?shirt|\btee\b|shirt|trouser|jogger|cargo|jean|denim|shorts|tracksuit|sweatpant|sweater|knitwear|vest|streetwear|apparel|clothing/.test(source);
};

const endpoint = new URL('/rest/v1/products', supabaseUrl);
endpoint.search = new URLSearchParams({
  select: 'id,name,description,price,compare_at_price,stock_quantity,image_urls,is_featured,categories(name)',
  status: 'eq.approved',
  stock_quantity: 'gt.0',
  order: 'created_at.desc',
  limit: '1000'
}).toString();

const response = await fetch(endpoint, {
  headers: { apikey: anonKey, Authorization: 'Bearer ' + anonKey }
});
if (!response.ok) {
  throw new Error('Could not retrieve the public approved product catalogue for SEO pages: ' + response.status + ' ' + await response.text());
}
const rows = await response.json();
const products = rows.filter(fashionProduct);
const dist = path.resolve('dist');
const template = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const urls = [
  { loc: siteUrl + '/', changefreq: 'daily', priority: '1.0' },
  { loc: siteUrl + '/recruitment/', changefreq: 'monthly', priority: '0.5' }
];

for (const product of products) {
  const slug = slugify(product.name) + '-' + product.id;
  const route = '/products/' + slug + '/';
  const canonical = siteUrl + route;
  const title = String(product.name) + ' | RAMEX Online Shop Kenya';
  const description = String(product.description || ('Shop ' + product.name + ' on RAMEX Online Shop in Kenya. Check availability and order online.')).replace(/\s+/g, ' ').slice(0, 300);
  const image = Array.isArray(product.image_urls) ? product.image_urls[0] : '';
  let html = template;
  html = html.replace('<head>', '<head>\n    <base href="/">');
  html = html.replace(/<title>[\s\S]*?<\/title>/, '<title>' + escapeHtml(title) + '</title>');
  html = html.replace(/<link rel="canonical" href="[^"]*"\s*\/>/, '<link rel="canonical" href="' + escapeHtml(canonical) + '" />');
  html = html.replace(/<meta name="description" content="[^"]*"\s*\/>/, '<meta name="description" content="' + escapeHtml(description) + '" />');
  html = html.replace(/<meta property="og:type" content="[^"]*"\s*\/>/, '<meta property="og:type" content="product" />');
  html = html.replace(/<meta property="og:title" content="[^"]*"\s*\/>/, '<meta property="og:title" content="' + escapeHtml(title) + '" />');
  html = html.replace(/<meta property="og:description" content="[^"]*"\s*\/>/, '<meta property="og:description" content="' + escapeHtml(description) + '" />');
  html = html.replace(/<meta property="og:url" content="[^"]*"\s*\/>/, '<meta property="og:url" content="' + escapeHtml(canonical) + '" />');
  html = html.replace(/<meta name="twitter:title" content="[^"]*"\s*\/>/, '<meta name="twitter:title" content="' + escapeHtml(title) + '" />');
  html = html.replace(/<meta name="twitter:description" content="[^"]*"\s*\/>/, '<meta name="twitter:description" content="' + escapeHtml(description) + '" />');
  if (image) html = html.replace('</head>', '<meta property="og:image" content="' + escapeHtml(image) + '" />\n    <meta name="twitter:image" content="' + escapeHtml(image) + '" />\n    </head>');
  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description,
    image: image ? [image] : undefined,
    sku: product.id,
    brand: { '@type': 'Brand', name: 'RAMEX' },
    offers: {
      '@type': 'Offer',
      url: canonical,
      priceCurrency: 'KES',
      price: Number(product.price),
      availability: Number(product.stock_quantity) > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition'
    }
  };
  html = html.replace('</head>', '<script type="application/ld+json">' + JSON.stringify(structuredData).replace(/</g, '\\u003c') + '</script>\n    </head>');
  const output = path.join(dist, route.slice(1), 'index.html');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, html);
  urls.push({ loc: canonical, changefreq: 'daily', priority: '0.8' });
}

const xmlEscape = value => String(value).replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'
}[ch]));
const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls.map(item => '  <url>\n    <loc>' + xmlEscape(item.loc) + '</loc>\n    <changefreq>' + item.changefreq + '</changefreq>\n    <priority>' + item.priority + '</priority>\n  </url>').join('\n') +
  '\n</urlset>\n';
fs.writeFileSync(path.join(dist, 'sitemap.xml'), sitemap);
console.log('Generated ' + products.length + ' public product SEO pages and a sitemap with ' + urls.length + ' URLs.');

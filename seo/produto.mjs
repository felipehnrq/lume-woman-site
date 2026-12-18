const origin = 'https://lumewoman.com.br';
const path = '/produto/vestido-molecotton-marinho';
const productId = 'fa2ddfee-a5cc-418c-afca-da0be55424ba';

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => entities[char]);

async function publicProduct(env, fetcher) {
  const url = new URL('/rest/v1/produtos', env.CATALOG_URL);
  url.search = new URLSearchParams({
    id: 'eq.' + productId, publicado: 'eq.true',
    select: 'nome,descricao,preco,produto_imagens(caminho,ordem),produto_tamanhos(tamanho,ordem)',
    'produto_imagens.order': 'ordem.asc,id.asc', 'produto_tamanhos.order': 'ordem.asc,tamanho.asc'
  });
  const response = await fetcher(url, { headers: { apikey: env.CATALOG_PUBLIC_KEY }, signal: AbortSignal.timeout(7000) });
  if (!response.ok) throw new Error('Catálogo indisponível');
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('Resposta inesperada');
  const p = rows[0];
  if (!p) return null;
  const photos = p.produto_imagens.map(photo => photo.caminho).filter(key =>
    typeof key === 'string' && key && !key.startsWith('/') && !key.includes('..')
  ).map(key => env.CATALOG_URL + '/storage/v1/object/public/Produtos/' + key.split('/').map(encodeURIComponent).join('/'));
  if (!p.nome || !photos.length || p.preco == null || !Number.isFinite(Number(p.preco)) || Number(p.preco) < 0) return null;
  return { name: p.nome, description: p.descricao || '', price: Number(p.preco), photos,
    sizes: p.produto_tamanhos.map(row => row.tamanho).filter(Boolean) };
}

function productPage(product) {
  const { name, description, price, photos, sizes } = product;
  const canonical = origin + path;
  const displayPrice = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(price);
  const schema = { '@context': 'https://schema.org', '@type': 'Product', name, image: photos,
    ...(description && { description }), offers: { '@type': 'Offer', url: canonical,
      priceCurrency: 'BRL', price: price.toFixed(2), availability: 'https://schema.org/' + (sizes.length ? 'InStock' : 'OutOfStock') } };
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(name)} | Lume Woman</title><meta name="description" content="${escape(description || name + ' da Lume Woman. Consulte fotos, preço e tamanhos.')}">
<link rel="canonical" href="${canonical}"><link rel="stylesheet" href="/politicas/politicas.css"><link rel="stylesheet" href="/marca.css">
<style>.product-layout{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);align-items:start;gap:clamp(1.5rem,5vw,4rem)}.product-layout img{display:block;width:100%;height:auto;margin-bottom:1rem}.product-layout h1{font:normal clamp(2.2rem,5vw,4rem)/1.05 Georgia,serif}.product-layout .price{font-size:1.45rem}.product-layout a{color:inherit}.product-layout .choose{display:inline-block;padding:.8rem 1.2rem;background:#3d302d;color:white;text-decoration:none}.description{white-space:pre-line}@media(max-width:680px){.product-layout{grid-template-columns:1fr}}</style>
<script type="application/ld+json">${JSON.stringify(schema).replaceAll('<','\\u003c')}</script></head>
<body><header class="head"><div class="head-inner"><a class="brand" href="/" aria-label="Página inicial Lume Woman"><span class="lume-wordmark"><span class="lume-wordmark-script">Lume</span><span class="lume-wordmark-sub">WOMAN</span></span></a><a class="back" href="/catalogo">Voltar ao catálogo</a></div></header>
<main class="wrap product-layout"><div><img src="${escape(photos[0])}" alt="${escape(name)}"></div><div><h1>${escape(name)}</h1><p class="price">${escape(displayPrice)}</p><p class="description">${escape(description)}</p>
${sizes.length ? `<p>Tamanhos disponíveis: ${sizes.map(escape).join(', ')}</p><a class="choose" href="/catalogo#peca-${productId}">Escolher tamanho</a>` : '<p>Indisponível no momento.</p><a href="/catalogo">Ver outras peças</a>'}
<p><a href="/politicas/entregas">Entregas</a> · <a href="/politicas/trocas">Trocas e devoluções</a></p></div>
${photos.slice(1).map((photo,i)=>`<img loading="lazy" src="${escape(photo)}" alt="${escape(name)} — foto ${i+2}">`).join('')}</main></body></html>`;
}

export async function handle(request, env, fetcher = fetch) {
  const url = new URL(request.url);
  if (url.pathname !== path && url.pathname !== '/sitemap.xml') return env.ASSETS.fetch(request);
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin' };
  if (url.origin !== origin) headers['X-Robots-Tag'] = 'noindex';
  const reply = (body, status, type) => new Response(request.method === 'HEAD' ? null : body,
    { status, headers: { ...headers, 'Content-Type': type + '; charset=utf-8' } });
  if (!['GET', 'HEAD'].includes(request.method)) {
    headers.Allow = 'GET, HEAD';
    return reply('Método não permitido.', 405, 'text/plain');
  }
  try {
    const product = await publicProduct(env, fetcher);
    if (url.pathname === '/sitemap.xml') {
      const asset = await env.ASSETS.fetch(new Request(url.origin + '/sitemap.xml'));
      if (!asset.ok) throw new Error('Sitemap indisponível');
      const base = await asset.text();
      if (!base.includes('</urlset>')) throw new Error('Sitemap inválido');
      const xml = product ? base.replace('</urlset>', '  <url><loc>' + origin + path + '</loc></url>\n</urlset>') : base;
      return reply(xml, 200, 'application/xml');
    }
    if (!product) return reply('Esta peça não está no catálogo.', 404, 'text/plain');
    return reply(productPage(product), 200, 'text/html');
  } catch {
    headers['Retry-After'] = '120';
    if (url.pathname === '/sitemap.xml') return env.ASSETS.fetch(request);
    return reply('Catálogo temporariamente indisponível. Tente novamente em instantes.', 503, 'text/plain');
  }
}
export default { fetch: (request, env) => handle(request, env) };

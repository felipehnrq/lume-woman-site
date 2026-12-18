import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const host = 'https://lumewoman.com.br';
const policies = ['entregas', 'pagamentos', 'privacidade', 'trocas'];
const sitemap = readFileSync('site/sitemap.xml', 'utf8');
for (const file of ['index.html', 'catalogo.html', ...policies.map(name => 'politicas/' + name + '.html')]) {
  const path = 'site/' + file;
  let html = readFileSync(path, 'utf8');
  html = html.replace(/href="(?:\.\.\/)?index\.html(?=[#"])/g, 'href="/')
    .replace(/href="catalogo\.html(?=[#"])/g, 'href="/catalogo')
    .replace(/href="(?:politicas\/)?(entregas|pagamentos|privacidade|trocas)\.html"/g, 'href="/politicas/$1"');
  if (file.startsWith('politicas/')) {
    html = html.replace('<meta name="robots" content="noindex,nofollow,noarchive"/>', '')
      .replace('<div class="info-banner">', '<div class="info-banner" data-nosnippet>');
  }
  const route = file === 'index.html' ? '/' : '/' + file.replace(/\.html$/, '');
  assert(html.includes('<link rel="canonical" href="' + host + route + '"/>'), 'Canonical ausente: ' + file);
  assert(sitemap.includes('<loc>' + host + route + '</loc>'), 'URL fora do sitemap: ' + file);
  assert(!/noindex/i.test(html), 'noindex em produção: ' + file);
  writeFileSync(path, html);
}
appendFileSync('site/_headers', '\n/admin/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n/admin\n  X-Robots-Tag: noindex, nofollow, noarchive\n');
const context = { window: {} };
runInNewContext(readFileSync('admin/supabase-config.js', 'utf8'), context);
const settings = context.window.LUME_SUPABASE;
assert(/^https:\/\/[\w-]+\.supabase\.co$/.test(settings.url));
assert(settings.publishableKey.startsWith('sb_publishable_'));
writeFileSync('wrangler.producao.generated.json', JSON.stringify({
  name: 'lumewoman', compatibility_date: '2026-11-01', main: 'seo/produto.mjs',
  assets: { directory: './site', binding: 'ASSETS', run_worker_first: ['/produto/vestido-molecotton-marinho', '/sitemap.xml'] },
  vars: { CATALOG_URL: settings.url, CATALOG_PUBLIC_KEY: settings.publishableKey },
  keep_vars: true
}));

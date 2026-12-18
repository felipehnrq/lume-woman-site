import assert from 'node:assert/strict';
import test from 'node:test';
import { handle } from './produto.mjs';

const base = 'https://lumewoman.com.br';
const pilot = '/produto/vestido-molecotton-marinho';
const env = { CATALOG_URL: 'https://catalog.example', CATALOG_PUBLIC_KEY: 'public',
  ASSETS: { fetch: () => new Response('<urlset></urlset>') } };
const row = {nome:'Vestido <Marinho>', descricao:'Detalhe', preco:'179.90',
  produto_imagens:[{caminho:'roupas/foto 1.jpg'}], produto_tamanhos:[{tamanho:'M'}]};
const run = (path, rows, options) => handle(new Request(base + path, options), env, async url => {
  assert.equal(url.searchParams.get('publicado'), 'eq.true');
  assert.equal(url.searchParams.get('id'), 'eq.fa2ddfee-a5cc-418c-afca-da0be55424ba');
  return Response.json(rows);
});

test('produto público e navegável sem JavaScript', async () => {
  const res = await run(pilot,[row]);
  assert.equal(res.status,200);
  const html = await res.text();
  assert.match(html, /<h1>Vestido &lt;Marinho&gt;<\/h1>/);
  assert.ok(html.includes('href="' + base + pilot + '"'));
  assert.match(html,/foto%201.jpg/);
  assert.match(html,/href="\/catalogo#peca-/);
  const data = JSON.parse(html.match(/application\/ld\+json">([^]*?)<\/script>/)[1]);
  assert.equal(data.offers.price,'179.90');
  assert.equal(data.name,row.nome);
});
test('sitemap inclui somente piloto publicado; esgotamento não exclui a página', async () => {
  assert.ok((await (await run('/sitemap.xml',[row])).text()).includes(pilot));
  assert.ok(!(await (await run('/sitemap.xml',[])).text()).includes(pilot));
  assert.equal((await run(pilot,[])).status,404);
  assert.match(await (await run(pilot,[{...row,produto_tamanhos:[]}])).text(),/OutOfStock/);
});
test('falha temporária, HEAD e demais rotas', async () => {
  assert.equal((await handle(new Request(base + pilot),env,async()=>new Response(null,{status:502}))).status,503);
  assert.equal(await (await run(pilot,[row],{method:'HEAD'})).text(),'');
  assert.equal(await (await run('/catalogo',[])).text(),'<urlset></urlset>');
});

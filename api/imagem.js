/* Andala estúdio.AI · imagens com FLUX.1-schnell (Vercel)
   Opção A (grátis, recomendada): Cloudflare Workers AI. Variáveis na Vercel: CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_API_TOKEN (permissão Workers AI).
   VÁRIAS CONTAS Cloudflare (cada conta grátis tem 10.000 neurônios/dia): variável CLOUDFLARE_CONTAS com pares ID:TOKEN separados por vírgula ou por linha.
   Quando uma conta fica sem cota (ou falha), o estúdio passa sozinho para a próxima e, se todas falharem, usa o Pollinations.
   Opção B (pago, créditos do Hugging Face): HF_TOKEN. Se a A estiver configurada, é usada primeiro e a B fica de reserva.
   Opção C (sem chave, devagar): Pollinations clássico (image.pollinations.ai): ~1 imagem a cada 45 s por IP, até 768 px, pode ter marca pequena. Usada por último (desligue com POLLINATIONS=off).
   NUNCA ponha chaves no código.
   Opcionais: ACCESS_CODE (o mesmo das outras rotas), HF_IMG_MODEL (padrão black-forest-labs/FLUX.1-schnell),
              HF_IMG_PROVIDER (fal-ai | nebius; padrão: tenta os dois).
   Pedido:  POST { code, prompt, w, h, seed }  ->  bytes da imagem (image/jpeg ou image/png)
   Estado:  GET  -> { ok, modelo, metodo }  (não mostra a chave) */
const crypto = require('crypto');
const conta = require('./_conta.js');
const token = () => String(process.env.HF_TOKEN || process.env.HUGGINGFACE_API_KEY || process.env.HF_API_KEY || process.env.HUGGING_FACE_HUB_TOKEN || '').replace(/^["']|["']$/g, '').trim();
const modelo = () => String(process.env.HF_IMG_MODEL || 'black-forest-labs/FLUX.1-schnell').trim();
const cfId1 = () => { const v = String(process.env.CLOUDFLARE_ACCOUNT_ID || process.env.CF_ACCOUNT_ID || '').trim(); const m = v.match(/[0-9a-f]{32}/i); return m ? m[0] : v; }; // aceita também texto colado por engano: usa só os 32 caracteres do ID
const cfTk1 = () => String(process.env.CLOUDFLARE_API_TOKEN || process.env.CF_API_TOKEN || '').replace(/^["']|["']$/g, '').trim();
/* lista de contas: a principal (CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN) + as de CLOUDFLARE_CONTAS ("id:token" separados por vírgula, ponto e vírgula ou linha) */
function contasCF() {
  const L = [], vistos = new Set();
  const add = (id, tk) => { id = String(id || '').trim(); tk = String(tk || '').replace(/^["']|["']$/g, '').trim(); if (id && tk && !vistos.has(id + tk)) { vistos.add(id + tk); L.push({ id, tk, k: id.slice(0, 6) + '…' + tk.slice(-3) }); } };
  add(cfId1(), cfTk1());
  const re = /([0-9a-f]{32})\s*[:=]\s*([A-Za-z0-9_.\-]{20,})/gi; let m;
  const t = String(process.env.CLOUDFLARE_CONTAS || '');
  while ((m = re.exec(t))) add(m[1], m[2]);
  return L;
}
const temCF = () => contasCF().length > 0;
const CFST = {}; let RR = 0;   // estado por conta (vale enquanto a instância estiver ativa): { off: até quando fica de fora }
const proxMeiaNoiteUTC = () => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 1); }; // a cota da Cloudflare reinicia às 00:00 UTC
let BOM = null, HFOFF = 0; // nome do método que funcionou por último (vale enquanto a instância estiver ativa)

function igual(a, b) { const A = Buffer.from(String(a)), B = Buffer.from(String(b)); return A.length === B.length && crypto.timingSafeEqual(A, B); }
function json(res, status, o) { res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(o)); }
const snap = n => Math.max(256, Math.min(1280, Math.round((parseInt(n, 10) || 768) / 16) * 16));

const R = 'https://router.huggingface.co/';
const b64 = s => Buffer.from(String(s).replace(/^data:[^,]*,/, ''), 'base64');
const METODOS = [
  { nome: 'fal-ai', url: () => R + 'fal-ai/fal-ai/flux/schnell',
    corpo: (p, w, h, s) => ({ prompt: p, image_size: { width: w, height: h }, num_inference_steps: 4, seed: s, sync_mode: true, enable_safety_checker: true }),
    le: async (r, j) => j && j.images && j.images[0] ? (/^data:/.test(j.images[0].url || '') ? b64(j.images[0].url) : j.images[0].url) : null },
  { nome: 'nebius', url: () => R + 'nebius/v1/images/generations',
    corpo: (p, w, h, s) => ({ model: 'black-forest-labs/flux-schnell', prompt: p, width: w, height: h, num_inference_steps: 4, seed: s, response_format: 'b64_json' }),
    le: async (r, j) => j && j.data && j.data[0] ? (j.data[0].b64_json ? b64(j.data[0].b64_json) : j.data[0].url || null) : null }
];

async function tentarCF(c, p, varia, ms) {
  const r = await fetch('https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(c.id) + '/ai/run/@cf/black-forest-labs/flux-1-schnell', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + c.tk, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: p.slice(0, 2000) + (varia ? ', alternative composition and different angle, variation ' + (varia % 97) : ''), steps: 4 }),
    signal: AbortSignal.timeout(ms)
  });
  const txt = await r.text().catch(() => '');
  let j = null; try { j = JSON.parse(txt); } catch (e) { j = null; }
  const img = j && j.result && j.result.image;
  if (r.ok && img) return { ok: true, buf: Buffer.from(img, 'base64'), tipo: 'image/jpeg' };
  const er = j && j.errors && j.errors[0];
  const msg = String((er && (er.message || er.code)) || (j && j.message) || txt || '').replace(/\s+/g, ' ').slice(0, 160);
  let status = r.status;
  if (/allocation|neurons|limit|quota/i.test(msg) && status !== 401 && status !== 403) status = 429;
  return { ok: false, status, msg };
}

async function tentarPol(p, seed, ms) {
  const r = await fetch('https://image.pollinations.ai/prompt/' + encodeURIComponent(p.slice(0, 700)) + '?width=576&height=1024&nologo=true&seed=' + seed, { signal: AbortSignal.timeout(ms) });
  const ct = String(r.headers.get('content-type') || '');
  if (r.ok && /^image\//i.test(ct)) return { ok: true, buf: Buffer.from(await r.arrayBuffer()), tipo: ct.split(';')[0] };
  const txt = await r.text().catch(() => '');
  return { ok: false, status: r.status, msg: txt.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').slice(0, 140), pol: true };
}

async function tentar(m, tk, p, w, h, seed, ms) {
  const r = await fetch(m.url(modelo()), {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json', Accept: 'image/png, image/jpeg, application/json' },
    body: JSON.stringify(m.corpo(p, w, h, seed, modelo())),
    signal: AbortSignal.timeout(ms)
  });
  const ct = String(r.headers.get('content-type') || '');
  if (r.ok && /^image\//i.test(ct)) return { ok: true, buf: Buffer.from(await r.arrayBuffer()), tipo: ct.split(';')[0] };
  const txt = await r.text().catch(() => '');
  let j = null; try { j = JSON.parse(txt); } catch (e) { j = null; }
  if (r.ok) {
    let v = null; try { v = await m.le(r, j); } catch (e) { v = null; }
    if (Buffer.isBuffer(v)) return { ok: true, buf: v, tipo: 'image/jpeg' };
    if (typeof v === 'string' && /^https:\/\//.test(v)) {
      const q = await fetch(v, { signal: AbortSignal.timeout(15000) });
      if (q.ok) return { ok: true, buf: Buffer.from(await q.arrayBuffer()), tipo: String(q.headers.get('content-type') || 'image/jpeg').split(';')[0] };
    }
    return { ok: false, status: 502, msg: 'resposta sem imagem' };
  }
  const msg = String((j && (j.error && (j.error.message || j.error) || j.message || j.detail)) || txt || '').replace(/\s+/g, ' ').slice(0, 160);
  return { ok: false, status: r.status, msg, espera: j && j.estimated_time };
}

async function gerar(p, w, h, seed, fonte, varia) {
  let espera = false;
  const fim = Date.now() + 52000, falhas = [], prov = String(process.env.HF_IMG_PROVIDER || '').toLowerCase();
  const passos = [];
  const todasCF = contasCF(), agora0 = Date.now();
  const livres = todasCF.filter(c => !(CFST[c.k] && CFST[c.k].off > agora0));
  if (livres.length) {   // gira entre as contas para gastar por igual; tenta até CF_TENTATIVAS (padrão 3) por imagem
    const ini = RR++ % livres.length, max = Math.max(1, parseInt(process.env.CF_TENTATIVAS, 10) || 3);
    for (let k = 0; k < Math.min(livres.length, max); k++) { const c = livres[(ini + k) % livres.length]; passos.push({ nome: 'cloudflare', conta: c, rot: todasCF.length > 1 ? '#' + (todasCF.indexOf(c) + 1) : '', f: ms => tentarCF(c, p, varia, ms) }); }
  } else if (todasCF.length) falhas.push('cloudflare 429 (todas as contas sem cota até 00:00 UTC)');
  if (token() && Date.now() > HFOFF) {
    let ms = METODOS.slice();
    if (prov) ms = ms.filter(m => m.nome === prov);
    else if (BOM) ms.sort((a, b) => (b.nome === BOM) - (a.nome === BOM));
    ms.forEach(m => passos.push({ nome: m.nome, f: t => tentar(m, token(), p, w, h, seed, t) }));
  }
  if (String(process.env.POLLINATIONS || '').toLowerCase() !== 'off') passos.push({ nome: 'pollinations', f: t => tentarPol(p, seed, t) });
  if (fonte === 'cloudflare' || fonte === 'pollinations') { const f = passos.filter(x => x.nome === fonte); passos.length = 0; f.forEach(x => passos.push(x)); if (!f.length) return { ok: false, tipo: 'semchave', status: 500, falhas: [fonte === 'cloudflare' ? 'cloudflare: o servidor não tem CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_API_TOKEN (ou falta o Redeploy)' : 'pollinations desligada (POLLINATIONS=off)'] }; }
  else if (BOM && passos.length > 1) passos.sort((a, b) => (b.nome === BOM) - (a.nome === BOM));
  const polAtivo = passos.some(x => x.nome === 'pollinations');
  for (const ps of passos) {
    for (let t = 0; t < 2; t++) {
      const resta = fim - Date.now() - (ps.nome !== 'pollinations' && polAtivo ? 20000 : 0);   // guarda tempo para o Pollinations não ficar sem vez
      if (resta < 4000) break;
      let o;
      try { o = await ps.f(Math.min(resta, ps.nome === 'cloudflare' ? 22000 : 30000)); }
      catch (e) { o = { ok: false, status: 504, msg: /timeout|abort/i.test(String(e && e.name || e)) ? 'demorou demais' : String((e && e.message) || e).slice(0, 100) }; }
      if (o.ok) { if (ps.conta) delete CFST[ps.conta.k]; BOM = ps.nome; o.metodo = ps.nome; o.falhas = falhas; return o; }
      if (ps.conta) { const st = o.status; CFST[ps.conta.k] = { off: Date.now() + ((st === 429 || st === 402) ? Math.max(60000, proxMeiaNoiteUTC() - Date.now()) : (st === 401 || st === 403) ? 3600000 : 60000) }; }
      falhas.push(ps.nome + (ps.rot || '') + ' ' + o.status + (o.msg ? ' (' + o.msg.slice(0, 110) + ')' : ''));
      if ((o.status === 402 || o.status === 429) && ps.nome !== 'cloudflare' && ps.nome !== 'pollinations') HFOFF = Date.now() + 600000;
      if (o.pol && (o.status === 402 || o.status === 429)) { espera = true; break; }
      if (o.status === 401 || o.status === 403) break;           // chave deste método recusada: tenta o próximo
      if (o.status === 402 || o.status === 429) break;           // sem cota/créditos neste método: tenta o próximo
      if (o.status === 503 && t === 0 && !ps.conta) { await new Promise(r => setTimeout(r, Math.min(9000, Math.max(2500, (o.espera || 4) * 1000)))); continue; }
      break;
    }
  }
  if (espera && !falhas.some(x => /^cloudflare(#\d+)? (402|429)/.test(x))) return { ok: false, tipo: 'espera', status: 503, falhas };
  const alguma = f => falhas.some(x => / (402|429) /.test(x));
  const tipo = alguma() ? 'cota' : falhas.some(x => / (401|403) /.test(x)) ? 'chave' : 'falha';
  return { ok: false, tipo, status: tipo === 'cota' ? 429 : tipo === 'chave' ? 401 : 502, falhas };
}

module.exports = async (req, res) => {
  try {
    if (req.method === 'GET') return json(res, 200, { ok: !!(token() || temCF() || String(process.env.POLLINATIONS || '').toLowerCase() !== 'off'), modelo: modelo(), metodo: BOM, cloudflare: temCF(), contas_cloudflare: contasCF().length, contas_sem_cota: contasCF().filter(c => CFST[c.k] && CFST[c.k].off > Date.now()).length, hf: !!token() });
    if (req.method !== 'POST') return json(res, 405, { erro: 'Método não permitido.' });
    if (!token() && !temCF() && String(process.env.POLLINATIONS || '').toLowerCase() === 'off') return json(res, 500, { erro: 'O servidor ainda não tem chave de imagens: crie CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_API_TOKEN (grátis) na Vercel e faça Redeploy.', tipo: 'semchave' });
    let b = req.body;
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
    if (!b || typeof b !== 'object') return json(res, 400, { erro: 'Pedido inválido.' });
    const CODE = process.env.ACCESS_CODE;
    if (CODE && !igual(b.code || '', CODE)) return json(res, 401, { erro: 'Código de acesso incorreto.' });
    if (!(await conta.exigir(req, res))) return; // login + bilhete de vídeo (só se as contas estiverem ativas)
    const prompt = String(b.prompt || '').replace(/\u0000/g, '').trim().slice(0, 900);
    if (prompt.length < 3) return json(res, 400, { erro: 'Falta a descrição da imagem.' });
    const w = snap(b.w || 720), h = snap(b.h || 1280), seed = Math.abs(parseInt(b.seed, 10) || 0) % 2147483647 || Math.floor(Math.random() * 2147483647);
    const fonte = String(b.fonte || 'auto').toLowerCase();
    const o = await gerar(prompt, w, h, seed, fonte, Math.abs(parseInt(b.seed, 10) || 0));
    if (!o.ok) {
      const txt = o.tipo === 'chave' ? 'O serviço de imagens recusou a chave. Confira CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_API_TOKEN (permissão Workers AI) e faça Redeploy.'
        : o.tipo === 'espera' ? 'O serviço gratuito (Pollinations) só dá 1 imagem a cada 45 s. A aguardar e tentar de novo.'
        : o.tipo === 'cota' ? 'A cota grátis de imagens de hoje acabou (ou não há créditos). Amanhã volta; entretanto o estúdio usa o desenho por código.'
        : 'Não consegui gerar a imagem agora.';
      return json(res, o.status, { erro: txt + ' [' + o.falhas.join('; ') + ']', tipo: o.tipo });
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', o.tipo || 'image/jpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Andala-Metodo', o.metodo);
    if (o.falhas && o.falhas.length) res.setHeader('X-Andala-Falhas', encodeURIComponent(o.falhas.join('; ').slice(0, 400)));
    res.end(o.buf);
  } catch (e) {
    console.error('imagem.js falhou:', e);
    if (!res.headersSent) json(res, 500, { erro: 'Erro interno: ' + String((e && e.message) || e).slice(0, 200) });
  }
};
module.exports.config = { maxDuration: 60 };

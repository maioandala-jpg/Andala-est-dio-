/* Andala estúdio.AI · imagens com FLUX.1-schnell via Hugging Face (Vercel)
   Variável obrigatória na Vercel: HF_TOKEN (token do Hugging Face com permissão "Inference Providers"). NUNCA ponha a chave no código.
   Opcionais: ACCESS_CODE (o mesmo das outras rotas), HF_IMG_MODEL (padrão black-forest-labs/FLUX.1-schnell),
              HF_IMG_PROVIDER (hf-inference | together | fal-ai | nebius; padrão: tenta todos e lembra o que funcionou).
   Pedido:  POST { code, prompt, w, h, seed }  ->  bytes da imagem (image/jpeg ou image/png)
   Estado:  GET  -> { ok, modelo, metodo }  (não mostra a chave) */
const crypto = require('crypto');
const token = () => String(process.env.HF_TOKEN || process.env.HUGGINGFACE_API_KEY || process.env.HF_API_KEY || process.env.HUGGING_FACE_HUB_TOKEN || '').replace(/^["']|["']$/g, '').trim();
const modelo = () => String(process.env.HF_IMG_MODEL || 'black-forest-labs/FLUX.1-schnell').trim();
let BOM = null; // nome do método que funcionou por último (vale enquanto a instância estiver ativa)

function igual(a, b) { const A = Buffer.from(String(a)), B = Buffer.from(String(b)); return A.length === B.length && crypto.timingSafeEqual(A, B); }
function json(res, status, o) { res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(o)); }
const snap = n => Math.max(256, Math.min(1280, Math.round((parseInt(n, 10) || 768) / 16) * 16));

const R = 'https://router.huggingface.co/';
const b64 = s => Buffer.from(String(s).replace(/^data:[^,]*,/, ''), 'base64');
const METODOS = [
  { nome: 'hf-inference', url: m => R + 'hf-inference/models/' + m,
    corpo: (p, w, h, s, m) => ({ inputs: p, parameters: { width: w, height: h, num_inference_steps: 4, seed: s } }),
    le: async (r, j) => null },
  { nome: 'together', url: () => R + 'together/v1/images/generations',
    corpo: (p, w, h, s, m) => ({ model: m, prompt: p, width: w, height: h, steps: 4, n: 1, seed: s, response_format: 'base64' }),
    le: async (r, j) => j && j.data && j.data[0] ? (j.data[0].b64_json ? b64(j.data[0].b64_json) : j.data[0].url ? j.data[0].url : null) : null },
  { nome: 'fal-ai', url: () => R + 'fal-ai/fal-ai/flux/schnell',
    corpo: (p, w, h, s) => ({ prompt: p, image_size: { width: w, height: h }, num_inference_steps: 4, seed: s, sync_mode: true, enable_safety_checker: true }),
    le: async (r, j) => j && j.images && j.images[0] ? (/^data:/.test(j.images[0].url || '') ? b64(j.images[0].url) : j.images[0].url) : null },
  { nome: 'nebius', url: () => R + 'nebius/v1/images/generations',
    corpo: (p, w, h, s) => ({ model: 'black-forest-labs/flux-schnell', prompt: p, width: w, height: h, num_inference_steps: 4, seed: s, response_format: 'b64_json' }),
    le: async (r, j) => j && j.data && j.data[0] ? (j.data[0].b64_json ? b64(j.data[0].b64_json) : j.data[0].url || null) : null }
];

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

async function gerar(p, w, h, seed) {
  const tk = token(), fim = Date.now() + 52000, prov = String(process.env.HF_IMG_PROVIDER || '').toLowerCase();
  let ordem = METODOS.slice();
  if (prov) ordem = ordem.filter(m => m.nome === prov).concat(ordem.filter(m => m.nome !== prov && false));
  else if (BOM) ordem.sort((a, b) => (b.nome === BOM) - (a.nome === BOM));
  const falhas = [];
  for (const m of ordem) {
    for (let t = 0; t < 2; t++) {
      const resta = fim - Date.now();
      if (resta < 4000) break;
      let o;
      try { o = await tentar(m, tk, p, w, h, seed, Math.min(resta, 28000)); }
      catch (e) { o = { ok: false, status: 504, msg: /timeout|abort/i.test(String(e && e.name || e)) ? 'demorou demais' : String((e && e.message) || e).slice(0, 100) }; }
      if (o.ok) { BOM = m.nome; o.metodo = m.nome; return o; }
      falhas.push(m.nome + ' ' + o.status + (o.msg ? ' (' + o.msg.slice(0, 110) + ')' : ''));
      if (o.status === 401 || o.status === 403) return { ok: false, tipo: 'chave', status: 401, falhas };
      if (o.status === 402 || o.status === 429) return { ok: false, tipo: 'cota', status: 429, falhas };
      if (o.status === 503 && t === 0) { await new Promise(r => setTimeout(r, Math.min(9000, Math.max(2500, (o.espera || 4) * 1000)))); continue; }
      break;
    }
  }
  return { ok: false, tipo: 'falha', status: 502, falhas };
}

module.exports = async (req, res) => {
  try {
    if (req.method === 'GET') return json(res, 200, { ok: !!token(), modelo: modelo(), metodo: BOM });
    if (req.method !== 'POST') return json(res, 405, { erro: 'Método não permitido.' });
    if (!token()) return json(res, 500, { erro: 'O servidor ainda não tem a chave do Hugging Face: crie HF_TOKEN na Vercel e faça Redeploy.', tipo: 'semchave' });
    let b = req.body;
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
    if (!b || typeof b !== 'object') return json(res, 400, { erro: 'Pedido inválido.' });
    const CODE = process.env.ACCESS_CODE;
    if (CODE && !igual(b.code || '', CODE)) return json(res, 401, { erro: 'Código de acesso incorreto.' });
    const prompt = String(b.prompt || '').replace(/\u0000/g, '').trim().slice(0, 900);
    if (prompt.length < 3) return json(res, 400, { erro: 'Falta a descrição da imagem.' });
    const w = snap(b.w || 720), h = snap(b.h || 1280), seed = Math.abs(parseInt(b.seed, 10) || 0) % 2147483647 || Math.floor(Math.random() * 2147483647);
    const o = await gerar(prompt, w, h, seed);
    if (!o.ok) {
      const txt = o.tipo === 'chave' ? 'O Hugging Face recusou a chave (HF_TOKEN). Crie um token com permissão "Make calls to Inference Providers" e faça Redeploy.'
        : o.tipo === 'cota' ? 'A cota grátis do Hugging Face acabou ou há limite de pedidos. Espere um pouco ou veja a cota em huggingface.co/settings/billing.'
        : 'Não consegui gerar a imagem agora.';
      return json(res, o.status, { erro: txt + ' [' + o.falhas.join('; ') + ']', tipo: o.tipo });
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', o.tipo || 'image/jpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Andala-Metodo', o.metodo);
    res.end(o.buf);
  } catch (e) {
    console.error('imagem.js falhou:', e);
    if (!res.headersSent) json(res, 500, { erro: 'Erro interno: ' + String((e && e.message) || e).slice(0, 200) });
  }
};
module.exports.config = { maxDuration: 60 };

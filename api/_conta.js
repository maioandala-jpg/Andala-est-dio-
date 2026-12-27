/* Andala Estúdio · contas, limite diário e bilhetes de vídeo (Firebase Auth + Firestore, sem pacotes)
   Só fica ATIVO se existirem na Vercel: FIREBASE_PROJECT_ID e FIREBASE_SERVICE_ACCOUNT.
   Sem elas, o estúdio funciona como antes (sem login), para não quebrar nada.

   Variáveis (todas na Vercel, nunca no código):
     FIREBASE_PROJECT_ID        id do projeto Firebase (ex.: andala-estudio)
     FIREBASE_SERVICE_ACCOUNT   JSON da conta de serviço (pode ser colado em base64)
     FIREBASE_WEB_CONFIG        JSON da "configuração web" do Firebase (a tela usa para o login com Google)
     ADMIN_EMAILS               e-mails sem limite, separados por vírgula (o seu)
     ADMIN_KEY                  senha do dono (mín. 12 caracteres): entra sem Google e sem limite, em qualquer aparelho
     VIDEOS_POR_DIA             limite por pessoa por dia (padrão 5)
     VIDEOS_POR_DIA_TOTAL       limite de todas as pessoas juntas por dia (padrão 150), protege a sua cota
     CHAMADAS_POR_VIDEO         chamadas de IA permitidas dentro de 1 bilhete (padrão 150)
     BILHETE_MIN                validade do bilhete em minutos (padrão 45)
     FUSO_HORAS                 horas em relação ao UTC para virar o dia (padrão 2 = Maputo)
     CONTA_SEGREDO              (opcional) segredo para assinar bilhetes; sem ele usa a chave da conta de serviço

   Como funciona: o utilizador entra com Google. Antes de usar a IA (voz, roteiro, imagens), o estúdio pede
   um BILHETE: isso gasta 1 vídeo do dia. O bilhete vale alguns minutos e um número máximo de chamadas.
   Todas as rotas de IA exigem login + bilhete, por isso o limite não pode ser contornado pelo navegador. */
const crypto = require('crypto');

const PID = () => String(process.env.FIREBASE_PROJECT_ID || '').trim();
const num = (v, d) => { const n = parseInt(v, 10); return n > 0 ? n : d; };
const LIM = () => num(process.env.VIDEOS_POR_DIA, 5);
const LIMG = () => num(process.env.VIDEOS_POR_DIA_TOTAL, 150);
const CHAM = () => num(process.env.CHAMADAS_POR_VIDEO, 150);
const MIN = () => num(process.env.BILHETE_MIN, 45);
const FUSO = () => { const n = parseInt(process.env.FUSO_HORAS, 10); return Number.isFinite(n) ? n : 2; };
const COL = 'andala_uso';

function conta() {
  const t = String(process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  if (!t) return null;
  try {
    const j = JSON.parse(t.startsWith('{') ? t : Buffer.from(t, 'base64').toString('utf8'));
    if (j && j.client_email && j.private_key) { j.private_key = String(j.private_key).replace(/\\n/g, '\n'); return j; }
  } catch (e) { /* inválida */ }
  return null;
}
const ativa = () => !!(PID() && conta());
const admins = () => String(process.env.ADMIN_EMAILS || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
const chaveDono = () => String(process.env.ADMIN_KEY || '').trim();
const igualDono = v => {
  const k = chaveDono(); if (k.length < 12 || !v) return false;
  const h = x => crypto.createHash('sha256').update(String(x)).digest();
  return crypto.timingSafeEqual(h(k), h(v));
};
const dia = () => new Date(Date.now() + FUSO() * 3600e3).toISOString().slice(0, 10);
const b64u = b => Buffer.from(b).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const fromB64u = s => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
class Falha extends Error { constructor(status, msg, conta) { super(msg); this.status = status; this.conta = conta; } }

/* ---------- verificação do token de login (Firebase ID token, RS256) ---------- */
let CERTS = { t: 0, v: null };
async function certs() {
  if (CERTS.v && Date.now() < CERTS.t) return CERTS.v;
  const r = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
  if (!r.ok) throw new Falha(503, 'Não consegui validar o login agora. Tente de novo.');
  const v = await r.json(); CERTS = { t: Date.now() + 3600e3, v }; return v;
}
async function verificar(idt) {
  const p = String(idt || '').split('.');
  if (p.length !== 3) throw new Falha(401, 'Faça login com Google para continuar.', 'login');
  let h, c;
  try { h = JSON.parse(fromB64u(p[0]).toString('utf8')); c = JSON.parse(fromB64u(p[1]).toString('utf8')); } catch (e) { throw new Falha(401, 'Login inválido. Entre de novo.', 'login'); }
  if (h.alg !== 'RS256' || !h.kid) throw new Falha(401, 'Login inválido. Entre de novo.', 'login');
  const cs = await certs();
  const pem = cs[h.kid];
  if (!pem) { CERTS = { t: 0, v: null }; throw new Falha(401, 'Login expirado. Entre de novo.', 'login'); }
  const ok = crypto.createVerify('RSA-SHA256').update(p[0] + '.' + p[1]).verify(pem, fromB64u(p[2]));
  const agora = Math.floor(Date.now() / 1000);
  if (!ok || c.aud !== PID() || c.iss !== 'https://securetoken.google.com/' + PID() || !c.sub || c.exp < agora || c.iat > agora + 300)
    throw new Falha(401, 'Login expirado. Entre de novo.', 'login');
  const email = String(c.email || '').toLowerCase();
  return { uid: String(c.sub), email, nome: c.name || '', admin: !!email && c.email_verified !== false && admins().includes(email) };
}

/* ---------- Firestore (REST, com a conta de serviço) ---------- */
let TK = { t: 0, v: '' };
async function acesso() {
  if (TK.v && Date.now() < TK.t) return TK.v;
  const sa = conta(), ag = Math.floor(Date.now() / 1000), uri = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const cab = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const cor = b64u(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: uri, iat: ag, exp: ag + 3600 }));
  const sig = b64u(crypto.createSign('RSA-SHA256').update(cab + '.' + cor).sign(sa.private_key));
  const r = await fetch(uri, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + cab + '.' + cor + '.' + sig });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Falha(503, 'O serviço de contas não está configurado corretamente (conta de serviço).');
  TK = { t: Date.now() + (Math.max(60, (j.expires_in || 3600) - 120)) * 1000, v: j.access_token };
  return TK.v;
}
const BASE = () => 'https://firestore.googleapis.com/v1/projects/' + PID() + '/databases/(default)/documents';
const NOME = id => 'projects/' + PID() + '/databases/(default)/documents/' + COL + '/' + id;
async function fs(caminho, corpo) {
  const r = await fetch(BASE() + caminho, { method: 'POST', headers: { Authorization: 'Bearer ' + await acesso(), 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j };
}
const lerN = d => (d && d.found && d.found.fields && d.found.fields.n && parseInt(d.found.fields.n.integerValue, 10)) || 0;

async function ler(id) {
  const o = await fs(':batchGet', { documents: [NOME(id)] });
  if (!o.ok) throw new Falha(503, 'O serviço de contas está indisponível. Tente de novo em instantes.');
  return lerN(Array.isArray(o.j) ? o.j[0] : null);
}
/* gasta 1 vídeo do dia (transação: nunca passa do limite, mesmo com pedidos ao mesmo tempo) */
async function gastar(uid, d, lim, limg) {
  const iu = 'u_' + uid + '_' + d, ig = 'g_' + d;
  for (let k = 0; k < 5; k++) {
    const t = await fs(':beginTransaction', { options: { readWrite: {} } });
    if (!t.ok || !t.j.transaction) throw new Falha(503, 'O serviço de contas está indisponível. Tente de novo em instantes.');
    const tx = t.j.transaction;
    const g = await fs(':batchGet', { documents: [NOME(iu), NOME(ig)], transaction: tx });
    if (!g.ok) { await fs(':rollback', { transaction: tx }); throw new Falha(503, 'O serviço de contas está indisponível. Tente de novo em instantes.'); }
    let nu = 0, ng = 0;
    (Array.isArray(g.j) ? g.j : []).forEach(x => { const nm = x.found ? x.found.name : x.missing; if (!nm) return; if (nm.endsWith('/' + iu)) nu = lerN(x); else if (nm.endsWith('/' + ig)) ng = lerN(x); });
    if (nu >= lim) { await fs(':rollback', { transaction: tx }); return { ok: false, motivo: 'limite', usados: nu }; }
    if (ng >= limg) { await fs(':rollback', { transaction: tx }); return { ok: false, motivo: 'global', usados: nu }; }
    const w = (id, n) => ({ update: { name: NOME(id), fields: { n: { integerValue: String(n) } } }, updateMask: { fieldPaths: ['n'] } });
    const c = await fs(':commit', { transaction: tx, writes: [w(iu, nu + 1), w(ig, ng + 1)] });
    if (c.ok) return { ok: true, usados: nu + 1 };
    if (c.status !== 409) throw new Falha(503, 'O serviço de contas está indisponível. Tente de novo em instantes.');
  }
  throw new Falha(503, 'Muitos pedidos ao mesmo tempo. Tente de novo.');
}
async function contar(id) {
  const c = await fs(':commit', { writes: [{ transform: { document: NOME(id), fieldTransforms: [{ fieldPath: 'n', increment: { integerValue: '1' } }] } }] });
  if (!c.ok) throw new Falha(503, 'O serviço de contas está indisponível. Tente de novo em instantes.');
  const r = c.j && c.j.writeResults && c.j.writeResults[0] && c.j.writeResults[0].transformResults && c.j.writeResults[0].transformResults[0];
  return r ? parseInt(r.integerValue, 10) : 1;
}

/* ---------- bilhete de vídeo (assinado, sem estado) ---------- */
function segredo() { return String(process.env.CONTA_SEGREDO || '') || crypto.createHash('sha256').update('andala|' + (conta() || {}).private_key).digest('hex'); }
const assinar = s => crypto.createHmac('sha256', segredo()).update(s).digest('hex').slice(0, 40);
function emitir(uid) {
  const id = crypto.randomBytes(8).toString('hex'), exp = Math.floor(Date.now() / 1000) + MIN() * 60, corpo = uid + '.' + id + '.' + exp;
  return { tk: corpo + '.' + assinar(corpo), exp, id };
}
function lerBilhete(tk, uid) {
  const p = String(tk || '').split('.');
  if (p.length !== 4) return null;
  const corpo = p.slice(0, 3).join('.'), a = Buffer.from(assinar(corpo)), b = Buffer.from(p[3]);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (p[0] !== uid || parseInt(p[2], 10) < Math.floor(Date.now() / 1000)) return null;
  return { id: p[1], exp: parseInt(p[2], 10) };
}

const cab = (req, n) => { const v = req.headers && req.headers[n]; return Array.isArray(v) ? v[0] : v || ''; };
const idToken = req => String(cab(req, 'authorization')).replace(/^Bearer\s+/i, '').trim();
function responder(res, status, obj) {
  res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(obj));
}
function falhar(res, e) {
  if (e instanceof Falha) return responder(res, e.status, { erro: e.message, conta: e.conta || 'erro' });
  console.error('conta falhou:', e);
  return responder(res, 500, { erro: 'Erro interno nas contas: ' + String((e && e.message) || e).slice(0, 160), conta: 'erro' });
}

/* Usada pelas rotas de IA (tts, cenas, direct, imagem): devolve true se pode continuar. */
async function exigir(req, res) {
  if (!ativa()) return true;
  if (igualDono(cab(req, 'x-andala-dono'))) return true; // senha do dono: sem login e sem limite
  try {
    const u = await verificar(idToken(req));
    const bi = lerBilhete(cab(req, 'x-andala-tk'), u.uid);
    if (!bi) throw new Falha(402, 'Sessão de vídeo expirada. O estúdio vai abrir outra automaticamente.', 'bilhete');
    if (!u.admin) {
      const n = await contar('t_' + bi.id);
      if (n > CHAM()) throw new Falha(429, 'Esta sessão de vídeo chegou ao limite de chamadas de IA. Comece um vídeo novo.', 'chamadas');
    }
    return true;
  } catch (e) { falhar(res, e); return false; }
}

/* Rota /api/conta */
async function rota(req, res) {
  if (req.method === 'GET') { // diagnóstico: só diz sim/não, nunca mostra valores
    let cfg = false; try { const c = JSON.parse(process.env.FIREBASE_WEB_CONFIG || 'null'); cfg = !!(c && c.apiKey); } catch (e) { /* inválida */ }
    const sa = conta();
    return responder(res, 200, { diagnostico: true, contas_ativas: ativa(), FIREBASE_PROJECT_ID: !!PID(), FIREBASE_SERVICE_ACCOUNT_valida: !!sa, FIREBASE_WEB_CONFIG_valida: cfg, ADMIN_KEY_ok: chaveDono().length >= 12, ADMIN_EMAILS: admins().length, nota: 'Se contas_ativas for false, o site funciona sem login.' });
  }
  if (req.method !== 'POST') return responder(res, 405, { erro: 'Método não permitido.' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
  b = b && typeof b === 'object' ? b : {};
  if (b.acao === 'config') {
    if (!ativa()) return responder(res, 200, { ativa: false });
    let cfg = null; try { cfg = JSON.parse(process.env.FIREBASE_WEB_CONFIG || 'null'); } catch (e) { /* inválida */ }
    if (!cfg || !cfg.apiKey) return responder(res, 200, { ativa: false, erro: 'Falta FIREBASE_WEB_CONFIG na Vercel.' });
    return responder(res, 200, { ativa: true, config: cfg, limite: LIM(), dono: chaveDono().length >= 12 });
  }
  if (!ativa()) return responder(res, 200, { ativa: false });
  if (b.acao === 'dono') {
    if (igualDono(b.chave)) return responder(res, 200, { ok: true, admin: true });
    await new Promise(r => setTimeout(r, 700)); // trava tentativas rápidas
    return responder(res, 401, { erro: 'Senha incorreta.', conta: 'login' });
  }
  try {
    const u = await verificar(idToken(req));
    const d = dia();
    if (b.acao === 'estado') {
      const n = u.admin ? 0 : await ler('u_' + u.uid + '_' + d);
      return responder(res, 200, { ativa: true, email: u.email, nome: u.nome, admin: u.admin, usados: n, limite: u.admin ? null : LIM() });
    }
    if (b.acao === 'video') {
      let usados = 0;
      if (!u.admin) {
        const r = await gastar(u.uid, d, LIM(), LIMG());
        if (!r.ok) return responder(res, 402, { erro: r.motivo === 'global' ? 'O estúdio chegou ao limite total de hoje. Volte amanhã.' : 'Você usou os ' + LIM() + ' vídeos de hoje. Volte amanhã.', conta: 'limite', usados: r.usados, limite: LIM() });
        usados = r.usados;
      }
      const t = emitir(u.uid);
      return responder(res, 200, { ativa: true, tk: t.tk, exp: t.exp, usados, limite: u.admin ? null : LIM(), admin: u.admin });
    }
    return responder(res, 400, { erro: 'Ação inválida.' });
  } catch (e) { return falhar(res, e); }
}

module.exports = { ativa, exigir, rota, _t: { verificar, emitir, lerBilhete, gastar, dia } };

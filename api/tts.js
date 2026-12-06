/* Andala estúdio.AI · função segura de voz (Vercel)
   A chave do Gemini fica SÓ aqui, nas variáveis de ambiente da Vercel.
   Variáveis: GEMINI_API_KEY (obrigatória), ACCESS_CODE (opcional),
              GEMINI_TTS_MODEL (opcional, padrão gemini-2.5-flash-preview-tts) */
const crypto = require('crypto');
const { chamar, chaves, textoErro } = require('./_gemini.js');

const VOZES = new Set(['Zephyr','Puck','Charon','Kore','Fenrir','Leda','Orus','Aoede','Callirrhoe','Autonoe',
  'Enceladus','Iapetus','Umbriel','Algieba','Despina','Erinome','Algenib','Rasalgethi','Laomedeia','Achernar',
  'Alnilam','Schedar','Gacrux','Pulcherrima','Achird','Zubenelgenubi','Vindemiatrix','Sadachbia','Sadaltager','Sulafat']);
const MAX_CHARS = 4500, MAX_TURNS = 200;

function erro(res, status, msg) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ erro: msg }));
}
function igual(a, b) {
  const A = Buffer.from(String(a)), B = Buffer.from(String(b));
  return A.length === B.length && crypto.timingSafeEqual(A, B);
}
function wavDePcm(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
const txt = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();

module.exports = async (req, res) => {
  // CORS: permite o app (APK/WebView) chamar esta API
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }

  if (req.method !== 'POST') return erro(res, 405, 'Método não permitido.');
  const CODE = process.env.ACCESS_CODE;
  if (!chaves().length) return erro(res, 500, 'O servidor ainda não tem chave do Gemini: crie GEMINI_API_KEY na Vercel e faça Redeploy.');

  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b || typeof b !== 'object') return erro(res, 400, 'Pedido inválido.');
  if (CODE && !igual(b.code || '', CODE)) return erro(res, 401, 'Código de acesso incorreto.'); // ACCESS_CODE é opcional

  const style = txt(b.style).slice(0, 120);
  let texto, speechConfig, total = 0;

  if (Array.isArray(b.turns) && Array.isArray(b.speakers)) {
    // Diálogo entre dois avatares: um só texto "Nome: fala" por linha (formato oficial do Gemini TTS)
    if (b.speakers.length !== 2 || b.turns.length < 1 || b.turns.length > MAX_TURNS) return erro(res, 400, 'Diálogo inválido.');
    const nomes = b.speakers.map(s => txt(s && s.name).replace(/[^A-Za-z0-9]/g, '').slice(0, 20));
    if (!nomes[0] || !nomes[1] || nomes[0] === nomes[1]) return erro(res, 400, 'Nomes de falantes inválidos.');
    if (!b.speakers.every(s => VOZES.has(s && s.voice))) return erro(res, 400, 'Voz inválida.');
    const linhas = [];
    for (const t of b.turns) {
      const q = txt(t && t.text), sp = txt(t && t.speaker);
      if (!q || !nomes.includes(sp)) continue;
      total += q.length;
      linhas.push(sp + ': ' + q);
    }
    texto = (style ? 'Conversa entre ' + nomes[0] + ' e ' + nomes[1] + ' (' + style + '):\n' : 'Conversa entre ' + nomes[0] + ' e ' + nomes[1] + ':\n') + linhas.join('\n');
    speechConfig = { multiSpeakerVoiceConfig: { speakerVoiceConfigs: b.speakers.map((s, i) => (
      { speaker: nomes[i], voiceConfig: { prebuiltVoiceConfig: { voiceName: s.voice } } })) } };
  } else {
    // Um só avatar
    const q = String(b.text == null ? '' : b.text).replace(/[ \t]+/g, ' ').trim();
    if (!q) return erro(res, 400, 'Roteiro vazio.');
    if (!VOZES.has(b.voice)) return erro(res, 400, 'Voz inválida.');
    total = q.length;
    texto = (style ? 'Diga ' + style + ': ' : 'Diga de forma natural: ') + q;
    speechConfig = { voiceConfig: { prebuiltVoiceConfig: { voiceName: b.voice } } };
  }
  if (total < 1) return erro(res, 400, 'Roteiro vazio.');
  if (total > MAX_CHARS) return erro(res, 413, 'Roteiro muito longo para uma vez (máx. ' + MAX_CHARS + ' letras). Divida em partes.');
  const parts = [{ text: texto }];

  const pedido = (process.env.GEMINI_TTS_MODEL || '').trim();
  const modelo = /^gemini-[0-9.]+-[a-z0-9.-]*tts$/.test(pedido) ? pedido : 'gemini-2.5-flash-preview-tts';
  const payload = { contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['AUDIO'], speechConfig } };

  const temAudio = x => { const c = (((x || {}).candidates || [])[0] || {}).content; const p = c && (c.parts || []).find(q => q.inlineData || q.inline_data); const dd = p && (p.inlineData || p.inline_data); return !!(dd && dd.data); };
  const out = await chamar(modelo, payload, temAudio);
  if (!out.ok) return erro(res, out.tipo === 'cota' ? 429 : out.tipo === 'pedido' ? 502 : out.tipo === 'tempo' ? 504 : 502, textoErro(out));
  res.setHeader('X-Andala-Chave', out.chave + '/' + out.total);
  const ps = (((out.json || {}).candidates || [])[0] || {}).content;
  const pa = ps && (ps.parts || []).find(p => p.inlineData || p.inline_data);
  const d = pa && (pa.inlineData || pa.inline_data);

  let audio = Buffer.from(d.data, 'base64');
  if (audio.slice(0, 4).toString('latin1') !== 'RIFF') {
    const m = /rate=(\d+)/.exec(d.mimeType || d.mime_type || '');
    audio = wavDePcm(audio, m ? +m[1] : 24000);
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'audio/wav');
  res.setHeader('Cache-Control', 'no-store');
  res.end(audio);
};

/* duração máxima da função (a IA pode levar até 1 minuto) */
module.exports.config = { maxDuration: 60 };

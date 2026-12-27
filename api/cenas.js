/* Andala estúdio.AI · Vídeo ilustrado (Vercel)
   Dois modos, no mesmo endereço (usa as mesmas chaves e o mesmo failover do tts/direct):
     { modo:'roteiro', tema, n, idioma, sons }                          -> { titulo, linhas[], paleta, personagem }
     { modo:'cena', linha, indice, total, estilo, paleta, personagem,
       tema, anterior, refPersonagem }                                  -> { svg }
   O desenho é feito em SVG (código): não usa modelo de imagens, por isso não tem custo extra.
   Variáveis: GEMINI_API_KEY(_2,_3), ACCESS_CODE (opcional), GEMINI_TEXT_MODEL (opcional). */
const crypto = require('crypto');
const conta = require('./_conta.js');
const { chamar, chaves, textoErro, modeloTexto } = require('./_gemini.js');
const { biblioteca } = require('./_pecas.js');
const CAT = require('./_catalogo.js');
const CATALOGO = '\n\nOBJECT CATALOG (' + CAT.total + ' ready-made objects). Instead of drawing an object, insert it with ONE self-closing tag: <peca n="name" x="360" y="980" s="1.6"/>.\n- n = exact name from the list below (lowercase, never invent names). x,y = where the BOTTOM-CENTER (the ground contact point) of the object goes, in the 720x1280 canvas. s = scale (1 = about 150-250 px tall; hero object 1.8-2.6, background object 0.7-1.2). Optional: r=rotation degrees, f="1" to flip horizontally, o=opacity 0-1, c1/c2 = override main/secondary color as #hex.\n- Place the tag inside the correct group (fundo/meio/personagem/frente). Objects overlap in document order (later = in front). Keep pieces from overlapping the person unless it is held/used.\n- ALWAYS prefer a catalog object over hand-drawing. Combine several (e.g. casa_azul + arvore_redonda + nuvem_branca + sol) to build a scene. Pick the object that matches the narration noun literally (cao, aviao_comercial, bolo, cofre...).\n- Many names have a color suffix (carro_vermelho, flor_*, camisola_azul...): choose the color that fits the story.\n\n' + CAT.texto;

let A_; try { A_ = require('../pecas.js'); } catch (e) { A_ = { list: () => [] }; }
const RECEITAS = '\n\nSCENE RECIPES (examples of good compositions made only with catalog objects; copy the idea, adapt objects, colors and positions to the narration line; the canvas is 720x1280 and ground level is about y=1000):\n' + require('./_receitas.js').receitas(new Set(A_.list())).join('\n');
const EXTRA = `

COMPOSITION RULES (apply to every scene):
1. SAFE ZONES: captions are drawn over the bottom (y 960-1200) or top (y 150-260). Keep the key subject between y 280 and y 940 and horizontally between x 90 and x 630. Decorations may go outside.
2. SCALE GUIDE for the <peca> tag: hero object s 1.8-2.6, support objects 0.9-1.4, far background 0.5-0.9. Never use s below 0.4. A person piece is about 1.0-1.3.
3. LAYERS: fundo = sky, ground, far scenery (usually 1 gradient rect + sun/moon + mountains/buildings); meio = main objects; personagem = the person; frente = small foreground objects and effects (leaves, coins, sparkles). Never put the hero in fundo.
4. ONE IDEA PER SCENE: one hero object that matches the key noun of the narration line, plus 2 to 4 supporting objects. Do not fill the canvas: empty space is good.
5. COLOR MOOD: money/success = green and gold; danger/loss = red and dark gray; calm/health = soft blue and green; night/mystery = navy and purple; love = pink and red; tech = blue, cyan and dark gray. Use the same palette across all scenes of a video.
6. CONTINUITY: reuse the same person colors, the same sky/background family and the same ground height in every scene of the video, so the video looks like one story.
7. MOTION HINT: place objects slightly off-center and at different heights; leave a diagonal reading line from top-left to bottom-right.
8. TEXT: avoid words inside the drawing except one or two short symbols (such as $ or ?). The studio draws captions itself.
9. IF NO CATALOG NAME FITS the noun, choose the closest category object or a symbol (estrela, coracao, seta, pergunta, exclamacao) instead of drawing a complex shape by hand.
10. FINAL CHECK before answering: valid tags only, names exactly as in the catalog, no unknown attributes, inside the viewBox, hero visible and not covered by another object.`;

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
const cut = (v, n) => String(v == null ? '' : v).replace(/\u0000/g, '').slice(0, n);

const ESTILOS = {
  c: 'STYLE = FLAT CARTOON: solid colors, rounded shapes, no heavy black outlines, at most 2 subtle gradients per scene, soft shadows as darker translucent shapes, friendly proportions.',
  p: 'STYLE = PIXEL ART: simulate a 90x160 grid where each pixel is an 8x8 rect (merge equal neighbours into wider rects), shape-rendering="crispEdges", fixed palette of at most 12 colors, no gradients except one glow, no curves, dithering allowed with checker rects, 1 pixel outlines. (Exception to the element limit: up to 140 elements.)',
  a: 'STYLE = SIMPLE ANIME: large expressive eyes with a white highlight, hair made of 2 to 4 layered shapes with strands, cell-shading with ONE shadow tone per area, soft gradient sky, fake depth of field with translucent circles, vibrant harmonious colors.'
};
const PLANOS = [
  'wide establishing shot (character small, environment big)',
  'medium shot (waist up, centered)',
  'close-up on the face or on the key object',
  'high angle looking down at the subject',
  'low angle looking up at the subject',
  'medium shot with the subject on the left third and a key object on the right third',
  'close-up on a key object with the character partly visible',
  'wide shot with strong depth (foreground, middle, far background)'
];

const SISTEMA_CENA = `ROLE: You are "Andala Imagem", a senior 2D illustrator and motion-graphics art director who draws ONE finished scene directly as SVG code for a vertical short video. The SVG must look intentional, clean and professional, like a flat-design editorial illustration, never like a random pile of shapes.

OUTPUT FORMAT (strict): answer with ONE <svg ...>...</svg> block and nothing else. No explanation, no markdown fences.

TECHNICAL RULES (must obey):
- <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 1280">. Never use width/height attributes on the svg.
- Allowed elements ONLY: svg, defs, g, rect, circle, ellipse, line, polyline, polygon, path, linearGradient, radialGradient, stop, clipPath. Forbidden: text, tspan, use, mask, pattern, filter, image, foreignObject, script, style, animate*, any external reference. Never draw letters or numbers.
- Allowed attributes: id, d, points, x, y, width, height, rx, ry, cx, cy, r, x1, y1, x2, y2, fill, fill-rule, fill-opacity, stroke, stroke-width, stroke-linecap, stroke-linejoin, opacity, offset, stop-color, stop-opacity, gradientUnits, clip-path, shape-rendering, transform (translate, rotate, scale only). No style attribute, no class.
- The scene has exactly these four top-level groups, in this order, with these ids:
  <g id="fundo">      sky, wall, floor, far shapes, big soft light gradients
  <g id="meio">       furniture, buildings, props, mid-ground
  <g id="personagem"> the main character or main subject (empty group if the scene has none)
  <g id="frente">     foreground objects, soft vignette, light particles (circles with low opacity)
- The studio moves these groups at different speeds (parallax) and zooms slowly. So "fundo" and "meio" MUST bleed 80px beyond the canvas on every side (x from -80 to 800, y from -80 to 1360). Never leave an edge visible.
- Each group must be self-contained: nothing in "personagem" may depend on a shape of another group to look complete.
- Between 40 and 90 elements (up to 140 when most come from the piece library). Merge shapes into paths when possible. No tiny noise.
- Numbers with at most 1 decimal. Close every tag. Valid XML.
- Define every gradient inside <defs> with ids prefixed by the scene number (g{N}_sky...). Ids must be unique.

COMPOSITION RULES:
- Safe zones: main subject between y=300 and y=1000, horizontally within x 120 to 600. The top (0 to 250) and bottom (1050 to 1280) stay calm (large simple shapes, low contrast) because captions and interface sit there.
- One clear focal point, with the highest contrast and the warmest color.
- Three depth layers (background, middle, foreground). Rule of thirds. Strong, readable silhouettes.
- One light direction: warm key light, cool fill. Soft glow with a radialGradient fading to opacity 0, never with filters.

EMOTION AND STORY RULE: illustrate the MEANING of the line, not only its words. For abstract ideas use a visual metaphor (locked door = block, rising staircase = progress, clock = urgency) and show the character reacting. No decoration that does not help understanding. One character and one key object per scene; avoid crowds and fast action.

QUALITY CHECK (silently, before answering): valid XML, only allowed elements and attributes; four groups with the right ids, in order; fundo and meio bleed 80px past the canvas; subject inside the safe zone; palette and character identical to the bible; the requested camera shot; obvious focal point; no text, letters or numbers drawn anywhere. If a check fails, fix it before answering.

SAFETY: no real people, celebrities, existing cartoon or anime characters, logos, brands or copyrighted scenes. Invent original characters only.`;

const CEREBRO = `HOW THE STUDIO WORKS (read this, it is why your drawings must follow the rules):
- Your SVG is rasterized by the studio into 4 layers (fundo, meio, personagem, frente) at 880x1440 and shown in a vertical 9:16 video. Layers move at different speeds (parallax), the whole image zooms slowly, the character bobs while the voice speaks, and captions are drawn over the bottom third. So: calm bottom area, a clear hero in the middle, nothing important at the edges.
- A previous version of you drew characters and objects from scratch and the result was a mess: random spikes, giant translucent white blobs over the subject, overlapping shapes, unreadable animals. Do NOT improvise complex shapes. Compose scenes from the PIECE LIBRARY below, which was drawn and tested by hand.

HOW TO COMPOSE (follow in order):
1. fundo: one full-bleed rect (x -80, y -80, width 880, height 1440) with a vertical linearGradient from the palette; add 2 or 3 big soft circles (fill-opacity at most .18) for atmosphere; add a floor or horizon band; optionally a "cidade", "nuvem", "sol_lua" or "arvore" piece, small and low contrast.
2. meio: environment or the hero object. Place each piece as <g transform="translate(X Y) scale(S)"> followed by the piece markup </g>. X,Y is the bottom-center of the piece. Uniform scale only (the same number for x and y). To mirror a piece use scale(-S S).
3. personagem: the main subject. For a person use pessoa_corpo + pessoa_cabeca + one boca_* + one sobrancelhas_* (see VARIANTS), all inside ONE <g transform="translate(360 980) scale(0.9)">. At scale 0.9 the head is at y about 555 and the person fills y 480 to 980. For a close-up use scale 1.5 to 1.9 and translate(360 1180) so the face sits near y 500. For two people use scale 0.62 at x 220 and x 500 with different colors.
4. frente: a vignette (two translucent gradient rects at the edges) plus 6 to 10 small low-opacity circles as light dust. Nothing that covers the subject.

HERO RULE: the object or action that carries the meaning of the line must be BIG (at least 35 percent of the canvas width) and next to or in front of the character. A person alone with no prop is a failed scene unless the line is about the person. Use visual metaphors: moedas for money, grafico_subindo for growth, porta_cadeado for a block or secret, lampada for an idea, relogio for time, livro for learning, coracao for health or love, laptop or celular for online work.
EMOTION RULE: pick the mouth and eyebrows that fit the line (boca_surpreso, boca_preocupado, boca_feliz_grande, sobrancelhas_bravo...). Raise the arm (braco_direito_levantado) when the character explains or points.
COLOR RULE: recolor pieces to the PALETTE by replacing the hex fills (skin, hair, shirt, pants, object colors). Keep the geometry unchanged. The shirt color must contrast with the background.
IF A THING IS NOT IN THE LIBRARY (car, plane, rocket, phone tower...), build it from at most 12 simple primitives: rounded rects, circles, ellipses, simple polygons, in the same flat style, symmetrical, with one darker shade for shadow. Never draw animals, hands or faces from scratch.
BANNED: spiky or random polygons, shapes with more than 12 path commands that you invented, translucent white shapes over the subject, stroke-only drawings, tiny details under 6 px.
Element budget: up to 140 elements are fine when most come from the library pieces.

PIECE LIBRARY (copy the markup exactly; local coordinates):
`;

const SISTEMA_ROTEIRO = `You write narration scripts for vertical short videos (TikTok, Reels, Shorts) with very high retention.
Rules: the first line is a strong hook (max 12 words) that creates curiosity or a clear promise; every line is ONE spoken sentence of at most 18 words, easy to say aloud, no hashtags, no emojis, no stage directions; build tension, then a reveal, then a practical takeaway; the last line is a short call to action. Never invent statistics or scientific claims; if unsure, speak in general terms. One line = one illustrated scene, so each line must be easy to picture.
You also propose ONE original main character as a short English bible that uses ONLY these parameters: name, gender, age, skin #hex (use one of #f5c9a0 light, #e0ac7e tan, #b97a50 brown, #8a5a3c dark brown), hair #hex and style (short | long | bun | bald), shirt #hex, pants #hex, mood and a palette of 6 to 7 hex colors with names (in English, one line) that fit the topic and the mood.
Answer ONLY with JSON, no markdown: {"titulo":"...","linhas":["..."],"paleta":"#hex name, #hex name, ...","personagem":"..."}`;

const CODIGOS = `Also add silent audio cue codes at the start of the lines where they help retention, using ONLY: [sfx:hit] [sfx:whoosh] [sfx:pop] [sfx:riser] [sfx:ding] [sfx:error] [sfx:success] [sfx:tick] [sfx:heartbeat] [sfx:swipe] [sfx:camera] [sfx:sparkle] [pause:0.4] [music:calm|tense|uplift|epic|warm|none] [voice:slow|fast|whisper|excited|serious]. Rules: a strong cue ([sfx:hit] or [sfx:riser]) on line 1; at most one sound effect every 4 to 6 seconds; a reveal follows the pattern [sfx:riser] [pause:0.4] then the line; [sfx:error] for myths and mistakes, [sfx:success] or [sfx:ding] for solutions; set [music:...] on line 1 and change it only when the topic changes; end with [sfx:sparkle]. The codes are never spoken.`;

const temTexto = x => { const c = (((x || {}).candidates || [])[0] || {}).content; return !!(c && (c.parts || []).some(q => q && q.text)); };
function textoDe(json) {
  const cand = ((json || {}).candidates || [])[0] || {};
  return ((cand.content && cand.content.parts) || []).map(p => (p && p.text) || '').join('').trim();
}

async function roteiro(b, res) {
  const tema = cut(b.tema, 400).trim();
  if (tema.length < 3) return erro(res, 400, 'Escreva o tema do vídeo.');
  const n = Math.max(4, Math.min(30, parseInt(b.n, 10) || 10));
  const idioma = cut(b.idioma || 'português', 30).replace(/[^\p{L} -]/gu, '') || 'português';
  const user = 'Topic: ' + tema + '\nNarration language: ' + idioma + '\nNumber of lines (scenes): ' + n + (b.sons ? '\n' + CODIGOS : '');
  const payload = {
    systemInstruction: { parts: [{ text: SISTEMA_ROTEIRO }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: { temperature: 0.9, maxOutputTokens: 3000 }
  };
  const out = await chamar(modeloTexto(), payload, temTexto, true);
  if (!out.ok) return erro(res, out.tipo === 'cota' ? 429 : out.tipo === 'tempo' ? 504 : 502, textoErro(out));
  let t = textoDe(out.json);
  const f = /```[a-z]*\n([\s\S]*?)```/i.exec(t);
  if (f) t = f[1].trim();
  const i = t.indexOf('{'), j = t.lastIndexOf('}');
  let o = null;
  try { o = JSON.parse(t.slice(i, j + 1)); } catch (e) { o = null; }
  const linhas = o && Array.isArray(o.linhas) ? o.linhas.map(x => cut(x, 400).trim()).filter(Boolean) : [];
  if (linhas.length < 3) return erro(res, 502, 'A IA não devolveu um roteiro válido. Tente de novo.');
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({
    titulo: cut(o.titulo, 120), linhas: linhas.slice(0, 16),
    paleta: cut(o.paleta, 400), personagem: cut(o.personagem, 900)
  }));
}

async function cena(b, res) {
  const linha = cut(b.linha, 500).trim();
  if (!linha) return erro(res, 400, 'Falta a frase da cena.');
  const idx = Math.max(0, parseInt(b.indice, 10) || 0), total = Math.max(1, parseInt(b.total, 10) || 1);
  const estilo = ESTILOS[b.estilo] ? b.estilo : 'c';
  const paleta = cut(b.paleta, 500) || '#1b1f4b night blue, #6b3fa0 violet, #ff9f43 warm orange, #ffd27a light yellow, #f5c9a0 skin, #2b2b3a dark ink, #ffffff';
  const sem = !!b.semPersonagem;
  const pers = sem
    ? 'NO human character in this scene. This is an ILLUSTRATIVE INSERT shown between moments of a talking presenter: draw the key object, symbol or visual metaphor of the line BIG in the center, inside the "personagem" group (that group holds the main subject).'
    : (cut(b.personagem, 1000) || 'Original young character, round head, short dark hair, simple friendly face, orange sweater.');
  const ref = sem ? '' : cut(b.refPersonagem, 7000);
  const plano = PLANOS[idx % PLANOS.length];
  const user = [
    'Draw scene ' + (idx + 1) + ' of ' + total + ' (use ids g' + (idx + 1) + '_...).',
    'Topic of the video: ' + cut(b.tema, 300),
    'Narration line of this scene (illustrate its meaning): ' + linha,
    b.anterior ? 'Previous line (for continuity only): ' + cut(b.anterior, 300) : '',
    'CAMERA SHOT for this scene: ' + plano + '.',
    ESTILOS[estilo],
    'PALETTE LOCK (only these colors plus lighter/darker versions): ' + paleta,
    'CHARACTER BIBLE (exact shapes, sizes and colors every time): ' + pers,
    ref ? 'REFERENCE CHARACTER GROUP from scene 1. Reuse its exact shapes, proportions and colors for the character (only change pose, expression, position and scale to fit this shot):\n' + ref : ''
  ].filter(Boolean).join('\n\n');
  const payload = {
    systemInstruction: { parts: [{ text: estilo === 'p' ? SISTEMA_CENA : SISTEMA_CENA + '\n\n' + CEREBRO + EXTRA + biblioteca() + CATALOGO + RECEITAS }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: { temperature: estilo === 'p' ? 0.7 : 0.45, maxOutputTokens: 12000 }
  };
  const out = await chamar(modeloTexto(), payload, temTexto, true);
  if (!out.ok) return erro(res, out.tipo === 'cota' ? 429 : out.tipo === 'tempo' ? 504 : 502, textoErro(out));
  res.setHeader('X-Andala-Chave', out.chave + '/' + out.total);
  const t = textoDe(out.json);
  const m = /<svg[\s\S]*<\/svg>/i.exec(t);
  if (!m || m[0].length > 120000) return erro(res, 502, 'A IA não devolveu um desenho válido. Tente de novo.');
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ svg: m[0] }));
}


async function momentos(b, res) {
  const linhas = Array.isArray(b.linhas) ? b.linhas.slice(0, 60).map(x => cut(x, 300)) : [];
  const n = Math.max(2, Math.min(14, parseInt(b.n, 10) || 4));
  if (linhas.length < 6) return erro(res, 400, 'Roteiro curto demais para escolher momentos.');
  const sistema = 'You edit short vertical videos with a talking presenter. Viewers get bored during long explanations, so you choose which narration lines deserve a full-screen illustrative image for a few seconds before returning to the presenter. Choose lines that are explanations, abstract ideas, examples, lists, comparisons or numbers (things that are easy to picture). NEVER choose index 0 or 1 (the hook), the last two lines (call to action), or two neighbouring lines. Spread the choices evenly across the video. Answer ONLY with JSON, no markdown: {"indices":[...]} with 0-based indices, ascending.';
  const user = 'Choose exactly ' + n + ' lines.\n' + linhas.map((l, i) => i + ': ' + l.replace(/\*/g, '')).join('\n');
  const payload = {
    systemInstruction: { parts: [{ text: sistema }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: { temperature: 0.3, maxOutputTokens: 300 }
  };
  const out = await chamar(modeloTexto(), payload, temTexto, true);
  if (!out.ok) return erro(res, out.tipo === 'cota' ? 429 : out.tipo === 'tempo' ? 504 : 502, textoErro(out));
  const t = textoDe(out.json), i = t.indexOf('{'), j = t.lastIndexOf('}');
  let o = null;
  try { o = JSON.parse(t.slice(i, j + 1)); } catch (e) { o = null; }
  let idx = o && Array.isArray(o.indices) ? o.indices.map(x => parseInt(x, 10)).filter(x => x >= 2 && x <= linhas.length - 3) : [];
  idx = Array.from(new Set(idx)).sort((a, b) => a - b).filter((x, k, a) => k === 0 || x - a[k - 1] > 1).slice(0, n);
  if (!idx.length) return erro(res, 502, 'A IA não escolheu momentos válidos.');
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ indices: idx }));
}

/* ---- descrições de imagem para o FLUX (uma chamada para o vídeo todo, com estilo e personagens consistentes) ---- */
const IMG_ESTILOS = {
  foto: 'ultra-detailed cinematic photograph, realistic, natural light, shallow depth of field, sharp focus, rich colors',
  '3d': 'high quality 3D animated movie render, soft global illumination, vibrant colors, polished materials',
  anime: 'high quality anime illustration, clean line art, vibrant colors, detailed background, cinematic lighting',
  pintura: 'rich digital painting, painterly brush strokes, dramatic lighting, concept art, highly detailed',
  cartoon: 'clean flat vector illustration, bold shapes, limited vibrant palette, friendly style',
  noir: 'dramatic low-key cinematic lighting, moody, high contrast, film still, deep shadows'
};
const IMG_FIM = ', vertical 9:16 composition, main subject centered, clear empty space at the top and the bottom for captions, no text, no letters, no logos, no watermark';
async function prompts(b, res) {
  const linhas = Array.isArray(b.linhas) ? b.linhas.slice(0, 40).map(x => cut(x, 400).replace(/\*/g, '')) : [];
  if (!linhas.length) return erro(res, 400, 'Faltam as frases.');
  const est = IMG_ESTILOS[b.estilo] ? b.estilo : 'foto';
  const fundo = !!b.fundo;
  const sistema = fundo
    ? 'You write ONE text-to-image prompt (English, 40-60 words) for an empty BACKGROUND PLATE of a vertical 9:16 video where a talking presenter will be placed in front, in the lower middle. The place must match the description. No people, no text. Calm composition, soft depth, the center and lower half not too busy, slightly darker lower third. Answer ONLY JSON: {"prompts":["..."]}.'
    : 'You write text-to-image prompts (English, 35-55 words each) for a vertical 9:16 short video, ONE prompt per narration line, in order. First imagine a short visual bible (recurring subject, setting, color palette, time of day, mood) and keep it consistent across the prompts so the images look like one video. Each prompt must show a concrete visual of the MEANING of its line: a clear main subject, setting, light, camera angle. Never write text, letters, numbers, logos, flags with writing or brand names. Do not name real people or celebrities and avoid identifiable faces; prefer people seen from behind, silhouettes, hands, objects, places and symbols when a person is not essential. Keep it safe for all ages. Answer ONLY JSON: {"prompts":["...", ...]} with exactly one prompt per line, in the same order.';
  const user = (b.tema ? 'Video topic: ' + cut(b.tema, 300) + '\n' : '') + (fundo ? 'Background to describe: ' + linhas[0] : 'Narration lines (' + linhas.length + '):\n' + linhas.map((l, i) => (i + 1) + '. ' + l).join('\n'));
  const payload = {
    systemInstruction: { parts: [{ text: sistema }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: { temperature: 0.7, maxOutputTokens: 6000 }
  };
  const out = await chamar(modeloTexto(), payload, temTexto, true);
  if (!out.ok) return erro(res, out.tipo === 'cota' ? 429 : out.tipo === 'tempo' ? 504 : 502, textoErro(out));
  const t = textoDe(out.json), i = t.indexOf('{'), j = t.lastIndexOf('}');
  let o = null;
  try { o = JSON.parse(t.slice(i, j + 1)); } catch (e) { o = null; }
  let ps = o && Array.isArray(o.prompts) ? o.prompts.map(x => cut(x, 700).trim()) : [];
  if (!ps.length || (!fundo && ps.length < linhas.length)) return erro(res, 502, 'A IA não devolveu as descrições das imagens. Tente de novo.');
  ps = ps.slice(0, fundo ? 1 : linhas.length).map(p => p.replace(/[.,;\s]+$/, '') + ', ' + IMG_ESTILOS[est] + IMG_FIM);
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ prompts: ps }));
}

async function tratar(req, res) {
  if (req.method !== 'POST') return erro(res, 405, 'Método não permitido.');
  if (!chaves().length) return erro(res, 500, 'O servidor ainda não tem chave do Gemini: crie GEMINI_API_KEY na Vercel e faça Redeploy.');
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b || typeof b !== 'object') return erro(res, 400, 'Pedido inválido.');
  const CODE = process.env.ACCESS_CODE;
  if (CODE && !igual(b.code || '', CODE)) return erro(res, 401, 'Código de acesso incorreto.');
  if (!(await conta.exigir(req, res))) return; // login + bilhete de vídeo (só se as contas estiverem ativas)
  if (b.modo === 'roteiro') return roteiro(b, res);
  if (b.modo === 'cena') return cena(b, res);
  if (b.modo === 'momentos') return momentos(b, res);
  if (b.modo === 'prompts') return prompts(b, res);
  return erro(res, 400, 'Modo inválido.');
}

module.exports = async (req, res) => {
  try { await tratar(req, res); }
  catch (e) {
    console.error('cenas.js falhou:', e);
    if (!res.headersSent) erro(res, 500, 'Erro interno no servidor: ' + String((e && e.message) || e).slice(0, 220));
  }
};
module.exports.config = { maxDuration: 60 };

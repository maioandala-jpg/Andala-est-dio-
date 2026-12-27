/* Andala Estúdio · /api/conta  (login, limite diário e bilhetes de vídeo) — a lógica está em _conta.js */
const { rota } = require('./_conta.js');
module.exports = async (req, res) => { await rota(req, res); };
module.exports.config = { maxDuration: 30 };

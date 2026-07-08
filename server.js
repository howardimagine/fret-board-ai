// Zero-dependency dev server: static files + Claude API proxy + YouTube oEmbed.
// The API key lives in .env (gitignored) and never reaches the browser.
// Run: node server.js  →  http://localhost:8742/chord-bot.html
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

// ── .env loader (KEY=value lines only) ──
const ENV = {};
try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) ENV[m[1]] = m[2].trim();
  }
} catch { /* no .env — /api/chat will return 503 */ }
const API_KEY = process.env.ANTHROPIC_API_KEY || ENV.ANTHROPIC_API_KEY;

const MODEL = 'claude-opus-4-8'; // fixed server-side; client cannot choose
const PORT = 8742;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.md': 'text/plain; charset=utf-8',
};

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

function readBody(req, limit = 512 * 1024) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > limit) { reject(new Error('body too large')); req.destroy(); } });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

// ── POST /api/chat — proxy to Anthropic Messages API ──
async function handleChat(req, res) {
  if (!API_KEY) return json(res, 503, { error: 'ANTHROPIC_API_KEY not set in .env' });
  let body;
  try { body = JSON.parse(await readBody(req)); } catch { return json(res, 400, { error: 'invalid JSON' }); }
  if (!Array.isArray(body.messages)) return json(res, 400, { error: 'messages required' });

  const payload = JSON.stringify({
    model: MODEL,
    max_tokens: 4096,
    system: typeof body.system === 'string' ? body.system : undefined,
    messages: body.messages,
  });

  const up = https.request({
    hostname: 'api.anthropic.com', path: '/v1/messages', method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': API_KEY,
      'anthropic-version': '2023-06-01',
      'Content-Length': Buffer.byteLength(payload),
    },
  }, upRes => {
    res.writeHead(upRes.statusCode, { 'Content-Type': 'application/json' });
    upRes.pipe(res);
  });
  up.on('error', e => json(res, 502, { error: e.message }));
  up.end(payload);
}

// ── GET /api/youtube?url= — oEmbed lookup (avoids browser CORS) ──
function handleYoutube(req, res, urlObj) {
  const target = urlObj.searchParams.get('url') || '';
  if (!/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(target)) {
    return json(res, 400, { error: 'not a YouTube URL' });
  }
  const oembed = 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(target);
  https.get(oembed, upRes => {
    res.writeHead(upRes.statusCode, { 'Content-Type': 'application/json' });
    upRes.pipe(res);
  }).on('error', e => json(res, 502, { error: e.message }));
}

// ── Static files ──
function handleStatic(req, res, urlObj) {
  let p = decodeURIComponent(urlObj.pathname);
  if (p === '/') p = '/index.html';
  const file = path.join(__dirname, path.normalize(p));
  if (!file.startsWith(__dirname) || p.includes('.env')) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}

http.createServer((req, res) => {
  const urlObj = new URL(req.url, 'http://localhost');
  if (req.method === 'POST' && urlObj.pathname === '/api/chat') return handleChat(req, res);
  if (req.method === 'GET' && urlObj.pathname === '/api/youtube') return handleYoutube(req, res, urlObj);
  if (req.method === 'GET') return handleStatic(req, res, urlObj);
  res.writeHead(405); res.end();
}).listen(PORT, () => console.log(`http://localhost:${PORT}/chord-bot.html`));

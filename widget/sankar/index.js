const fs = require('fs');
const path = require('path');
const ask = require('./api/ask');
const createSession = require('./api/sessions');
const pollSession = require('./api/sessions/[sessionId]');

async function parseBody(req) {
  if (req.body && typeof req.body === 'object') return;
  let raw=''; for await (const chunk of req) raw += chunk;
  try { req.body=JSON.parse(raw||'{}'); } catch { req.body={}; }
}
module.exports = async function handler(req, res) {
  if (req.url === '/api/ask') { await parseBody(req); return ask(req, res); }
  if (req.url === '/api/sessions') { await parseBody(req); return createSession(req, res); }
  const match = req.url.match(/^\/api\/sessions\/([^/?]+)$/);
  if (match) { req.query = {sessionId: match[1]}; return pollSession(req, res); }
  if (req.url === '/' || req.url === '/index.html') {
    res.statusCode = 200;
    res.setHeader('content-type', 'text/html; charset=utf-8');
    return fs.createReadStream(path.join(__dirname, 'index.html')).pipe(res);
  }
  res.statusCode = 404;
  res.end('Not found');
};

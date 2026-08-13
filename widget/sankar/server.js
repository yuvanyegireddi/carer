const http = require('http');
const fs = require('fs');
const path = require('path');
const API = 'https://hospilot.carer.ai';
const port = Number(process.env.PORT || 3000);
let token;
async function api(pathname, options={}) {
  const response = await fetch(API + pathname, { ...options, headers: {'content-type':'application/json', ...(token ? {authorization:`Bearer ${token}`} : {}), ...(options.headers || {})} });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = body.detail ? (typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail)) : '';
    throw new Error(body.message || body.error || detail || `Hospilot API returned ${response.status}`);
  }
  return body;
}
async function login() {
  if (!process.env.HOSPILOT_USERNAME || !process.env.HOSPILOT_PASSWORD) throw new Error('Missing HOSPILOT_USERNAME or HOSPILOT_PASSWORD. Set both before starting the server.');
  if (!token) { const data = await api('/api/auth/login', {method:'POST', body:JSON.stringify({username:process.env.HOSPILOT_USERNAME, password:process.env.HOSPILOT_PASSWORD})}); token=data.token; }
  return token;
}
const send = (res, status, data) => { res.writeHead(status, {'content-type':'application/json', 'cache-control':'no-store'}); res.end(JSON.stringify(data)); };
const server = http.createServer(async (req,res) => {
  try {
    if (req.method === 'POST' && req.url === '/api/sessions') {
      let raw=''; for await (const chunk of req) raw += chunk;
      const input=JSON.parse(raw || '{}'); if (!input.goal?.trim()) return send(res,400,{error:'goal is required'});
      await login(); const prefix=(process.env.CANDIDATE_NAME || 'yuvan-sai-yegireddi').trim().replace(/\s+/g,'-');
      const data=await api('/api/sessions',{method:'POST',body:JSON.stringify({goal:`[CANDIDATE-${prefix}] ${input.goal.trim()}`,constraints:'',autonomous:false})});
      return send(res,200,{...data,token});
    }
    const match=req.url.match(/^\/api\/sessions\/([^/?]+)$/);
    if (req.method === 'GET' && match) { await login(); const data=await api('/api/sessions/'+match[1]); return send(res,200,{...data,token,session_id:match[1]}); }
    if (req.url === '/' || req.url === '/index.html') { res.writeHead(200,{'content-type':'text/html; charset=utf-8'}); return fs.createReadStream(path.join(__dirname,'index.html')).pipe(res); }
    res.writeHead(404); res.end('Not found');
  } catch (e) { if (req.url.startsWith('/api/')) send(res,500,{error:e.message}); else { res.writeHead(500); res.end('Server error'); } }
});
if (require.main === module) server.listen(port, () => console.log(`Hospilot widget running at http://localhost:${port}`));
module.exports = { server };

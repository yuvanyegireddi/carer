const API = 'https://hospilot.carer.ai';

async function hospilot(path, options = {}) {
  if (!process.env.HOSPILOT_USERNAME || !process.env.HOSPILOT_PASSWORD) {
    throw new Error('Vercel environment variables HOSPILOT_USERNAME and HOSPILOT_PASSWORD are required.');
  }
  const login = await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: {'content-type': 'application/json'},
    body: JSON.stringify({username: process.env.HOSPILOT_USERNAME, password: process.env.HOSPILOT_PASSWORD})
  });
  const loginBody = await login.json().catch(() => ({}));
  if (!login.ok) throw new Error(loginBody.message || loginBody.error || `Login failed (${login.status})`);
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {'content-type': 'application/json', authorization: `Bearer ${loginBody.token}`, ...(options.headers || {})}
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = body.detail ? (typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail)) : '';
    throw new Error(body.message || body.error || detail || `Hospilot API returned ${response.status}`);
  }
  return {body, token: loginBody.token};
}

module.exports = { hospilot };

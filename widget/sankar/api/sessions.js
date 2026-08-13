const { hospilot } = require('./_hospilot');

function reply(res, status, body) { const raw=JSON.stringify(body); res.statusCode=status; res.setHeader('content-type','application/json'); res.end(raw); }
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return reply(res,405,{error: 'Method not allowed'});
  try {
    const goal = String(req.body?.goal || '').trim();
    if (!goal) return reply(res,400,{error: 'goal is required'});
    const prefix = (process.env.CANDIDATE_NAME || 'yuvan-sai-yegireddi').trim().replace(/\s+/g, '-');
    const result = await hospilot('/api/sessions', {method: 'POST', body: JSON.stringify({
      goal: `[CANDIDATE-${prefix}] ${goal}`, constraints: '', autonomous: false
    })});
    return reply(res,200,{...result.body, token: result.token});
  } catch (error) { return reply(res,500,{error: error.message}); }
};

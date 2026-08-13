const { hospilot } = require('../_hospilot');

function reply(res, status, body) { const raw=JSON.stringify(body); res.statusCode=status; res.setHeader('content-type','application/json'); res.end(raw); }
module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return reply(res,405,{error: 'Method not allowed'});
  try {
    const id = encodeURIComponent(req.query.sessionId);
    const result = await hospilot(`/api/sessions/${id}`);
    return reply(res,200,{...result.body, token: result.token, session_id: req.query.sessionId});
  } catch (error) { return reply(res,500,{error: error.message}); }
};

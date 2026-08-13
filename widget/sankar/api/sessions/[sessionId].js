const { hospilot } = require('../_hospilot');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({error: 'Method not allowed'});
  try {
    const id = encodeURIComponent(req.query.sessionId);
    const result = await hospilot(`/api/sessions/${id}`);
    return res.status(200).json({...result.body, token: result.token, session_id: req.query.sessionId});
  } catch (error) { return res.status(500).json({error: error.message}); }
};

const { hospilot } = require('./_hospilot');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({error: 'Method not allowed'});
  try {
    const goal = String(req.body?.goal || '').trim();
    if (!goal) return res.status(400).json({error: 'goal is required'});
    const prefix = (process.env.CANDIDATE_NAME || 'yuvan-sai-yegireddi').trim().replace(/\s+/g, '-');
    const result = await hospilot('/api/sessions', {method: 'POST', body: JSON.stringify({
      goal: `[CANDIDATE-${prefix}] ${goal}`, constraints: '', autonomous: false
    })});
    return res.status(200).json({...result.body, token: result.token});
  } catch (error) { return res.status(500).json({error: error.message}); }
};

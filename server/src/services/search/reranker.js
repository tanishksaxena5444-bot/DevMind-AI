const axios = require('axios');
const env = require('../../config/env');

/** Optional TEI-compatible reranker. Invalid/partial responses never corrupt base ranking. */
async function rerank(query, candidates) {
  if (!env.RERANKER_URL || !candidates.length) return candidates;
  try {
    const response = await axios.post(env.RERANKER_URL, {
      query,
      texts: candidates.map(item => `${item.file_path} ${item.symbol_name || ''}\n${String(item.content || '').slice(0, 6000)}`)
    }, {
      timeout: env.RERANKER_TIMEOUT_MS,
      headers: env.RERANKER_API_KEY ? { Authorization: `Bearer ${env.RERANKER_API_KEY}` } : {}
    });
    const rows = Array.isArray(response.data) ? response.data : response.data?.results;
    if (!Array.isArray(rows) || !rows.length) throw new Error('Reranker returned no results');

    const scores = new Map();
    rows.forEach((row, position) => {
      const index = typeof row === 'number' ? position : Number(row.index);
      const rawScore = typeof row === 'number' ? row : (row.score ?? row.relevance_score);
      const score = Number(rawScore);
      if (Number.isInteger(index) && index >= 0 && index < candidates.length && Number.isFinite(score)) {
        scores.set(index, score);
      }
    });
    if (!scores.size) throw new Error('Reranker returned no valid candidate scores');

    return candidates
      .map((item, index) => ({ ...item, rerankScore: scores.get(index), reranked: scores.has(index) }))
      .sort((a, b) => {
        if (a.reranked !== b.reranked) return a.reranked ? -1 : 1;
        if (a.reranked && b.reranked && a.rerankScore !== b.rerankScore) return b.rerankScore - a.rerankScore;
        return Number(b.rrf || 0) - Number(a.rrf || 0);
      });
  } catch {
    return candidates.map(item => ({ ...item, rerankUnavailable: true }));
  }
}

module.exports = { rerank };

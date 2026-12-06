const { pool } = require('../db');
const { searchCode } = require('../services/search/retrieval');

async function search(req, res, next) {
  try {
    const { repositoryId, query, limit } = req.body;
    const own = await pool.query('SELECT id FROM repositories WHERE id=$1 AND owner_id=$2', [repositoryId, req.user.sub]);
    if (!own.rowCount) return res.status(404).json({ success: false, message: 'Repository not found.' });
    const results = await searchCode(repositoryId, query, limit || 10);
    res.json({
      success: true,
      count: results.length,
      results: results.map(row => ({
        filePath: row.file_path,
        startLine: row.start_line,
        endLine: row.end_line,
        content: row.content,
        language: row.language || 'text',
        symbolName: row.symbol_name || null,
        symbolType: row.symbol_type || 'module',
        similarity: Number(row.similarity || 0),
        retrievalSources: row.sources || [],
        relatedFrom: row.relatedFrom || null
      }))
    });
  } catch (error) { next(error); }
}

module.exports = { search };

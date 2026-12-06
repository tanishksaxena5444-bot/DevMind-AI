const { pool } = require("./src/db");

const repositoryId = "ceb16e65-59f0-4d91-b815-35b2c469abae";

(async () => {
  try {
    const result = await pool.query(
      `SELECT
         file_path,
         symbol_name,
         start_line,
         end_line,
         LEFT(content, 350) AS content_preview,
         is_stale,
         embedding IS NOT NULL AS has_embedding
       FROM code_chunks
       WHERE repository_id = $1
         AND (
           file_path ILIKE '%AuthContext.jsx'
           OR file_path ILIKE '%App.jsx'
         )
       ORDER BY file_path, start_line
       LIMIT 30`,
      [repositoryId]
    );

    console.table(result.rows);
  } catch (error) {
    console.error(error);
  } finally {
    await pool.end();
  }
})();
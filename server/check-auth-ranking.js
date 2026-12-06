const { searchCode } = require("./src/services/search/retrieval");
const { pool } = require("./src/db");

const repositoryId = "ceb16e65-59f0-4d91-b815-35b2c469abae";

const query =
  "Find `RequireAuth`, `AuthProvider`, `useAuth`, and `Navigate` in the frontend protected route implementation.";

(async () => {
  try {
    const results = await searchCode(
      repositoryId,
      query,
      10,
      {
        useReranker: false,
        expandRelationships: false,
        useQueryExpansion: false
      }
    );

    console.table(
      results.map((row, index) => ({
        rank: index + 1,
        file: row.file_path,
        symbol: row.symbol_name,
        start: row.start_line,
        similarity: Number(row.similarity).toFixed(4),
        rrf: Number(row.rrf).toFixed(5)
      }))
    );
  } catch (error) {
    console.error(error);
  } finally {
    await pool.end();
  }
})();
const { pool } = require("./src/db");

(async () => {
  try {
    const db = await pool.query(
      "SELECT current_database() AS database, current_user AS db_user"
    );

    const result = await pool.query(`
      SELECT
        id::text AS stored_id,
        length(id::text) AS id_length,
        name,
        indexing_status,
        id::text = 'ceb16e65-59f0-4d91-b815-35b2b469abae' AS exact_match
      FROM repositories
    `);

    console.log("Database:", db.rows[0]);
    console.log("Repositories:");
    console.table(result.rows);
  } catch (error) {
    console.error(error);
  } finally {
    await pool.end();
  }
})();
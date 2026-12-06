
const { searchCode } = require('./src/services/search/retrieval');
const { pool } = require('./src/db');

async function main() {
  const repositoryId =
    'ceb16e65-59f0-4d91-b815-35b2c469abae';

  const queries = [
    'Where are protected frontend routes checked before allowing a user to access the application?',
    'Find the RequireAuth component that protects React Router routes and redirects unauthenticated users to the login page.',
    'Where does App.jsx use RequireAuth, useAuth, Navigate and AuthProvider to protect application routes?',
    'Find the React frontend authentication route guard and protected route wrapper.'
  ];

  for (const query of queries) {
    console.log('\n====================================');
    console.log('QUERY:', query);

    const results = await searchCode(
      repositoryId,
      query,
      5,
      { useReranker: false }
    );

    console.table(results.map((item, index) => ({
      rank: index + 1,
      file: item.file_path,
      symbol: item.symbol_name,
      rrf: item.rrf,
      similarity: item.similarity,
      sources: item.sources?.join(', ')
    })));
  }
}

main()
  .catch(console.error)
  .finally(() => pool.end());

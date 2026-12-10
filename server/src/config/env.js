const { z } = require('zod');
require('dotenv').config();
const schema = z.object({
 NODE_ENV:z.enum(['development','test','production']).default('development'), LOG_LEVEL:z.enum(['fatal','error','warn','info','debug','trace','silent']).default('info'), PORT:z.coerce.number().int().positive().default(5000),
 DATABASE_URL:z.string().url(), DATABASE_SSL:z.string().default('true'), FIREBASE_PROJECT_ID:z.string().optional().default(''), FIREBASE_SERVICE_ACCOUNT_PATH:z.string().optional().default(''), FIREBASE_SERVICE_ACCOUNT_JSON:z.string().optional().default(''), REQUIRE_VERIFIED_EMAIL:z.enum(['true','false']).default('true').transform(value=>value==='true'), DATABASE_POOL_MAX:z.coerce.number().int().min(1).max(50).default(10), INDEXING_CONCURRENCY:z.coerce.number().int().min(1).max(8).default(3), DATABASE_CONNECTION_TIMEOUT_MS:z.coerce.number().int().positive().default(10000), DATABASE_IDLE_TIMEOUT_MS:z.coerce.number().int().positive().default(30000), DATABASE_STATEMENT_TIMEOUT_MS:z.coerce.number().int().positive().default(60000), CLIENT_ORIGIN:z.string().default('http://localhost:5173'), GITHUB_TOKEN:z.string().optional().default(''), GEMINI_API_KEY:z.string().optional().default(''),
 GEMINI_MODEL:z.string().default('gemini-2.5-flash'), OLLAMA_URL:z.string().url().default('http://localhost:11434'), OLLAMA_GENERATION_MODEL:z.string().default('qwen2.5:3b'), OLLAMA_EMBEDDING_MODEL:z.string().default('nomic-embed-text'),
  EMBEDDING_PROVIDER:z.enum(['ollama','gemini']).default('ollama'),
 EMBEDDING_DIMENSIONS:z.coerce.number().int().refine(value=>value===768,{message:'The current PostgreSQL vector schema is fixed at 768 dimensions.'}).default(768), CHUNK_SIZE:z.coerce.number().int().positive().default(120), CHUNK_OVERLAP:z.coerce.number().int().nonnegative().default(10), TOP_K:z.coerce.number().int().positive().default(20), AI_TIMEOUT_MS:z.coerce.number().positive().default(45000), OLLAMA_NUM_PREDICT:z.coerce.number().positive().default(1024), RERANKER_URL:z.preprocess(value=>value===''?undefined:value,z.string().url().optional()), RERANKER_API_KEY:z.string().optional().default(''), RERANKER_TIMEOUT_MS:z.coerce.number().positive().default(5000)
});
const parsed=schema.safeParse(process.env); if(!parsed.success){console.error('Invalid environment configuration:',parsed.error.flatten().fieldErrors);process.exit(1)}
for (const origin of parsed.data.CLIENT_ORIGIN.split(',').map(value => value.trim()).filter(Boolean)) {
 try { new URL(origin); } catch { console.error('Invalid CLIENT_ORIGIN entry:', origin); process.exit(1); }
}
module.exports=Object.freeze({...parsed.data,databaseSsl:parsed.data.DATABASE_SSL==='true'});

const { pgTable, uuid, varchar, text, timestamp, integer, bigint, boolean, unique, uniqueIndex, customType, jsonb, index } = require('drizzle-orm/pg-core');
const { sql } = require('drizzle-orm');
const vector = customType({ dataType: () => 'vector(768)' });
const tsvector = customType({ dataType: () => 'tsvector' });

const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 100 }).notNull(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 255 }),
  firebaseUid: varchar('firebase_uid', { length: 128 }).unique(),
  tokenVersion: integer('token_version').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull()
});

const repositories = pgTable('repositories', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  description: text('description'),
  githubId: varchar('github_id', { length: 100 }).notNull(),
  githubUrl: varchar('github_url', { length: 500 }).notNull(),
  defaultBranch: varchar('default_branch', { length: 255 }),
  indexingStatus: varchar('indexing_status', { length: 30 }).notNull().default('pending'),
  indexingError: text('indexing_error'),
  indexedFiles: integer('indexed_files').notNull().default(0),
  totalFiles: integer('total_files').notNull().default(0),
  failedFiles: integer('failed_files').notNull().default(0),
  skippedFiles: integer('skipped_files').notNull().default(0),
  indexingDurationMs: bigint('indexing_duration_ms', { mode: 'number' }).notNull().default(0),
  lastIndexedAt: timestamp('last_indexed_at', { withTimezone: true }),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull()
}, table => ({ ownerGithubUnique: unique('repositories_owner_github_unique').on(table.ownerId, table.githubId), ownerStatusIdx: index('repositories_owner_status_idx').on(table.ownerId, table.indexingStatus, table.updatedAt) }));

const codeChunks = pgTable('code_chunks', {
  id: uuid('id').defaultRandom().primaryKey(),
  repositoryId: uuid('repository_id').notNull().references(() => repositories.id, { onDelete: 'cascade' }),
  filePath: varchar('file_path', { length: 1000 }).notNull(),
  blobSha: varchar('blob_sha', { length: 80 }),
  embedding: vector('embedding'),
embeddingModel: varchar('embedding_model', { length: 100 }),
searchVector: tsvector('search_vector'),
  startLine: integer('start_line').notNull(),
  endLine: integer('end_line').notNull(),
  content: text('content').notNull(),
  language: varchar('language', { length: 40 }).notNull().default('text'),
  symbolName: varchar('symbol_name', { length: 255 }),
  symbolType: varchar('symbol_type', { length: 40 }).notNull().default('module'),
  branch: varchar('branch', { length: 255 }),
  gitSha: varchar('git_sha', { length: 80 }),
  isStale: boolean('is_stale').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull()
}, table => ({
  repositoryLanguageIdx: index('code_chunks_repository_language_idx').on(table.repositoryId, table.language),
  repositoryFileLineIdx: index('code_chunks_repo_file_line_idx').on(table.repositoryId, table.filePath, table.startLine),
  repositoryActiveSymbolIdx: index('code_chunks_repo_active_symbol_lower_idx').on(table.repositoryId, sql`lower(${table.symbolName})`).where(sql`is_stale = false AND symbol_name IS NOT NULL`),
}));

const codeRelationships = pgTable('code_relationships', {
  id: uuid('id').defaultRandom().primaryKey(),
  repositoryId: uuid('repository_id').notNull().references(() => repositories.id, { onDelete: 'cascade' }),
  sourceFile: varchar('source_file', { length: 1000 }).notNull(),
  targetSpecifier: varchar('target_specifier', { length: 1000 }).notNull(),
  relationshipType: varchar('relationship_type', { length: 40 }).notNull(),
  sourceSha: varchar('source_sha', { length: 80 }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
}, table => ({ sourceIdx: index('code_relationships_source_idx').on(table.repositoryId, table.sourceFile), targetIdx: index('code_relationships_target_idx').on(table.repositoryId, table.targetSpecifier) }));

const indexingJobs = pgTable('indexing_jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  repositoryId: uuid('repository_id').notNull().references(() => repositories.id, { onDelete: 'cascade' }),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  githubOwner: varchar('github_owner', { length: 255 }).notNull(),
  githubRepo: varchar('github_repo', { length: 255 }).notNull(),
  force: boolean('force').notNull().default(false),
  status: varchar('status', { length: 20 }).notNull().default('queued'),
  attempts: integer('attempts').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(4),
  progress: jsonb('progress').notNull().default({ discovered: 0, processed: 0, failed: 0, chunks: 0 }),
  error: text('error'),
  cancelRequested: boolean('cancel_requested').notNull().default(false),
  availableAt: timestamp('available_at', { withTimezone: true }).defaultNow().notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }),
  heartbeatAt: timestamp('heartbeat_at', { withTimezone: true }),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull()
}, table => ({ claimIdx: index('indexing_jobs_claim_idx').on(table.status, table.availableAt, table.createdAt) }));

const userAiPreferences = pgTable('user_ai_preferences', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  generationProvider: varchar('generation_provider', { length: 20 }).notNull().default('ollama'),
  fallbackEnabled: boolean('fallback_enabled').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull()
});

const conversations = pgTable('conversations', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  repositoryId: uuid('repository_id').references(() => repositories.id, { onDelete: 'set null' }),
  title: varchar('title', { length: 255 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull()
});
const messages = pgTable('messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
  role: varchar('role', { length: 20 }).notNull(),
  content: text('content').notNull(),
  sources: jsonb('sources').notNull().default([]),
  citationAudit: jsonb('citation_audit').notNull().default({ status: 'missing', citationCount: 0, verifiedCount: 0, invalidCount: 0, citations: [] }),
  model: varchar('model', { length: 100 }),
  createdAt: timestamp('created_at').defaultNow().notNull()
});
const answerFeedback = pgTable('answer_feedback', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  messageId: uuid('message_id').references(() => messages.id, { onDelete: 'set null' }),
  rating: integer('rating').notNull(),
  comment: text('comment'),
  createdAt: timestamp('created_at').defaultNow().notNull()
}, table => ({ ownerMessageUnique: uniqueIndex('answer_feedback_owner_message_unique').on(table.ownerId, table.messageId) }));

module.exports = { users, repositories, codeChunks, codeRelationships, indexingJobs, userAiPreferences, conversations, messages, answerFeedback };

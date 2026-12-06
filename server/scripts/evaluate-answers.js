const fs = require('node:fs');
const path = require('node:path');
const { pool } = require('../src/db');
const { searchCode } = require('../src/services/search/retrieval');
const { generateForUser } = require('../src/services/ai/generation');
const { makePrompt } = require('../src/controllers/ai');
const { auditCitations } = require('../src/services/ai/answer-quality');
const { scoreRetrieval, validateDataset } = require('../src/services/search/evaluation');

async function main() {
  const datasetPath = path.resolve(process.argv[2] || 'evaluation/repository-evaluation.json');
  const repositoryId = process.env.EVAL_REPOSITORY_ID;
  const userId = process.env.EVAL_USER_ID;
  if (!repositoryId || !userId) throw new Error('Set EVAL_REPOSITORY_ID and EVAL_USER_ID for the connected repository owner.');
  const dataset = JSON.parse(fs.readFileSync(datasetPath, 'utf8'));
  if (!Array.isArray(dataset)) throw new Error('The answer evaluation dataset must be a JSON array.');
  const minimumQuestions = Math.max(1, Number(process.env.EVAL_MIN_QUESTIONS) || 10);
  const repo = await pool.query('SELECT id,name,indexing_status FROM repositories WHERE id=$1 AND owner_id=$2', [repositoryId, userId]);
  if (!repo.rowCount) throw new Error('The selected repository does not belong to EVAL_USER_ID.');
  if (repo.rows[0].indexing_status !== 'ready') throw new Error(`Repository must be ready; current status is ${repo.rows[0].indexing_status}.`);
  const paths = await pool.query('SELECT DISTINCT file_path FROM code_chunks WHERE repository_id=$1 AND is_stale=false', [repositoryId]);
  const validation = validateDataset(dataset, paths.rows.map(row => row.file_path), { minimumQuestions });
  if (!validation.valid) throw new Error(`Evaluation dataset is not valid for ${repo.rows[0].name}:\n- ${validation.errors.join('\n- ')}`);

  const rows = [];
  for (const item of dataset) {
    const started = process.hrtime.bigint();
    const hits = await searchCode(repositoryId, item.question, 12);
    const retrievalMs = Number(process.hrtime.bigint() - started) / 1e6;
    const relevant = hits.slice(0, 8);
    if (!relevant.length) {
      rows.push({ id: item.id, ...scoreRetrieval(item.relevantFiles, [], 5), retrievalMs, generation: 'skipped_no_evidence', citationAudit: auditCitations('', []) });
      continue;
    }
    const sources = relevant.map(hit => ({ filePath: hit.file_path, startLine: Number(hit.start_line), endLine: Number(hit.end_line) }));
    const prompt = makePrompt(item.question, relevant, repo.rows[0].name);
    const generationStarted = process.hrtime.bigint();
    const generated = await generateForUser(userId, prompt);
    const generationMs = Number(process.hrtime.bigint() - generationStarted) / 1e6;
    const citationAudit = auditCitations(generated.answer, sources);
    rows.push({
      id: item.id,
      ...scoreRetrieval(item.relevantFiles, hits.map(hit => hit.file_path), 5),
      retrievalMs,
      generationMs,
      model: generated.model,
      fallback: Boolean(generated.fallback),
      citationAudit
    });
    process.stdout.write(`Evaluated ${item.id}: ${citationAudit.status} (${citationAudit.verifiedCount}/${citationAudit.citationCount} citations)\n`);
  }

  const generatedRows = rows.filter(row => row.generation !== 'skipped_no_evidence');
  const citations = generatedRows.flatMap(row => row.citationAudit.citations);
  const verified = citations.filter(item => item.status === 'verified').length;
  const report = {
    generatedAt: new Date().toISOString(),
    repository: repo.rows[0].name,
    dataset: path.basename(datasetPath),
    questionCount: rows.length,
    labelCount: validation.labelCount,
    datasetValidation: { valid: true, questionCount: validation.questionCount, labelCount: validation.labelCount },
    generatedAnswerCount: generatedRows.length,
    noEvidenceCount: rows.length - generatedRows.length,
    retrieval: average(rows, 'recallAtK'),
    citationQuality: {
      status: 'automated_provenance_check_only',
      citationCount: citations.length,
      verifiedCount: verified,
      invalidCount: citations.length - verified,
      verificationRate: citations.length ? verified / citations.length : null,
      answersWithNoCitations: generatedRows.filter(row => row.citationAudit.status === 'missing').length,
      answersWithInvalidCitations: generatedRows.filter(row => ['unverified', 'partially_verified'].includes(row.citationAudit.status)).length
    },
    answerFaithfulness: { status: 'manual_review_required', note: 'Citation provenance does not prove that the answer semantically follows from the cited code.' },
    results: rows
  };
  const output = path.resolve(process.env.EVAL_ANSWER_OUTPUT || 'evaluation/answer-report.json');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(report, null, 2));
  process.stdout.write(`\nReport written to ${output}\n${JSON.stringify(report.citationQuality, null, 2)}\n`);
}
function average(rows, key) {
  const values = rows.map(row => row[key]).filter(Number.isFinite);
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}
main().catch(error => { process.stderr.write(`${error.stack || error.message}\n`); process.exitCode = 1; }).finally(() => pool.end());

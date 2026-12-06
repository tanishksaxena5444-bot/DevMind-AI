const CITATION_PATTERN = /(?:^|[\s([`])((?:[\w@.-]+\/)*[\w@.-]+\.[A-Za-z0-9_-]+):L?(\d+)(?:-L?(\d+))?/g;

/**
 * Check model-authored path/line citations against the exact chunks supplied
 * to the model. This verifies citation provenance, not semantic faithfulness.
 */
function auditCitations(answer, sources = []) {
  const sourceRanges = new Map();
  for (const source of sources) {
    if (!source?.filePath || !Number.isInteger(Number(source.startLine)) || !Number.isInteger(Number(source.endLine))) continue;
    const key = String(source.filePath);
    const ranges = sourceRanges.get(key) || [];
    ranges.push({ start: Number(source.startLine), end: Number(source.endLine) });
    sourceRanges.set(key, ranges);
  }

  const citations = [];
  const text = typeof answer === 'string' ? answer : '';
  for (const match of text.matchAll(CITATION_PATTERN)) {
    const filePath = match[1];
    const startLine = Number(match[2]);
    const endLine = Number(match[3] || match[2]);
    const ranges = sourceRanges.get(filePath) || [];
    let status = 'unsupported_path';
    if (ranges.length) {
      status = endLine < startLine ? 'invalid_range'
        : ranges.some(range => startLine >= range.start && endLine <= range.end) ? 'verified'
          : 'outside_retrieved_evidence';
    }
    citations.push({ filePath, startLine, endLine, status });
  }

  const verified = citations.filter(item => item.status === 'verified').length;
  const invalid = citations.length - verified;
  const status = citations.length === 0 ? 'missing'
    : invalid === 0 ? 'verified'
      : verified > 0 ? 'partially_verified' : 'unverified';

  return {
    status,
    citationCount: citations.length,
    verifiedCount: verified,
    invalidCount: invalid,
    citations
  };
}

module.exports = { auditCitations };

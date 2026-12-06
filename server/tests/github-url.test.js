const test=require('node:test');const assert=require('node:assert/strict');process.env.DATABASE_URL='postgresql://test:test@localhost:5432/test';const {parseGithubUrl}=require('../src/services/github/parseUrl');
test('parses a canonical GitHub repository URL',()=>assert.deepEqual(parseGithubUrl('https://github.com/openai/gym.git'),['openai','gym']));
test('rejects non-GitHub URLs and extra path segments',()=>{assert.throws(()=>parseGithubUrl('https://example.com/a/b'));assert.throws(()=>parseGithubUrl('https://github.com/a/b/tree/main'))});

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const htmlPath = new URL('../artist manager.html', import.meta.url);
const html = fs.readFileSync(htmlPath, 'utf8');

function extractConstFunction(name) {
  const startToken = `const ${name} =`;
  const startIndex = html.indexOf(startToken);
  assert.notEqual(startIndex, -1, `Expected to find const ${name} in artist manager.html`);

  const arrow = html.indexOf('=>', startIndex);
  assert.notEqual(arrow, -1, `Expected ${name} to be an arrow function`);
  const start = html.indexOf('{', arrow);
  assert.notEqual(start, -1, `Expected ${name} to have a function body`);
  let depth = 0;
  let quote = '';
  let escaped = false;
  for (let i = start; i < html.length; i += 1) {
    const char = html[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (char === '\\') {
      escaped = true;
      continue;
    }
    if (quote) {
      if (char === quote) quote = '';
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char;
      continue;
    }
    if (char === '{') depth += 1;
    if (char === '}') {
      depth -= 1;
      if (depth === 0) return html.slice(startIndex, html.indexOf(';', i) + 1);
    }
  }
  assert.fail(`Failed to extract const ${name}`);
}

function loadConstFunctions(names, extraContext = {}) {
  const source = names.map((name) => extractConstFunction(name)).join('\n');
  const context = {
    String,
    Number,
    Math,
    JSON,
    URL,
    ...extraContext
  };
  vm.createContext(context);
  return vm.runInContext(`(() => { ${source}\n return { ${names.join(', ')} }; })()`, context);
}

test('credential-bearing configuration stays out of localStorage', () => {
  const {
    getDefaultWebdavConfig,
    normalizeWebdavConfig,
    getDefaultS3Config,
    normalizeS3Config,
    normalizeAiConfig,
    aiConfigForStorage,
    webdavConfigForStorage,
    s3ConfigForStorage
  } = loadConstFunctions([
    'getDefaultWebdavConfig',
    'normalizeWebdavConfig',
    'getDefaultS3Config',
    'normalizeS3Config',
    'normalizeAiConfig',
    'aiConfigForStorage',
    'webdavConfigForStorage',
    's3ConfigForStorage'
  ]);

  assert.equal(JSON.stringify(aiConfigForStorage({
    titleApiHost: 'https://title.example/v1',
    titleApiKey: ['fixture', 1].join('-'),
    titleModel: 'title-model',
    workflowApiHost: 'https://workflow.example/v1',
    workflowApiKey: ['fixture', 2].join('-'),
    workflowModel: 'workflow-model'
  })), JSON.stringify({
    titleApiHost: 'https://title.example/v1',
    titleModel: 'title-model',
    workflowApiHost: 'https://workflow.example/v1',
    workflowModel: 'workflow-model'
  }));
  assert.equal(JSON.stringify(webdavConfigForStorage({
    endpoint: 'https://dav.example/root',
    username: 'fixture-user',
    password: ['fixture', 3].join('-'),
    filePath: 'backup.json'
  })), JSON.stringify({
    endpoint: 'https://dav.example/root',
    filePath: 'backup.json'
  }));
  assert.equal(JSON.stringify(s3ConfigForStorage({
    endpoint: 'https://s3.example',
    region: 'auto',
    bucket: 'gallery',
    objectKey: 'backup.json',
    accessKeyId: ['fixture', 4].join('-'),
    secretAccessKey: ['fixture', 5].join('-'),
    sessionToken: ['fixture', 6].join('-'),
    forcePathStyle: true,
    provider: 'r2'
  })), JSON.stringify({
    endpoint: 'https://s3.example',
    region: 'auto',
    bucket: 'gallery',
    objectKey: 'backup.json',
    forcePathStyle: true,
    provider: 'r2'
  }));

  assert.equal(JSON.stringify(getDefaultWebdavConfig()), JSON.stringify(normalizeWebdavConfig({})));
  assert.equal(JSON.stringify(getDefaultS3Config()), JSON.stringify(normalizeS3Config({})));
  assert.equal(normalizeAiConfig({}).titleApiKey, '');
});

test('R2 retry recognizes only secure Cloudflare R2 hosts', () => {
  const { isCloudflareR2Endpoint, shouldRetryR2WithUsEast1 } = loadConstFunctions([
    'isCloudflareR2Endpoint',
    'shouldRetryR2WithUsEast1'
  ]);

  assert.equal(isCloudflareR2Endpoint('https://account.r2.cloudflarestorage.com'), true);
  assert.equal(isCloudflareR2Endpoint('https://r2.cloudflarestorage.com'), true);
  for (const endpoint of [
    'https://r2.cloudflarestorage.com.attacker.example',
    'https://evilr2.cloudflarestorage.com.attacker.example',
    'http://account.r2.cloudflarestorage.com',
    'https://account.r2.cloudflarestorage.com@attacker.example',
    'not a url'
  ]) {
    assert.equal(isCloudflareR2Endpoint(endpoint), false, endpoint);
  }

  const response = 'SignatureDoesNotMatch';
  assert.equal(shouldRetryR2WithUsEast1({
    endpoint: 'https://account.r2.cloudflarestorage.com',
    region: 'auto'
  }, response, 403), true);
  assert.equal(shouldRetryR2WithUsEast1({
    endpoint: 'https://r2.cloudflarestorage.com.attacker.example',
    region: 'auto'
  }, response, 403), false);
});

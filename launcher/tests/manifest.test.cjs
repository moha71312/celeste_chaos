const test = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const { writeFile, mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { parseManifest } = require('../dist/main/manifest.js');
const { sha256File } = require('../dist/main/utils.js');

const root = join(__dirname, '..');

test('le manifest fourni est valide', async () => {
  const raw = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'));
  const manifest = parseManifest(raw);
  assert.equal(manifest.minecraftVersion, '1.21.1');
  assert.equal(manifest.fabricLoaderVersion, '0.20.1');
  assert.equal(manifest.javaVersion, 21);
  assert.equal(manifest.mods.length, 4);
  for (const mod of manifest.mods) {
    assert.match(mod.sha256, /^[a-f0-9]{64}$/);
    assert.ok(mod.size > 0);
  }
});

test('un manifest avec une empreinte invalide est refusé', async () => {
  const raw = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'));
  raw.mods[0].sha256 = 'invalide';
  assert.throws(() => parseManifest(raw), /SHA-256/);
});

test('un lien de mod non HTTPS est refusé', async () => {
  const raw = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'));
  raw.mods[0].url = 'http://example.com/mod.jar';
  assert.throws(() => parseManifest(raw), /HTTPS/);
});

test('SHA-256 correspond au contenu du fichier', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'celeste-hash-'));
  try {
    const file = join(directory, 'test.jar');
    const content = Buffer.from('Céleste et Chaos');
    await writeFile(file, content);
    const expected = createHash('sha256').update(content).digest('hex');
    assert.equal(await sha256File(file), expected);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createHash } = require('node:crypto');
const { mkdtemp, mkdir, readFile, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { ModManager } = require('../dist/main/mods.js');

function modEntry(content, url, version) {
  return {
    id: 'test-mod',
    name: 'Test Mod',
    version,
    fileName: 'test-mod.jar',
    url,
    size: content.length,
    sha256: createHash('sha256').update(content).digest('hex'),
  };
}

test('les mods sont installés, mis à jour et conservés en cas de coupure', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'celeste-mods-'));
  const gameDir = join(directory, 'game');
  await mkdir(join(gameDir, 'mods'), { recursive: true });
  await writeFile(join(gameDir, 'mods', 'player.jar'), 'mod du joueur');
  await mkdir(join(gameDir, 'saves'), { recursive: true });
  await writeFile(join(gameDir, 'saves', 'monde.sav'), 'sauvegarde');
  await writeFile(join(gameDir, 'options.txt'), 'options');
  let content = Buffer.from('ancienne version');
  let fail = false;
  const server = http.createServer((request, response) => {
    if (fail) {
      request.socket.destroy();
      return;
    }
    response.writeHead(200, { 'Content-Length': content.length });
    response.end(content);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const url = `http://127.0.0.1:${address.port}/mod.jar`;
  const manager = new ModManager(gameDir);
  try {
    await manager.sync([modEntry(content, url, '1')]);
    assert.equal(await readFile(join(gameDir, 'mods', 'test-mod.jar'), 'utf8'), 'ancienne version');
    content = Buffer.from('nouvelle version');
    await manager.sync([modEntry(content, url, '2')]);
    assert.equal(await readFile(join(gameDir, 'mods', 'test-mod.jar'), 'utf8'), 'nouvelle version');
    fail = true;
    await assert.rejects(() => manager.sync([modEntry(Buffer.from('version cassée'), url, '3')]));
    assert.equal(await readFile(join(gameDir, 'mods', 'test-mod.jar'), 'utf8'), 'nouvelle version');
    const result = await manager.sync([modEntry(Buffer.from('version hors ligne'), url, '3')], { allowOffline: true });
    assert.match(result.warning, /conservée/);
    assert.equal(await readFile(join(gameDir, 'mods', 'test-mod.jar'), 'utf8'), 'nouvelle version');
    assert.equal(await readFile(join(gameDir, 'mods', 'player.jar'), 'utf8'), 'mod du joueur');
    assert.equal(await readFile(join(gameDir, 'saves', 'monde.sav'), 'utf8'), 'sauvegarde');
    assert.equal(await readFile(join(gameDir, 'options.txt'), 'utf8'), 'options');
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});

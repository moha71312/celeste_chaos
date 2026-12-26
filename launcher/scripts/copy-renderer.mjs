import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const destination = join(root, 'dist', 'renderer');
mkdirSync(destination, { recursive: true });
const entries = ['index.html', 'styles.css', 'assets'];
for (const entry of entries) {
  rmSync(join(destination, entry), { recursive: true, force: true });
}
for (const entry of entries) {
  cpSync(join(root, 'src', 'renderer', entry), join(destination, entry), { recursive: true });
}

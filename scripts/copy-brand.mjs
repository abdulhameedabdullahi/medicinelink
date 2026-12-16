/**
 * copy-brand.mjs — copies shared/brand/ into each site's root
 * so every site is self-contained for independent Netlify deploys.
 * Usage: node scripts/copy-brand.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const SOURCE = path.join(root, 'shared', 'brand');

const TARGETS = [
  path.join(root, 'patient-app', 'brand'),
  path.join(root, 'pharmacy-kit', 'brand'),
  path.join(root, 'pharmacy-kit', 'template', 'brand'),
  path.join(root, 'pharmacy-kit', 'sites', 'pharmacy-1', 'dist', 'brand'),
  path.join(root, 'pharmacy-kit', 'sites', 'pharmacy-2', 'dist', 'brand'),
  path.join(root, 'pharmacy-kit', 'sites', 'pharmacy-3', 'dist', 'brand'),
  path.join(root, 'checker', 'brand'),
  path.join(root, 'agentlens', 'web', 'brand'),
];

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath  = path.join(src,  entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

console.log('Copying shared/brand to all sites...');
for (const target of TARGETS) {
  copyDir(SOURCE, target);
  const rel = path.relative(root, target);
  console.log(`  copied → ${rel}`);
}
console.log('Done.');

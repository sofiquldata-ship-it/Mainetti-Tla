import fs from 'fs';
import path from 'path';

function walkDir(dir, callback) {
  fs.readdirSync(dir).forEach(f => {
    const dirPath = path.join(dir, f);
    const stat = fs.statSync(dirPath);
    if (stat.isDirectory()) {
      walkDir(dirPath, callback);
    } else if (stat.isFile() && (f.endsWith('.tsx') || f.endsWith('.ts'))) {
      callback(dirPath);
    }
  });
}

const srcDir = path.resolve('/src');

walkDir(srcDir, (filePath) => {
  let content = fs.readFileSync(filePath, 'utf8');
  let updated = content;

  // Remove placeholder="..."
  updated = updated.replace(/\s+placeholder="[^"]*"/g, '');
  // Remove placeholder='...'
  updated = updated.replace(/\s+placeholder='[^']*'/g, '');
  // Remove placeholder={...}
  updated = updated.replace(/\s+placeholder=\{[^}]*\}/g, '');

  if (updated !== content) {
    fs.writeFileSync(filePath, updated, 'utf8');
    console.log(`Updated: ${filePath}`);
  }
});
console.log('Done removing placeholders.');

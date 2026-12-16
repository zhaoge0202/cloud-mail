const { execSync } = require('node:child_process');
const path = require('node:path');

execSync('pnpm --prefix ../mail-vue install && pnpm --prefix ../mail-vue run build', {
  cwd: path.resolve(__dirname, '..'),
  stdio: 'inherit',
});

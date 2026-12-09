const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const docsDir = path.join(rootDir, 'docs');
const public404Path = path.join(rootDir, 'public', '404.html');
const distIndexPath = path.join(distDir, 'index.html');

if (!fs.existsSync(distDir) || !fs.existsSync(distIndexPath)) {
  console.error('dist/index.html does not exist. Run vite build first.');
  process.exit(1);
}

// 1. Strip the root-only /docs redirect from compiled dist/index.html
let distIndexContent = fs.readFileSync(distIndexPath, 'utf8');
distIndexContent = distIndexContent.replace(
  /\/\* GITHUB_PAGES_ROOT_REDIRECT_START \*\/[\s\S]*?\/\* GITHUB_PAGES_ROOT_REDIRECT_END \*\//g,
  '/* Compiled bundle: running directly */'
);
fs.writeFileSync(distIndexPath, distIndexContent);

// 2. Remove unused AI Studio chat attachment copies from compiled output
const distAistudioAssets = path.join(distDir, 'assets', 'aistudio');
if (fs.existsSync(distAistudioAssets)) {
  fs.rmSync(distAistudioAssets, { recursive: true, force: true });
}

// 3. Ensure dist/.nojekyll and dist/404.html exist and stay consistent with public/404.html
fs.writeFileSync(path.join(distDir, '.nojekyll'), '');

const fallback404Html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Ethiopian Roads Administration ERP Dashboard</title>
    <script>
      // Single Page Apps for GitHub Pages
      // MIT License - https://github.com/rafgraph/spa-github-pages
      var l = window.location;
      var isProjectPage = l.hostname.endsWith('.github.io') || l.hostname.endsWith('.gitlab.io');
      var inDocs = /\\/docs(\\/|$)/.test(l.pathname);
      var pathSegmentsToKeep = (isProjectPage ? 1 : 0) + (inDocs ? 1 : 0);

      l.replace(
        l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') +
        l.pathname.split('/').slice(0, 1 + pathSegmentsToKeep).join('/') + '/?/' +
        l.pathname.slice(1).split('/').slice(pathSegmentsToKeep).join('/').replace(/&/g, '~and~') +
        (l.search ? '&' + l.search.slice(1).replace(/&/g, '~and~') : '') +
        l.hash
      );
    </script>
  </head>
  <body style="font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0;">
    <div style="text-align: center; padding: 24px;">
      <h2 style="font-size: 20px; font-weight: 700; margin-bottom: 8px;">Redirecting to Ethiopian Roads Administration ERP Dashboard...</h2>
      <p style="color: #94a3b8; font-size: 14px;">If you are not redirected automatically, <a href="./" style="color: #38bdf8; font-weight: 600;">click here</a>.</p>
    </div>
  </body>
</html>
`;

const spa404Html = fs.existsSync(public404Path)
  ? fs.readFileSync(public404Path, 'utf8')
  : fallback404Html;

fs.writeFileSync(path.join(distDir, '404.html'), spa404Html);

// 4. Sync dist completely to docs directory
if (fs.existsSync(docsDir)) {
  fs.rmSync(docsDir, { recursive: true, force: true });
}
fs.cpSync(distDir, docsDir, { recursive: true });
fs.writeFileSync(path.join(docsDir, '.nojekyll'), '');
fs.writeFileSync(path.join(docsDir, '404.html'), spa404Html);

// 5. Verify all local script and stylesheet assets referenced by docs/index.html exist
const docsIndexContent = fs.readFileSync(path.join(docsDir, 'index.html'), 'utf8');
const assetMatches = [...docsIndexContent.matchAll(/(?:src|href)=["'](\.\/assets\/[^"']+)["']/g)];
for (const match of assetMatches) {
  const relPath = match[1].replace(/^\.\//, '');
  const fullAssetPath = path.join(docsDir, relPath);
  if (!fs.existsSync(fullAssetPath)) {
    console.error(`Missing asset referenced in docs/index.html: ${relPath}`);
    process.exit(1);
  }
}

console.log(`GitHub Pages assets successfully prepared in /dist and /docs (${assetMatches.length} referenced assets verified)`);

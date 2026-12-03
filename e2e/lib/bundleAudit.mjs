import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.ogg', '.flac', '.aac', '.m4a', '.opus']);
const FORBIDDEN_PHYSICS_PATTERNS = [
  /^@dimforge\/rapier/i,
  /^cannon(-es)?$/i,
  /^ammo(\.js)?$/i,
  /^oimo$/i,
];

function walkFiles(dirPath, results = []) {
  if (!fs.existsSync(dirPath)) return results;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      walkFiles(fullPath, results);
    } else {
      const stat = fs.statSync(fullPath);
      results.push({
        fullPath,
        relPath: fullPath,
        size: stat.size,
      });
    }
  }
  return results;
}

export function runBuild(projectRoot) {
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(npmCmd, ['run', 'build'], {
    cwd: projectRoot,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    windowsHide: true,
    timeout: 120000,
  });

  return {
    exitCode: result.status ?? -1,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    error: result.error ? result.error.message : null,
  };
}

export function auditDist(projectRoot) {
  const distDir = path.join(projectRoot, 'dist');
  const publicDir = path.join(projectRoot, 'public');
  const srcAssetsDir = path.join(projectRoot, 'src', 'assets');
  const publicIconsSvg = path.join(publicDir, 'icons.svg');

  const distFiles = walkFiles(distDir).map((f) => ({
    ...f,
    relPath: path.relative(distDir, f.fullPath).replace(/\\/g, '/'),
  }));
  const publicFiles = walkFiles(publicDir).map((f) => ({
    ...f,
    relPath: path.relative(publicDir, f.fullPath).replace(/\\/g, '/'),
  }));

  const distBytes = distFiles.reduce((acc, f) => acc + f.size, 0);
  const hasIndexHtml = distFiles.some((f) => f.relPath === 'index.html');
  const jsFiles = distFiles.filter((f) => f.relPath.startsWith('assets/') && f.relPath.endsWith('.js'));
  const cssFiles = distFiles.filter((f) => f.relPath.startsWith('assets/') && f.relPath.endsWith('.css'));

  const externalAudioFiles = [
    ...distFiles.filter((f) => AUDIO_EXTENSIONS.has(path.extname(f.relPath).toLowerCase())).map((f) => `dist/${f.relPath}`),
    ...publicFiles.filter((f) => AUDIO_EXTENSIONS.has(path.extname(f.relPath).toLowerCase())).map((f) => `public/${f.relPath}`),
  ];

  const externalAudioUrlRefs = [];
  const bloodColorRefs = [];
  const physicsBundleRefs = [];
  const e2eInDist = distFiles.filter((f) => f.relPath === 'e2e' || f.relPath.startsWith('e2e/')).map((f) => f.relPath);

  for (const file of [...jsFiles, ...cssFiles]) {
    const content = fs.readFileSync(file.fullPath, 'utf8');
    const audioMatch = content.match(/new\s+Audio\s*\(\s*(['"`])([^'"`]+)\1/g);
    if (audioMatch) {
      externalAudioUrlRefs.push({ file: file.relPath, matches: audioMatch });
    }
    const extAudioStringMatch = content.match(/['"`][^'"`\s]+\.(mp3|wav|ogg|flac|aac|m4a|opus)(\?[^'"`\s]*)?['"`]/gi);
    if (extAudioStringMatch) {
      externalAudioUrlRefs.push({ file: file.relPath, matches: extAudioStringMatch });
    }
    if (/#ff4757/i.test(content) || /0xff4757/i.test(content) || /\b16729943\b/.test(content)) {
      bloodColorRefs.push(file.relPath);
    }
    if (/@dimforge\/rapier3d/i.test(content) || /\bRapier\b/.test(content) || /\bCANNON\b/.test(content) || /\bOIMO\b/.test(content)) {
      physicsBundleRefs.push(file.relPath);
    }
  }

  const pkgJson = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'));
  const declaredDeps = [
    ...Object.keys(pkgJson.dependencies || {}),
    ...Object.keys(pkgJson.devDependencies || {}),
  ];
  const forbiddenDeclaredDeps = declaredDeps.filter((dep) =>
    FORBIDDEN_PHYSICS_PATTERNS.some((rx) => rx.test(dep))
  );

  let lockfileRootDeps = [];
  const lockPath = path.join(projectRoot, 'package-lock.json');
  if (fs.existsSync(lockPath)) {
    const lockJson = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    const rootPkg = lockJson.packages?.[''] || {};
    lockfileRootDeps = [
      ...Object.keys(rootPkg.dependencies || {}),
      ...Object.keys(rootPkg.devDependencies || {}),
    ];
  }
  const forbiddenLockRootDeps = lockfileRootDeps.filter((dep) =>
    FORBIDDEN_PHYSICS_PATTERNS.some((rx) => rx.test(dep))
  );

  return {
    distExists: fs.existsSync(distDir),
    distBytes,
    distSizeLimitBytes: 8 * 1024 * 1024,
    hasIndexHtml,
    jsFilesCount: jsFiles.length,
    cssFilesCount: cssFiles.length,
    externalAudioFiles,
    externalAudioUrlRefs,
    forbiddenDeclaredDeps,
    forbiddenLockRootDeps,
    physicsBundleRefs,
    hasPublicIconsSvg: fs.existsSync(publicIconsSvg),
    hasSrcAssetsDir: fs.existsSync(srcAssetsDir),
    e2eInDist,
    bloodColorRefs,
    fileList: distFiles.map((f) => ({ path: f.relPath, bytes: f.size })),
  };
}

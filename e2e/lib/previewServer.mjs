import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      server.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

async function waitForHttp200(url, proc, getLogs, timeoutMs = 12000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`vite preview exited prematurely with code ${proc.exitCode}. Logs:\n${getLogs()}`);
    }
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`Timed out waiting for vite preview at ${url}. Logs:\n${getLogs()}`);
}

export async function startPreviewServer(projectRoot) {
  const distIndex = path.join(projectRoot, 'dist', 'index.html');
  if (!fs.existsSync(distIndex)) {
    throw new Error(`Missing ${distIndex}; run 'npm run build' before starting vite preview.`);
  }

  const viteBin = path.join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!fs.existsSync(viteBin)) {
    throw new Error(`Missing vite binary at ${viteBin}`);
  }

  const port = await getFreePort();
  const url = `http://127.0.0.1:${port}/`;

  const proc = spawn(
    process.execPath,
    [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      cwd: projectRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    }
  );

  let logs = '';
  proc.stdout.on('data', (chunk) => {
    logs += chunk.toString();
  });
  proc.stderr.on('data', (chunk) => {
    logs += chunk.toString();
  });

  const stop = async () => {
    if (proc.exitCode !== null || proc.killed) return;
    const pid = proc.pid;
    try {
      proc.kill('SIGTERM');
    } catch {
      // Ignore
    }

    const exited = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), 1500);
      proc.once('exit', () => {
        clearTimeout(timer);
        resolve(true);
      });
    });

    if (!exited && pid && process.platform === 'win32') {
      try {
        execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
          stdio: 'ignore',
          windowsHide: true,
          timeout: 3000,
        });
      } catch {
        // Process already exited
      }
    } else if (!exited) {
      try {
        proc.kill('SIGKILL');
      } catch {
        // Ignore
      }
    }
  };

  try {
    await waitForHttp200(url, proc, () => logs);
  } catch (err) {
    await stop();
    throw err;
  }

  return { url, port, pid: proc.pid, stop };
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function ensureWritableDir(primaryDir: string, fallbackDir: string): string {
  const isVercel = Boolean(process.env.VERCEL);
  if (!isVercel) {
    try {
      if (!fs.existsSync(primaryDir)) {
        fs.mkdirSync(primaryDir, { recursive: true });
      }
      fs.accessSync(primaryDir, fs.constants.W_OK);
      return primaryDir;
    } catch {
      // Fall back to OS temp dir on read-only filesystems
    }
  }
  if (!fs.existsSync(fallbackDir)) {
    fs.mkdirSync(fallbackDir, { recursive: true });
  }
  return fallbackDir;
}

export function getDataDir(): string {
  return ensureWritableDir(
    path.resolve(process.cwd(), 'data'),
    path.join(os.tmpdir(), 'nas_grocery_data'),
  );
}

export function getSqliteDbPath(): string {
  if (process.env.SQLITE_DB_PATH) {
    return path.resolve(process.cwd(), process.env.SQLITE_DB_PATH);
  }
  return path.join(getDataDir(), 'nas_grocery.db');
}

export function getUploadsDir(): string {
  return ensureWritableDir(
    path.resolve(process.cwd(), 'uploads'),
    path.join(os.tmpdir(), 'nas_grocery_uploads'),
  );
}

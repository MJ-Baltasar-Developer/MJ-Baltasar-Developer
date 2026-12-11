import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Absolute path to the project's Python (fonttools lives in .venv): Scripts\python.exe on Windows, bin/python elsewhere.
const root = fileURLToPath(new URL('..', import.meta.url));
export const venvPython =
  process.platform === 'win32'
    ? path.join(root, '.venv', 'Scripts', 'python.exe')
    : path.join(root, '.venv', 'bin', 'python');

/**
 * Lightweight static preview server for local development.
 * StrumTab itself is 100% static (zero backend, zero local database) and runs identically on GitHub Pages.
 */

import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.use(express.static(__dirname, { etag: false, maxAge: 0 }));

app.listen(PORT, '127.0.0.1', () => {
  console.log(`StrumTab static preview listening at http://localhost:${PORT} (100% GitHub Pages mode — zero local DB)`);
});

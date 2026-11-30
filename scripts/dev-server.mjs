#!/usr/bin/env node
/**
 * Локальный dev-сервер: статика + Netlify Function.
 * Хранилище — .data/db.json, production — Netlify Blobs.
 */

import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';

process.env.SANTA_LOCAL_DATA = path.join(root, '.data');
process.env.ADMIN_LOGIN = process.env.ADMIN_LOGIN || 'admin';
process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'LocalDev-Santa-2027';
process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'local-dev-secret-santa-bureau';

const { default: handler } = await import('../netlify/functions/api.mjs');

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
};

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function serveStatic(req, res, pathname) {
  if (pathname === '/') pathname = '/index.html';
  const file = path.resolve(root, `.${pathname}`);
  if (!file.startsWith(root + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  try {
    const stat = await fs.stat(file);
    if (!stat.isFile()) throw new Error('not a file');
    const content = await fs.readFile(file);
    res.writeHead(200, {
      'Content-Type': mime[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><meta charset="utf-8"><title>404</title><body style="background:#0a0c11;color:#f4efe5;font-family:Georgia,serif;text-align:center;padding:80px"><h1 style="font-size:72px">404</h1><p>Страница не найдена.</p><p><a href="/" style="color:#d7b578">На главную</a></p>');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || `${host}:${port}`}`);
  if (url.pathname.startsWith('/api/')) {
    try {
      const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await readBody(req);
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (Array.isArray(value)) headers.set(key, value.join(', '));
        else if (value !== undefined) headers.set(key, value);
      }
      const request = new Request(url.toString(), {
        method: req.method,
        headers,
        body,
      });
      const response = await handler(request);
      const responseBody = Buffer.from(await response.arrayBuffer());
      const responseHeaders = {};
      response.headers.forEach((value, key) => {
        responseHeaders[key] = value;
      });
      res.writeHead(response.status, responseHeaders);
      res.end(responseBody);
    } catch (error) {
      console.error(error);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Dev server error' }));
    }
    return;
  }
  await serveStatic(req, res, decodeURIComponent(url.pathname));
});

server.listen(port, host, () => {
  console.log(`\n  Dev: http://${host}:${port}`);
  console.log(`  Admin: http://${host}:${port}/admin.html\n`);
});

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import ideasRouter from './routes/ideas.js';
import systemRouter from './routes/system.js';
import { initAutoRadarScheduler } from './services/autoRadarService.js';
import {
  createAuthToken,
  extractBearerToken,
  isAuthEnabled,
  requirePasscodeAuth,
  verifyAuthToken,
  verifyPasscode,
} from './services/authService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 5000;
const HOST = process.env.HOST || '0.0.0.0';
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/painpoint-radar';

const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean)
  : true;

app.use(
  cors({
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    mongoState: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  });
});

app.get('/api/auth/status', (req, res) => {
  const authRequired = isAuthEnabled();
  const token = extractBearerToken(req);
  const authenticated = !authRequired || verifyAuthToken(token);
  res.json({ authRequired, authenticated });
});

app.post('/api/auth/login', (req, res) => {
  if (!isAuthEnabled()) {
    return res.json({ authRequired: false, authenticated: true, token: null });
  }

  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
  if (!verifyPasscode(passcode)) {
    return res.status(401).json({ error: 'Invalid passcode.' });
  }

  return res.json({
    authRequired: true,
    authenticated: true,
    token: createAuthToken(),
  });
});

app.use('/api/system', requirePasscodeAuth, systemRouter);
app.use('/api', requirePasscodeAuth, ideasRouter);

// Serve built Angular frontend when available (single-port production/VM mode)
const frontendDistDir = path.resolve(__dirname, '../frontend/dist/frontend/browser');
if (fs.existsSync(path.join(frontendDistDir, 'index.html'))) {
  app.use(express.static(frontendDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(frontendDistDir, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  const statusCode = err.statusCode || 500;
  console.error('[PainPoint Radar API Error]', err.message);
  res.status(statusCode).json({
    error: err.message || 'An unexpected server error occurred.',
  });
});

async function startServer() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log(`Connected to MongoDB at ${MONGO_URI}`);
    await initAutoRadarScheduler();
    app.listen(PORT, HOST, () => {
      console.log(`PainPoint Radar backend listening on http://${HOST}:${PORT}`);
    });
  } catch (err) {
    console.error('Failed to connect to MongoDB:', err.message);
    process.exit(1);
  }
}

startServer();

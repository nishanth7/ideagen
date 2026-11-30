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

app.use('/api/system', systemRouter);
app.use('/api', ideasRouter);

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

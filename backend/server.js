import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import ideasRouter from './routes/ideas.js';
import { initAutoRadarScheduler } from './services/autoRadarService.js';

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/painpoint-radar';

app.use(
  cors({
    origin: [
      'http://localhost:4200',
      'http://127.0.0.1:4200',
      'http://localhost:4300',
      'http://127.0.0.1:4300',
    ],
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

app.use('/api', ideasRouter);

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
    app.listen(PORT, () => {
      console.log(`PainPoint Radar backend listening on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('Failed to connect to MongoDB:', err.message);
    process.exit(1);
  }
}

startServer();

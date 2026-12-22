import http from 'http';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { runMigrationsAndSeed } from './db/index.js';
import { attachWebSocketServer } from './ws/hub.js';
import { startDemoSimulator } from './engine/simulator.js';

import healthRouter from './routes/health.js';
import authRouter from './routes/auth.js';
import matchesRouter from './routes/matches.js';
import predictionsRouter from './routes/predictions.js';
import chatRouter from './routes/chat.js';
import askRouter from './routes/ask.js';
import simulateRouter from './routes/simulate.js';

const app = express();
app.use(cors());
app.use(express.json());

app.use('/api', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/matches', matchesRouter);
app.use('/api/matches', predictionsRouter);
app.use('/api/matches', chatRouter);
app.use('/api/matches', askRouter);
app.use('/api/matches', simulateRouter);

const server = http.createServer(app);
attachWebSocketServer(server);

async function start() {
  await runMigrationsAndSeed();
  server.listen(config.port, () => {
    console.log(`Krikbuzz Live backend listening on http://localhost:${config.port}`);
    startDemoSimulator();
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

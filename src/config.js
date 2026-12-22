import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT || 3000),
  databaseUrl: process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/krikbuzz',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  adminEmail: process.env.ADMIN_EMAIL || 'admin@krikbuzz.local',
  adminPassword: process.env.ADMIN_PASSWORD || 'admin-change-me',
  adminName: process.env.ADMIN_NAME || 'Match Admin',
  simulatorEnabled: process.env.SIMULATOR_ENABLED !== 'false',
  simulatorIntervalMs: Number(process.env.SIMULATOR_INTERVAL_MS || 2500),
};

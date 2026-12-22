import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: config.databaseUrl,
  max: 20,
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function runMigrationsAndSeed() {
  const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await pool.query(schemaSql);

  // Seed always-live demo match
  await pool.query(
    `INSERT INTO matches (id, title, team_a, team_b, status, total_overs_per_innings)
     VALUES ('demo', 'IND vs AUS — Demo T5', 'India', 'Australia', 'live', 5)
     ON CONFLICT (id) DO NOTHING`
  );

  // Seed optional admin account
  if (config.adminEmail && config.adminPassword) {
    const hash = await bcrypt.hash(config.adminPassword, 10);
    await pool.query(
      `INSERT INTO users (email, password_hash, name, role)
       VALUES ($1, $2, $3, 'admin')
       ON CONFLICT (email) DO NOTHING`,
      [config.adminEmail.toLowerCase(), hash, config.adminName]
    );
  }
}

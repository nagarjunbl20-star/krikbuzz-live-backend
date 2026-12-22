import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { pool } from '../db/index.js';
import { signToken } from '../auth/middleware.js';

const router = Router();

router.post('/signup', async (req, res) => {
  const { email, password, name } = req.body || {};
  if (!email || !password || !name) {
    return res.status(400).json({ error: 'email, password, and name are required' });
  }
  const normalizedEmail = String(email).trim().toLowerCase();
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'password must be at least 6 characters' });
  }

  try {
    const hash = await bcrypt.hash(String(password), 10);
    const { rows } = await pool.query(
      `INSERT INTO users (email, password_hash, name, role)
       VALUES ($1, $2, $3, 'fan')
       RETURNING id, email, name, role`,
      [normalizedEmail, hash, String(name).trim()]
    );
    const user = rows[0];
    const token = signToken(user);
    return res.status(201).json({ token, user });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Email already registered' });
    }
    return res.status(500).json({ error: 'Failed to create account' });
  }
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'email and password are required' });
  }
  try {
    const { rows } = await pool.query(
      `SELECT id, email, name, role, password_hash FROM users WHERE email = $1`,
      [String(email).trim().toLowerCase()]
    );
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const row = rows[0];
    const ok = await bcrypt.compare(String(password), row.password_hash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const user = { id: row.id, email: row.email, name: row.name, role: row.role };
    const token = signToken(user);
    return res.json({ token, user });
  } catch {
    return res.status(500).json({ error: 'Login failed' });
  }
});

export default router;

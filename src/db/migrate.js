import { pool, runMigrationsAndSeed } from './index.js';

runMigrationsAndSeed()
  .then(() => {
    console.log('Migrations and seed completed.');
    return pool.end();
  })
  .catch((err) => {
    console.error('Migration failed:', err);
    process.exit(1);
  });

import { createDatabase } from './client.js';
import { seedDatabase } from './seed.js';

const forceReset = process.argv.includes('--reset');

const db = await createDatabase();
await seedDatabase(db, forceReset);
console.log(forceReset ? 'SmartCare AI database reset and seeded.' : 'SmartCare AI database seeded.');
await db.close();

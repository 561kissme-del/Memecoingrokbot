// Lessons run on their own thread so studying never delays a price.
import { parentPort } from 'node:worker_threads';
import { lesson } from './learner.js';

parentPort.on('message', (job) => {
  try { parentPort.postMessage({ ok: true, result: lesson(job) }); } catch (e) { parentPort.postMessage({ ok: false, error: e.stack }); }
});

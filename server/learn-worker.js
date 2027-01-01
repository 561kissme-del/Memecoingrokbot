// Lessons run on their own thread so studying never delays a price.
import { parentPort } from 'node:worker_threads';
import { lesson } from './learner.js';
import { teachMinis } from './minis.js';
import { sellerLesson } from './seller.js';

parentPort.on('message', (job) => {
  let seller = null, minis = null;
  try { if (job.seller) seller = sellerLesson({ ...job.seller, now: job.now }); } catch (e) { console.error('[seller]', e); } // a problem here must not cost the main lesson
  try { minis = teachMinis(job.rows, job.bots || []); } catch (e) { console.error('[minis]', e); }
  try { parentPort.postMessage({ ok: true, seller, minis, result: lesson(job) }); } catch (e) { parentPort.postMessage({ ok: false, error: e.stack }); }
});

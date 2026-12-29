import { writePdf } from './document.ts';
import type { PdfTask } from './task.ts';

// Program of the process that writes one PDF, so that the server keeps answering meanwhile. It answers with the file or
// an error. As soon as the server has that or is gone, the process ends, which gives all its memory back.

process.on('disconnect', () => process.exit());
process.once('message', async (task) => {
  process.send!(await writePdf(task as PdfTask).catch((error: Error) => error));
});

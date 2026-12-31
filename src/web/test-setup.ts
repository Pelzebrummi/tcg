// Loaded before every test of the web app.
import 'fake-indexeddb/auto';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// One second, the default, is short on a busy machine. Tests that pass do not get slower by it.
configure({ asyncUtilTimeout: 4000 });
afterEach(cleanup);
// Nothing is laid out here. Without this, every place in the window would be one on the scroll bar beside the page.
for (const width of ['clientWidth', 'offsetWidth'])
  Object.defineProperty(document.documentElement, width, { configurable: true, get: () => innerWidth });

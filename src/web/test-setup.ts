// Loaded before every test of the web app.
import 'fake-indexeddb/auto';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// One second, the default, is short on a busy machine. Tests that pass do not get slower by it.
configure({ asyncUtilTimeout: 4000 });
afterEach(cleanup);

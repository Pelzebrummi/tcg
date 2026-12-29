import { get } from 'node:http';

// Docker asks with this file whether the app is well. The image has neither curl nor wget.
get(`http://127.0.0.1:${process.env.KARTEI_PORT ?? 4280}/api/health`, (response) => {
  process.exit(response.statusCode === 200 ? 0 : 1);
}).on('error', () => process.exit(1));

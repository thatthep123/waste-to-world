import { spawn } from 'node:child_process';
import { once } from 'node:events';
const children = [
  spawn(process.execPath, ['server/index.mjs'], { stdio:'inherit', env:{...process.env,W2W_MODE:'demo',W2W_PORT:'4173',W2W_DEV_ORIGIN:'http://127.0.0.1:5173'} }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { stdio:'inherit' }),
];
function stop() { for (const child of children) if (child.exitCode === null) child.kill(); }
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
const [code] = await Promise.race(children.map(child => once(child,'exit')));
stop();
process.exitCode = code ?? 0;

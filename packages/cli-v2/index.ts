/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { App } from './src/app.js';

async function main() {
  const argv = await yargs(hideBin(process.argv))
    .option('agent', {
      alias: 'a',
      type: 'string',
      description: 'Agent name to connect to',
      default: '[ALL]',
    })
    .option('harness', {
      alias: 'h',
      type: 'string',
      description: 'Harness WebSocket URL',
      default: 'ws://localhost:3001',
    })
    .option('model', {
      alias: 'm',
      type: 'string',
      description:
        "Specify model with --model flag (creates agent if it doesn't exist)",
    })
    .help()
    .parse();

  const app = new App(argv.agent, argv.harness, argv.model);
  app.start();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

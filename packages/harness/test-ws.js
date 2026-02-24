/* eslint-disable */
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { WebSocket } from 'ws';
const ws = new WebSocket('ws://localhost:3001');

ws.on('open', () => {
  console.log('Connected');
  ws.send(JSON.stringify({ type: 'subscribe', agent: 'alice' }));
  ws.send(
    JSON.stringify({
      type: 'ask',
      agent: 'alice',
      question:
        'hello alice, please use send_message_to_agent to ask bob what his favorite color is.',
    }),
  );
});

ws.on('message', (data) => {
  console.log('Received:', data.toString());
});

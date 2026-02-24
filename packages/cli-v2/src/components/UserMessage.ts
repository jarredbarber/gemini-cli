/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Container, Text } from '@mariozechner/pi-tui';
import chalk from 'chalk';

export class UserMessage extends Container {
  constructor(text: string) {
    super();
    this.addChild(new Text(chalk.bold.green('You: ') + text, 1, 0));
  }
}

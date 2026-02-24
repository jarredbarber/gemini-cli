/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Container, Text } from '@mariozechner/pi-tui';
import chalk from 'chalk';

export class ThoughtMessage extends Container {
  private textComponent: Text;

  constructor(summary: string = 'Thinking...') {
    super();
    this.textComponent = new Text(
      chalk.dim.italic(`Thinking: ${summary}`),
      1,
      0,
    );
    this.addChild(this.textComponent);
  }

  setSummary(summary: string): void {
    this.textComponent.setText(chalk.dim.italic(`Thinking: ${summary}`));
  }
}

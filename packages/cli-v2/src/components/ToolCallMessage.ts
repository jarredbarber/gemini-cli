/* eslint-disable */
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Container, Text, Markdown } from '@mariozechner/pi-tui';
import chalk from 'chalk';
import { theme } from '../theme.js';

export class ToolCallMessage extends Container {
  private resultContainer: Container;

  constructor(name: string, args: string = '') {
    super();
    this.addChild(new Text(chalk.dim.yellow(`🛠️ Tool Call: ${name}`), 1, 0));
    if (args) {
      this.addChild(new Text(chalk.dim.yellow(`   Args: ${args}`), 1, 0));
    }
    this.resultContainer = new Container();
    this.addChild(this.resultContainer);
  }

  setResult(result: any): void {
    this.resultContainer.clear();
    const content = result.content || JSON.stringify(result);
    this.resultContainer.addChild(
      new Text(chalk.dim.green(`   Result:`), 1, 0),
    );
    this.resultContainer.addChild(new Markdown(content, 5, 0, theme));
  }
}

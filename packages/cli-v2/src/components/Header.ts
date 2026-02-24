/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Container, Text, Box } from '@mariozechner/pi-tui';
import chalk from 'chalk';

export class Header extends Container {
  private title: Text;
  private status: Text;

  constructor(agentName: string) {
    super();
    const box = new Box();
    this.title = new Text(
      chalk.bold.magenta(` Gemini CLI v2 - Agent: ${agentName} `),
    );
    this.status = new Text(chalk.green(' ● Connected '));

    box.addChild(this.title);
    box.addChild(this.status);
    this.addChild(box);
  }

  setTitle(text: string): void {
    this.title.setText(` ${text} `);
  }

  setStatus(text: string, color: (t: string) => string = chalk.green): void {
    this.status.setText(color(` ${text} `));
  }
}

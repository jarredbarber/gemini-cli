/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Container, Text } from "@mariozechner/pi-tui";
import chalk from "chalk";

export class ToolCallMessage extends Container {
  constructor(name: string, args: string = "") {
    super();
    this.addChild(new Text(chalk.dim.yellow(`🛠️ Tool Call: ${name}`), 1, 0));
    if (args) {
       this.addChild(new Text(chalk.dim.yellow(`   Args: ${args}`), 1, 0));
    }
  }
}

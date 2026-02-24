/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Container, Markdown, type MarkdownTheme } from "@mariozechner/pi-tui";
import { theme } from "../theme.js";

export class AssistantMessage extends Container {
  private markdown: Markdown;
  private text: string = "";

  constructor(initialText: string = "", markdownTheme: MarkdownTheme = theme) {
    super();
    this.text = initialText;
    this.markdown = new Markdown(this.text, 2, 0, markdownTheme);
    this.addChild(this.markdown);
  }

  appendText(text: string): void {
    this.text += text;
    this.markdown.setText(this.text);
  }

  setText(text: string): void {
    this.text = text;
    this.markdown.setText(this.text);
  }
}

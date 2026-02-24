/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect, it, describe, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type { ConversationRecord } from './chatRecordingService.js';
import { ChatRecordingService } from './chatRecordingService.js';
import type { Config } from '../config/config.js';
import { getProjectHash } from '../utils/paths.js';

vi.mock('../utils/paths.js');
vi.mock('node:crypto', () => {
  let count = 0;
  return {
    randomUUID: vi.fn(() => `test-uuid-${count++}`),
    createHash: vi.fn(() => ({
      update: vi.fn(() => ({
        digest: vi.fn(() => 'mocked-hash'),
      })),
    })),
  };
});

describe('ChatRecordingService.fork', () => {
  let chatRecordingService: ChatRecordingService;
  let mockConfig: Config;
  let testTempDir: string;

  beforeEach(async () => {
    testTempDir = await fs.promises.mkdtemp(
      path.join(os.tmpdir(), 'chat-recording-fork-test-'),
    );

    mockConfig = {
      getSessionId: vi.fn().mockReturnValue('test-session-id'),
      getSessionFile: vi.fn().mockReturnValue(undefined),
      getProjectRoot: vi.fn().mockReturnValue('/test/project/root'),
      storage: {
        getProjectTempDir: vi.fn().mockReturnValue(testTempDir),
      },
      getModel: vi.fn().mockReturnValue('gemini-pro'),
      getDebugMode: vi.fn().mockReturnValue(false),
      getToolRegistry: vi.fn().mockReturnValue({
        getTool: vi.fn().mockReturnValue({
          displayName: 'Test Tool',
          description: 'A test tool',
          isOutputMarkdown: false,
        }),
      }),
    } as unknown as Config;

    vi.mocked(getProjectHash).mockReturnValue('test-project-hash');
    chatRecordingService = new ChatRecordingService(mockConfig);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (testTempDir) {
      await fs.promises.rm(testTempDir, { recursive: true, force: true });
    }
  });

  it('should fork a conversation from a specific message ID', async () => {
    chatRecordingService.initialize();

    // Record some messages
    chatRecordingService.recordMessage({
      type: 'user',
      content: 'msg1',
      model: 'm',
    });
    chatRecordingService.recordMessage({
      type: 'gemini',
      content: 'msg2',
      model: 'm',
    });
    chatRecordingService.recordMessage({
      type: 'user',
      content: 'msg3',
      model: 'm',
    });

    const originalConv = chatRecordingService.getConversation()!;
    const secondMsgId = originalConv.messages[1].id;

    const result = await chatRecordingService.fork(
      secondMsgId,
      'new-session-id',
    );

    expect(result.sessionId).toBe('new-session-id');
    expect(fs.existsSync(result.filePath)).toBe(true);

    const forkedConv = JSON.parse(
      fs.readFileSync(result.filePath, 'utf8'),
    ) as ConversationRecord;
    expect(forkedConv.sessionId).toBe('new-session-id');
    expect(forkedConv.messages).toHaveLength(2);
    expect(forkedConv.messages[0].content).toBe('msg1');
    expect(forkedConv.messages[1].content).toBe('msg2');
    expect(forkedConv.projectHash).toBe(originalConv.projectHash);
  });

  it('should fork with a random UUID if no newSessionId is provided', async () => {
    chatRecordingService.initialize();
    chatRecordingService.recordMessage({
      type: 'user',
      content: 'msg1',
      model: 'm',
    });
    const originalConv = chatRecordingService.getConversation()!;
    const firstMsgId = originalConv.messages[0].id;

    const result = await chatRecordingService.fork(firstMsgId);

    expect(result.sessionId).toMatch(/^test-uuid-/);
    expect(fs.existsSync(result.filePath)).toBe(true);
  });

  it('should throw error if messageId is not found', async () => {
    chatRecordingService.initialize();
    chatRecordingService.recordMessage({
      type: 'user',
      content: 'msg1',
      model: 'm',
    });

    await expect(chatRecordingService.fork('non-existent')).rejects.toThrow(
      'Message ID non-existent not found',
    );
  });

  it('should throw error if service is not initialized', async () => {
    await expect(chatRecordingService.fork('some-id')).rejects.toThrow(
      'Chat recording service not initialized',
    );
  });
});

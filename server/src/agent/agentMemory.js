export class AgentMemory {
  constructor() {
    this.messages = [];
    this.responseInput = [];
    this.evidenceReferences = new Set();
  }

  setSystemPrompt(content) {
    if (this.messages.length > 0 && this.messages[0].role === 'system') {
      this.messages[0] = { role: 'system', content };
    } else {
      this.messages.unshift({ role: 'system', content });
    }

    // GPT-6.2 prompt caching recommends developer role at index 0 of Responses API input
    if (this.responseInput.length > 0 && this.responseInput[0].role === 'developer') {
      this.responseInput[0] = { role: 'developer', content };
    } else {
      this.responseInput.unshift({ role: 'developer', content });
    }
  }

  addUserMessage(content) {
    this.messages.push({ role: 'user', content });
    this.responseInput.push({ role: 'user', content });
  }

  addAssistantMessage(assistantMessage) {
    const cleanMessage = {
      role: 'assistant',
      content: assistantMessage?.content ?? null,
    };

    if (Array.isArray(assistantMessage?.tool_calls) && assistantMessage.tool_calls.length > 0) {
      cleanMessage.tool_calls = assistantMessage.tool_calls.map((tc) => ({
        id: tc.id,
        type: tc.type || 'function',
        function: {
          name: tc.function?.name,
          arguments: tc.function?.arguments || '{}',
        },
      }));
    }

    this.messages.push(cleanMessage);
  }

  addToolResult(toolCallId, payload) {
    this.messages.push({
      role: 'tool',
      tool_call_id: toolCallId,
      content: JSON.stringify(payload),
    });
  }

  appendResponseOutput(outputItems = []) {
    for (const item of outputItems) {
      if (item && typeof item === 'object') {
        this.responseInput.push(item);
      }
    }
  }

  addResponseToolOutput(callId, payload) {
    this.responseInput.push({
      type: 'function_call_output',
      call_id: callId,
      output: JSON.stringify(payload),
    });
  }

  addEvidenceReferences(refs = []) {
    for (const ref of refs) {
      if (ref != null && String(ref).trim()) {
        this.evidenceReferences.add(String(ref).trim());
      }
    }
  }

  getMessages() {
    return this.messages;
  }

  getResponseInput() {
    return this.responseInput;
  }

  getEvidenceReferences() {
    return Array.from(this.evidenceReferences);
  }

  /**
   * Restores saved conversation state while omitting bulky historical reasoning blocks
   * so resumed LLM turns stay compact and retain collected tool results cleanly.
   */
  restoreFromSaved(savedConversation = [], savedToolCalls = []) {
    if (Array.isArray(savedConversation) && savedConversation.length > 0) {
      const first = savedConversation[0];
      if (first?.role === 'developer' || first?.type) {
        this.responseInput = savedConversation
          .filter((item) => item && typeof item === 'object' && item.type !== 'reasoning')
          .map((item) => ({ ...item }));
      } else {
        this.messages = savedConversation
          .filter((item) => item && typeof item === 'object')
          .map((m) => ({ ...m }));
      }
    }

    for (const call of savedToolCalls || []) {
      this.addEvidenceReferences(call.evidenceReferences || []);
    }
  }
}

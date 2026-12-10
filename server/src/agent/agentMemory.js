export class AgentMemory {
  constructor() {
    this.messages = [];
    this.evidenceReferences = new Set();
  }

  setSystemPrompt(content) {
    if (this.messages.length > 0 && this.messages[0].role === 'system') {
      this.messages[0] = { role: 'system', content };
    } else {
      this.messages.unshift({ role: 'system', content });
    }
  }

  addUserMessage(content) {
    this.messages.push({ role: 'user', content });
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

  getEvidenceReferences() {
    return Array.from(this.evidenceReferences);
  }

  restoreFromSaved(savedMessages = [], savedToolCalls = []) {
    if (Array.isArray(savedMessages) && savedMessages.length > 0) {
      this.messages = savedMessages.map((m) => ({ ...m }));
    }

    for (const call of savedToolCalls || []) {
      this.addEvidenceReferences(call.evidenceReferences || []);
    }
  }
}

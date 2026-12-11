function canonicalizeValue(value) {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      const v = value[key];
      if (v !== undefined) {
        sorted[key] = canonicalizeValue(v);
      }
    }
    return sorted;
  }
  if (typeof value === 'string') {
    return value.trim();
  }
  return value;
}

export class ExecutionState {
  constructor({
    investigationId,
    model,
    executionMode = 'agent',
    maxIterations = 8,
    timeoutMs = 60000,
    startedAt = new Date(),
  }) {
    this.investigationId = investigationId;
    this.model = model;
    this.executionMode = executionMode === 'deterministic' ? 'deterministic' : 'agent';
    this.maxIterations = maxIterations;
    this.timeoutMs = timeoutMs;
    this.startedAt = startedAt instanceof Date ? startedAt : new Date(startedAt);
    this.runStartedMs = Date.now();
    this.completedAt = null;
    this.iterationCount = 0;
    this.agentStatus = 'RUNNING';
    this.stoppingReason = '';
    this.selectedTools = new Set();
    this.toolCalls = [];
    this.seenSignatures = new Set();
    this.errors = [];
  }

  resetRunTimer(additionalIterations = null, timeoutMs = null) {
    this.runStartedMs = Date.now();
    if (typeof timeoutMs === 'number' && timeoutMs > 0) {
      this.timeoutMs = timeoutMs;
    }
    if (typeof additionalIterations === 'number' && additionalIterations > 0) {
      this.maxIterations = this.iterationCount + additionalIterations;
    }
    this.agentStatus = 'RUNNING';
    this.completedAt = null;
  }

  getRemainingMs() {
    return Math.max(0, this.timeoutMs - (Date.now() - this.runStartedMs));
  }

  isTimedOut() {
    return Date.now() - this.runStartedMs >= this.timeoutMs;
  }

  hasReachedMaxIterations() {
    return this.iterationCount >= this.maxIterations;
  }

  incrementIteration() {
    this.iterationCount += 1;
    return this.iterationCount;
  }

  buildSignature(toolName, args) {
    return `${toolName}::${JSON.stringify(canonicalizeValue(args || {}))}`;
  }

  isDuplicateCall(toolName, args) {
    const signature = this.buildSignature(toolName, args);
    return this.seenSignatures.has(signature);
  }

  markSignatureSeen(toolName, args) {
    this.seenSignatures.add(this.buildSignature(toolName, args));
  }

  recordToolCall({
    callId,
    iteration,
    toolName,
    arguments: args,
    status,
    durationMs = 0,
    output = null,
    error = null,
    evidenceReferences = [],
  }) {
    if (toolName) {
      this.selectedTools.add(toolName);
    }

    if (status === 'SUCCESS') {
      this.markSignatureSeen(toolName, args);
    }

    const entry = {
      callId: callId || `call_${this.toolCalls.length + 1}`,
      iteration,
      toolName,
      arguments: args || {},
      status,
      durationMs,
      output,
      error,
      evidenceReferences: Array.from(new Set(evidenceReferences || [])),
      executedAt: new Date(),
    };

    this.toolCalls.push(entry);
    return entry;
  }

  recordError(stage, code, message) {
    this.errors.push({
      stage,
      code,
      message,
      timestamp: new Date(),
    });
  }

  finish(status, reason) {
    this.agentStatus = status;
    this.stoppingReason = reason;
    this.completedAt = new Date();
  }

  getSuccessfulToolCount() {
    return this.toolCalls.filter((c) => c.status === 'SUCCESS').length;
  }

  getDatabaseErrorCount() {
    return this.toolCalls.filter((c) => c.status === 'ERROR').length;
  }

  restoreFromSaved(saved) {
    if (!saved) return;
    this.executionMode = saved.executionMode === 'deterministic' ? 'deterministic' : 'agent';
    this.iterationCount = saved.iterationCount || 0;
    this.selectedTools = new Set(saved.selectedTools || []);
    this.toolCalls = Array.isArray(saved.toolCalls) ? [...saved.toolCalls] : [];
    this.errors = Array.isArray(saved.errors) ? [...saved.errors] : [];
    for (const call of this.toolCalls) {
      if (call.status === 'SUCCESS') {
        this.markSignatureSeen(call.toolName, call.arguments);
      }
    }
  }

  toPersistenceSnapshot() {
    return {
      agentStatus: this.agentStatus,
      model: this.model,
      executionMode: this.executionMode,
      selectedTools: Array.from(this.selectedTools),
      toolCalls: this.toolCalls,
      iterationCount: this.iterationCount,
      maxIterations: this.maxIterations,
      startedAt: this.startedAt,
      completedAt: this.completedAt,
      errors: this.errors,
      stoppingReason: this.stoppingReason,
    };
  }
}

import { INVESTIGATION_TOOLS } from '../tools/index.js';

export function createToolRegistry(tools = INVESTIGATION_TOOLS) {
  const toolMap = new Map();

  for (const tool of tools) {
    if (!tool?.name || !tool?.inputSchema || typeof tool?.execute !== 'function') {
      throw new Error(`Invalid tool definition registered: ${tool?.name || 'unknown'}`);
    }
    toolMap.set(tool.name, tool);
  }

  function listToolNames() {
    return Array.from(toolMap.keys());
  }

  function hasTool(toolName) {
    return toolMap.has(toolName);
  }

  function getOpenAITools() {
    return Array.from(toolMap.values()).map((tool) => ({
      type: 'function',
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.jsonSchema,
      },
    }));
  }

  function getResponsesTools() {
    return Array.from(toolMap.values()).map((tool) => ({
      type: 'function',
      name: tool.name,
      description: tool.description,
      parameters: tool.jsonSchema,
      strict: false,
    }));
  }

  async function executeTool(toolName, rawArgs) {
    if (!toolMap.has(toolName)) {
      return {
        status: 'BLOCKED_UNAUTHORIZED',
        ok: false,
        validatedArgs: {},
        error: `Tool '${toolName}' is not allowlisted.`,
        evidenceReferences: [],
        output: {
          ok: false,
          errorCode: 'UNAUTHORIZED_TOOL',
          message: `Tool '${toolName}' is blocked by the agent permission boundary.`,
        },
      };
    }

    let parsedArgs = rawArgs;
    if (typeof rawArgs === 'string') {
      try {
        parsedArgs = rawArgs.trim() ? JSON.parse(rawArgs) : {};
      } catch {
        return {
          status: 'VALIDATION_ERROR',
          ok: false,
          validatedArgs: {},
          error: 'Tool arguments were not valid JSON.',
          evidenceReferences: [],
          output: {
            ok: false,
            errorCode: 'INVALID_TOOL_ARGUMENTS_JSON',
            message: 'Tool arguments must be valid JSON matching the tool schema.',
          },
        };
      }
    }

    const tool = toolMap.get(toolName);
    const validation = tool.inputSchema.safeParse(parsedArgs);

    if (!validation.success) {
      const issues = validation.error.issues
        .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
        .join('; ');
      return {
        status: 'VALIDATION_ERROR',
        ok: false,
        validatedArgs: parsedArgs && typeof parsedArgs === 'object' ? parsedArgs : {},
        error: `Argument validation failed: ${issues}`,
        evidenceReferences: [],
        output: {
          ok: false,
          errorCode: 'TOOL_ARGUMENT_VALIDATION_ERROR',
          message: issues,
        },
      };
    }

    try {
      const output = await tool.execute(validation.data);
      const evidenceReferences = Array.isArray(output?.evidenceReferences)
        ? output.evidenceReferences
        : [];

      return {
        status: 'SUCCESS',
        ok: true,
        validatedArgs: validation.data,
        error: null,
        evidenceReferences,
        output,
      };
    } catch (err) {
      const safeError = String(err?.message || 'Tool execution error').replace(
        /mongodb(\+srv)?:\/\/[^\s]+/gi,
        '[REDACTED_DB_URI]'
      );

      return {
        status: 'ERROR',
        ok: false,
        validatedArgs: validation.data,
        error: safeError,
        evidenceReferences: [],
        output: {
          ok: false,
          errorCode: 'TOOL_DATABASE_ERROR',
          message: `Tool '${toolName}' failed safely: ${safeError}`,
        },
      };
    }
  }

  return {
    listToolNames,
    hasTool,
    getOpenAITools,
    getResponsesTools,
    executeTool,
  };
}

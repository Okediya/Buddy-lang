import { check, emit, parseProgram, schema, BuddyError } from './agent.js'
import { train } from './ml.js'
import pkg from '../package.json' with { type: 'json' }

const source = { source: { type: 'string', maxLength: 65536 } }
const tools = [
  [
    'buddy_check',
    'Validate Buddy source without running it. Reports line, column, error code and repair hints.',
    source,
  ],
  [
    'buddy_schema',
    'Get JSON Schema for a Buddy node array.',
    {
      kind: {
        type: 'string',
        enum: ['world', 'voice', 'painting', 'photo', 'videoedit', 'model', 'network', 'app', 'chat', 'dialogues'],
      },
    },
  ],
  ['buddy_parse', 'Convert source to typed JSON nodes.', source],
  [
    'buddy_emit',
    'Validate JSON nodes and generate Buddy source.',
    { nodes: { type: 'array', items: { type: 'object' } } },
  ],
  [
    'buddy_train',
    'Train a bounded dense model locally. Returns metrics and predictions. No files or network.',
    source,
  ],
].map(([name, description, properties]) => ({
  name,
  description,
  inputSchema: {
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
}))

function invoke(name, args) {
  const tool = tools.find((t) => t.name === name)
  if (
    !tool ||
    !args ||
    Object.keys(args).length !== 1 ||
    !Object.hasOwn(args, tool.inputSchema.required[0])
  )
    throw new BuddyError('E_ARGUMENT', 'Invalid tool name or arguments')
  if (typeof args.source === 'string' && args.source.length > 65536)
    throw new BuddyError('E_SOURCE', 'Use the local CLI for programs over 65536 characters')
  switch (name) {
    case 'buddy_check':
      return check(args.source)
    case 'buddy_schema':
      return schema(args.kind)
    case 'buddy_parse':
      return parseProgram(args.source)
    case 'buddy_emit':
      return { source: emit(args.nodes) }
    case 'buddy_train': {
      const { metrics, predictions } = train(args.source)
      return { metrics, predictions }
    }
  }
}
export function request(message, bridge) {
  const { id, method, params } = message ?? {}
  const error = (code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } })
  if (
    message?.jsonrpc !== '2.0' ||
    typeof method !== 'string' ||
    (id !== undefined && typeof id !== 'string' && !Number.isSafeInteger(id))
  )
    return error(-32600, 'Invalid request')
  if (id === undefined) return null
  let result
  switch (method) {
    case 'initialize': {
      const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
      result = {
        protocolVersion: versions.includes(params?.protocolVersion)
          ? params.protocolVersion
          : versions[0],
        capabilities: { tools: {} },
        serverInfo: { name: pkg.name, version: pkg.version },
      }
      break
    }
    case 'ping':
      result = {}
      break
    case 'tools/list':
      result = { tools: bridge ? [...tools, ...bridge.tools] : tools }
      break
    case 'tools/call': {
      try {
        const response = bridge?.tools.some((t) => t.name === params?.name)
          ? bridge.invoke(params.name, params.arguments)
          : invoke(params?.name, params?.arguments)
        result = { content: [{ type: 'text', text: JSON.stringify(response) }] }
      } catch (e) {
        if (!(e instanceof BuddyError)) return error(-32603, 'Internal error')
        result = { isError: true, content: [{ type: 'text', text: JSON.stringify(e.diagnostic) }] }
      }
      break
    }
    default:
      return error(-32601, 'Unknown method')
  }
  return { jsonrpc: '2.0', id, result }
}

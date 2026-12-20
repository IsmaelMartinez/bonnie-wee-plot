/**
 * Client for the Aitor chat API route (`/api/ai-advisor`).
 *
 * The route picks the provider (BYO OpenAI key, free-tier Gemini, or the
 * server OpenAI key) and owns the system prompt; this module only forwards
 * the request and surfaces the route's error message.
 */

import type { ToolCall } from '@/lib/ai-tools-schema'

interface IncomingMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AitorRequestOptions {
  /** OpenAI API key. Empty string routes through the server-side free tier (Gemini). */
  apiToken: string
  message: string
  messages?: IncomingMessage[]
  image?: { type: string; data: string }
  allotmentContext?: string
  /** Ask for AI tool calling (only honoured when the server enables it) */
  enableTools?: boolean
}

export interface AitorResponse {
  /** 'text' for a normal reply, 'tool_calls' when the model wants to change garden data */
  type: 'text' | 'tool_calls'
  /** Text reply (when type is 'text') */
  response?: string
  tool_calls?: ToolCall[]
}

export async function callAitor(options: AitorRequestOptions): Promise<AitorResponse> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  // Only forward the BYO key when the user has actually provided one — an
  // empty header would block the server from falling through to the
  // free-tier Gemini path.
  if (options.apiToken) {
    headers['x-openai-token'] = options.apiToken
  }

  const response = await fetch('/api/ai-advisor', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      message: options.message,
      messages: options.messages,
      image: options.image,
      allotmentContext: options.allotmentContext,
      enableTools: options.enableTools,
    }),
  })

  if (response.ok) {
    return await response.json()
  }

  let error: string | undefined
  try {
    error = (await response.json()).error
  } catch {
    // Non-JSON error body (e.g. a platform error page)
  }
  throw new Error(error || `API error: ${response.status}`)
}

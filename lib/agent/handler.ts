import { buildToolResultPrompt, SYSTEM_PROMPT } from './prompts'
import { WDK_TOOLS } from './tools'

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'
const OPENROUTER_MODEL = 'openai/gpt-4.1-mini'

type ConversationHistoryMessage = {
  role: 'user' | 'assistant'
  content: string
}

type OpenRouterChoice = {
  finish_reason?: string
  message?: {
    content?: string | null
    tool_calls?: Array<{
      function?: {
        name?: string
        arguments?: string
      }
    }>
  }
}

type OpenRouterResponse = {
  choices?: OpenRouterChoice[]
}

async function callOpenRouter(payload: Record<string, unknown>) {
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is not configured.')
  }

  console.log(
    '[agent] openrouter_request',
    JSON.stringify({
      model: OPENROUTER_MODEL,
      hasTools: Array.isArray(payload.tools),
      messageCount: Array.isArray(payload.messages) ? payload.messages.length : 0,
    })
  )

  const response = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    const text = await response.text()
    console.error(
      '[agent] openrouter_error',
      JSON.stringify({
        status: response.status,
        body: text,
      })
    )
    throw new Error(`OpenRouter request failed: ${response.status} ${text}`)
  }

  const data = (await response.json()) as OpenRouterResponse
  console.log(
    '[agent] openrouter_response',
    JSON.stringify({
      model: OPENROUTER_MODEL,
      finishReason: data.choices?.[0]?.finish_reason ?? null,
      hasToolCalls: Boolean(data.choices?.[0]?.message?.tool_calls?.length),
    })
  )
  return data
}

function parseToolArgs(rawArguments?: string) {
  if (!rawArguments) {
    return {}
  }

  try {
    return JSON.parse(rawArguments) as Record<string, unknown>
  } catch {
    return {}
  }
}

export async function getAgentDecision({
  conversationHistory,
  userMessage,
}: {
  conversationHistory: ConversationHistoryMessage[]
  userMessage: string
}) {
  const data = await callOpenRouter({
    model: OPENROUTER_MODEL,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      ...conversationHistory,
      { role: 'user', content: userMessage },
    ],
    tools: WDK_TOOLS,
    tool_choice: 'auto',
  })

  const choice = data.choices?.[0]
  const toolCall = choice?.message?.tool_calls?.[0]

  if (toolCall?.function?.name) {
    return {
      kind: 'tool_call' as const,
      assistantMessage: choice?.message?.content?.trim() ?? '',
      toolName: toolCall.function.name,
      toolArgs: parseToolArgs(toolCall.function.arguments),
    }
  }

  return {
    kind: 'text' as const,
    reply: choice?.message?.content?.trim() ?? 'I can help with that.',
  }
}

export async function getAgentReplyFromTool({
  toolName,
  toolArgs,
  toolResult,
  conversationHistory,
  userMessage,
}: {
  toolName: string
  toolArgs?: Record<string, unknown>
  toolResult: unknown
  conversationHistory: ConversationHistoryMessage[]
  userMessage: string
}) {
  const data = await callOpenRouter({
    model: OPENROUTER_MODEL,
    messages: [
      {
        role: 'system',
        content: buildToolResultPrompt({ toolName, toolArgs, toolResult }),
      },
      ...conversationHistory,
      { role: 'user', content: userMessage },
    ],
  })

  return data.choices?.[0]?.message?.content?.trim() ?? 'Done.'
}

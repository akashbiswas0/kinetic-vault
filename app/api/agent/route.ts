import { NextRequest, NextResponse } from 'next/server'

import { getAgentDecision, getAgentReplyFromTool } from '@/lib/agent/handler'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    console.log(
      '[agent-route] request',
      JSON.stringify({
        phase: body.phase ?? 'finalize',
        toolName: body.toolName ?? null,
      })
    )

    if (body.phase === 'decision') {
      const decision = await getAgentDecision({
        conversationHistory: body.conversationHistory,
        userMessage: body.userMessage,
      })

      if (decision.kind === 'tool_call') {
        console.log(
          '[agent-route] decision_tool_call',
          JSON.stringify({
            toolName: decision.toolName,
            toolArgs: decision.toolArgs,
          })
        )
        return NextResponse.json({
          status: 'tool_call_needed',
          toolName: decision.toolName,
          toolArgs: decision.toolArgs,
          assistantMessage: decision.assistantMessage,
        })
      }

      console.log(
        '[agent-route] decision_text',
        JSON.stringify({
          reply: decision.reply,
        })
      )
      return NextResponse.json({
        status: 'done',
        reply: decision.reply,
      })
    }

    const { toolName, toolArgs, toolResult, conversationHistory, userMessage } =
      body

    const reply = await getAgentReplyFromTool({
      toolName,
      toolArgs,
      toolResult,
      conversationHistory,
      userMessage,
    })

    console.log(
      '[agent-route] finalize_reply',
      JSON.stringify({
        toolName,
        reply,
      })
    )
    return NextResponse.json({ reply })
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Unable to complete the agent response.'

    console.error(
      '[agent-route] error',
      JSON.stringify({
        message,
      })
    )

    return NextResponse.json({ error: message }, { status: 500 })
  }
}

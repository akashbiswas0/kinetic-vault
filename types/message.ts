export type MessageType =
  | 'text'
  | 'agent_thinking'
  | 'agent_response'
  | 'tx_confirmed'
  | 'tx_pending'

export interface Message {
  _id: string
  roomId: string
  senderAddress: string
  content: string
  type: MessageType
  txHash?: string
  txTo?: string
  txAmountHidden?: boolean
  createdAt: number
}

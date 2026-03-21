export const WDK_TOOLS = [
  {
    type: "function",
    function: {
      name: "get_balance",
      description:
        "Get the ETH and USDT balances for both the current user owner wallet and smart account",
      parameters: {
        type: "object",
        properties: {},
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "quote_transaction",
      description: "Quote a USDT transaction and check if it is feasible",
      parameters: {
        type: "object",
        properties: {
          to: {
            type: "string",
            description: "Recipient wallet address",
          },
          amount: {
            type: "number",
            description: "USDT amount",
          },
          privacyMode: {
            type: "string",
            enum: ["normal", "private"],
            description:
              "Use private only if the user explicitly asked to send privately",
          },
        },
        required: ["to", "amount"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "send_payment",
      description:
        "Execute a USDT payment after confirmation. In private mode, this wraps USDT to cUSDT and transfers confidentially.",
      parameters: {
        type: "object",
        properties: {
          to: {
            type: "string",
            description: "Recipient wallet address",
          },
          amount: {
            type: "number",
            description: "USDT amount",
          },
          privacyMode: {
            type: "string",
            enum: ["normal", "private"],
            description:
              "Use private only if the user explicitly asked to send privately",
          },
        },
        required: ["to", "amount"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "swap_eth_to_usdt",
      description: "Swap ETH to USDT on Sepolia using Velora",
      parameters: {
        type: "object",
        properties: {
          ethAmount: {
            type: "number",
            description: "ETH amount to swap",
          },
        },
        required: ["ethAmount"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_tx_history",
      description: "Get recent transaction history for the current wallet",
      parameters: {
        type: "object",
        properties: {
          limit: {
            type: "number",
            description: "How many transfers to fetch",
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "unwrap_private_usdt",
      description:
        "Convert cUSDT (private wrapper) back into normal USDT for the user",
      parameters: {
        type: "object",
        properties: {
          amount: {
            type: "number",
            description: "cUSDT amount to unwrap back into USDT",
          },
        },
        required: ["amount"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_private_balance",
      description:
        "Check the user's confidential cUSDT balance (requires decryption)",
      parameters: {
        type: "object",
        properties: {},
        required: [],
      },
    },
  },
] as const;

import { createPublicClient, encodeFunctionData, http, isAddress } from "viem";
import { sepolia } from "viem/chains";

import { encryptAmount } from "@/lib/zama/encrypt";
import { CUSDT_ABI, USDT_ABI } from "@/lib/wdk/abis";
import { getBalances } from "@/lib/wdk/wallet";

import {
  getOwnerWalletAccount,
  getOwnerWalletSigner,
  getSmartWalletAccount,
  getWDK,
} from "./client";
import { getSepoliaRpcUrl } from "./rpc";

export type PaymentExecutionTarget = "owner_wallet" | "smart_account";

type EvmTransaction = {
  to: `0x${string}`;
  data: `0x${string}`;
  value: bigint;
};

type PrivatePaymentStepName =
  | "approve_reset"
  | "approve_cusdt"
  | "wrap_usdt"
  | "confidential_transfer";

type PrivatePaymentStep = {
  name: PrivatePaymentStepName;
  tx: EvmTransaction;
};

type BaseAccountLike = {
  getAddress: () => Promise<string>;
  getAllowance: (token: string, spender: string) => Promise<bigint>;
};

type OwnerAccountLike = BaseAccountLike & {
  quoteSendTransaction: (
    tx: EvmTransaction,
    config?: Record<string, unknown>,
  ) => Promise<unknown>;
  sendTransaction: (
    tx: EvmTransaction,
    config?: Record<string, unknown>,
  ) => Promise<{ hash: string }>;
};

type SmartAccountLike = BaseAccountLike & {
  quoteSendTransaction: (
    tx: EvmTransaction | EvmTransaction[],
    config?: Record<string, unknown>,
  ) => Promise<unknown>;
  sendTransaction: (
    tx: EvmTransaction | EvmTransaction[],
    config?: Record<string, unknown>,
  ) => Promise<{ hash: string }>;
};

type SwapProtocolLike = {
  swap: (
    account: SmartAccountLike,
    params: {
      fromToken: string;
      toToken: string;
      amount: bigint;
    },
  ) => Promise<{ hash: string }>;
};

type WdkTransactionProvider = {
  getAccount: (network: string, index: number) => Promise<SmartAccountLike>;
  getProtocol: (network: string, name: string) => SwapProtocolLike;
};

const SPONSORED_TX_CONFIG = {
  isSponsored: true,
} as const;

const ZERO_ADDRESS_AMOUNT = 0n;
const PRIVATE_OWNER_GAS_LIMITS: Record<PrivatePaymentStepName, bigint> = {
  approve_reset: 80_000n,
  approve_cusdt: 80_000n,
  wrap_usdt: 900_000n,
  confidential_transfer: 1_100_000n,
};
let sepoliaPublicClient: ReturnType<typeof createPublicClient> | null = null;

function getCusdtAddress() {
  const address = process.env.NEXT_PUBLIC_CUSDT_CONTRACT;
  if (!address || !isAddress(address)) {
    throw new Error("NEXT_PUBLIC_CUSDT_CONTRACT is missing or invalid.");
  }

  return address;
}

function getUsdtAddress() {
  const address = process.env.NEXT_PUBLIC_USDT_CONTRACT;
  if (!address || !isAddress(address)) {
    throw new Error("NEXT_PUBLIC_USDT_CONTRACT is missing or invalid.");
  }

  return address;
}

function toUsdtRawAmount(amount: number) {
  return BigInt(Math.floor(amount * 1_000_000));
}

function getSepoliaPublicClient() {
  if (sepoliaPublicClient) {
    return sepoliaPublicClient;
  }

  sepoliaPublicClient = createPublicClient({
    chain: sepolia,
    transport: http(getSepoliaRpcUrl()),
  });

  return sepoliaPublicClient;
}

function getPrivatePaymentTransactions(steps: PrivatePaymentStep[]) {
  return steps.map((step) => step.tx);
}

async function getSmartAccount() {
  return (await getSmartWalletAccount(0)) as unknown as SmartAccountLike;
}

async function getOwnerAccount() {
  return (await getOwnerWalletAccount(0)) as unknown as OwnerAccountLike;
}

async function getAccountForExecutionTarget(
  executionTarget: PaymentExecutionTarget,
) {
  return executionTarget === "smart_account"
    ? await getSmartAccount()
    : await getOwnerAccount();
}

function getTransactionConfigForExecutionTarget(
  executionTarget: PaymentExecutionTarget,
) {
  return executionTarget === "smart_account" ? SPONSORED_TX_CONFIG : undefined;
}

function readQuotedFee(result: unknown) {
  if (
    !result ||
    typeof result !== "object" ||
    !("fee" in result) ||
    typeof (result as { fee?: unknown }).fee !== "bigint"
  ) {
    throw new Error(
      "WDK could not produce a valid fee quote for this transaction.",
    );
  }

  return (result as { fee: bigint }).fee;
}

function normalizePaymentError(
  error: unknown,
  privacyMode: "normal" | "private",
) {
  const rawMessage =
    error instanceof Error ? error.message : "Unable to submit this payment.";

  if (privacyMode === "normal") {
    return rawMessage;
  }

  if (rawMessage.startsWith("Private transfer failed")) {
    return rawMessage;
  }

  return rawMessage;
}

async function buildPrivatePaymentSteps(
  account: BaseAccountLike,
  to: string,
  amount: number,
): Promise<PrivatePaymentStep[]> {
  if (!isAddress(to)) {
    throw new Error("Recipient address is invalid.");
  }

  const accountAddress = await account.getAddress();
  const cusdtAddress = getCusdtAddress() as `0x${string}`;
  const usdtAddress = getUsdtAddress() as `0x${string}`;
  const amountRaw = toUsdtRawAmount(amount);
  const currentAllowance = await account.getAllowance(
    usdtAddress,
    cusdtAddress,
  );
  const { encryptedAmount, inputProof } = await encryptAmount(
    amount,
    cusdtAddress,
    accountAddress,
  );

  const steps: PrivatePaymentStep[] = [];

  if (currentAllowance < amountRaw) {
    if (currentAllowance > 0n) {
      steps.push({
        name: "approve_reset",
        tx: {
          to: usdtAddress,
          data: encodeFunctionData({
            abi: USDT_ABI,
            functionName: "approve",
            args: [cusdtAddress, ZERO_ADDRESS_AMOUNT],
          }),
          value: 0n,
        },
      });
    }

    steps.push({
      name: "approve_cusdt",
      tx: {
        to: usdtAddress,
        data: encodeFunctionData({
          abi: USDT_ABI,
          functionName: "approve",
          args: [cusdtAddress, amountRaw],
        }),
        value: 0n,
      },
    });
  }

  steps.push(
    {
      name: "wrap_usdt",
      tx: {
        to: cusdtAddress,
        data: encodeFunctionData({
          abi: CUSDT_ABI,
          functionName: "wrap",
          args: [accountAddress as `0x${string}`, amountRaw],
        }),
        value: 0n,
      },
    },
    {
      name: "confidential_transfer",
      tx: {
        to: cusdtAddress,
        data: encodeFunctionData({
          abi: CUSDT_ABI,
          functionName: "confidentialTransfer",
          args: [to as `0x${string}`, encryptedAmount, inputProof],
        }),
        value: 0n,
      },
    },
  );

  return steps;
}

async function quoteTransactionSteps(
  account: OwnerAccountLike | SmartAccountLike,
  steps: PrivatePaymentStep[],
  executionTarget: PaymentExecutionTarget,
) {
  if (executionTarget === "smart_account") {
    const config = getTransactionConfigForExecutionTarget(executionTarget);
    const txs = getPrivatePaymentTransactions(steps);

    try {
      const quoteResult = await (
        account as SmartAccountLike
      ).quoteSendTransaction(txs, config);
      return readQuotedFee(quoteResult);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown quote error.";
      throw new Error(
        `Private transfer quote failed in batched smart-account flow: ${message}`,
      );
    }
  }

  if (!steps.length) {
    return 0n;
  }

  // The fhEVM wrapper path can revert during eth_estimateGas even when the real
  // transaction is otherwise valid, so owner-wallet private transfers skip WDK
  // gas quoting and use explicit gas limits during submission instead.
  return 0n;
}

async function sendTransactionSteps(
  account: OwnerAccountLike | SmartAccountLike,
  steps: PrivatePaymentStep[],
  executionTarget: PaymentExecutionTarget,
) {
  const config = getTransactionConfigForExecutionTarget(executionTarget);

  if (executionTarget === "smart_account") {
    try {
      const result = await (account as SmartAccountLike).sendTransaction(
        getPrivatePaymentTransactions(steps),
        config,
      );

      if (!result.hash) {
        throw new Error(
          "Private transfer did not produce a smart-account transaction hash.",
        );
      }

      return result.hash;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown submission error.";
      throw new Error(
        `Private transfer failed in batched smart-account flow: ${message}`,
      );
    }
  }

  const publicClient = getSepoliaPublicClient();
  const signer = getOwnerWalletSigner();
  let lastHash = "";

  for (const step of steps) {
    try {
      const result = await signer.sendTransaction({
        ...step.tx,
        gasLimit: PRIVATE_OWNER_GAS_LIMITS[step.name],
      });
      lastHash = result.hash;
      await publicClient.waitForTransactionReceipt({
        hash: result.hash as `0x${string}`,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown submission error.";
      throw new Error(`Private transfer failed at ${step.name}: ${message}`);
    }
  }

  if (!lastHash) {
    throw new Error("Private transfer did not produce a transaction hash.");
  }

  return lastHash;
}

export async function resolvePrivateExecutionTarget(amount: number): Promise<{
  executionTarget: PaymentExecutionTarget | null;
  owner: { eth: string; usdt: string; cusdt: string };
  smart: { eth: string; usdt: string; cusdt: string };
}> {
  const [owner, smart] = await Promise.all([
    getBalances("owner"),
    getBalances("smart"),
  ]);

  const ownerUsdt = Number.parseFloat(owner.usdt);
  const ownerEth = Number.parseFloat(owner.eth);

  const executionTarget =
    Number.isFinite(ownerUsdt) && ownerUsdt >= amount && ownerEth > 0
      ? "owner_wallet"
      : null;

  return {
    executionTarget,
    owner,
    smart,
  };
}

export async function approveUSDT(amount: number): Promise<{ hash: string }> {
  const account = await getSmartAccount();
  const amountRaw = toUsdtRawAmount(amount);
  const tx = {
    to: getUsdtAddress() as `0x${string}`,
    data: encodeFunctionData({
      abi: USDT_ABI,
      functionName: "approve",
      args: [getCusdtAddress() as `0x${string}`, amountRaw],
    }),
    value: 0n,
  };
  const quoteResult = await account.quoteSendTransaction(
    tx,
    SPONSORED_TX_CONFIG,
  );
  readQuotedFee(quoteResult);

  const result = await account.sendTransaction(tx, SPONSORED_TX_CONFIG);

  return { hash: result.hash };
}

export async function wrapUSDT(
  amount: number,
  toAddress: string,
): Promise<{ hash: string }> {
  if (!isAddress(toAddress)) {
    throw new Error("Wrap recipient address is invalid.");
  }

  const account = await getSmartAccount();
  const amountRaw = toUsdtRawAmount(amount);
  const tx = {
    to: getCusdtAddress() as `0x${string}`,
    data: encodeFunctionData({
      abi: CUSDT_ABI,
      functionName: "wrap",
      args: [toAddress as `0x${string}`, amountRaw],
    }),
    value: 0n,
  };
  const quoteResult = await account.quoteSendTransaction(
    tx,
    SPONSORED_TX_CONFIG,
  );
  readQuotedFee(quoteResult);

  const result = await account.sendTransaction(tx, SPONSORED_TX_CONFIG);

  return { hash: result.hash };
}

export async function quotePayment(
  to: string,
  amount: number,
  privacyMode: "normal" | "private" = "normal",
  executionTarget: PaymentExecutionTarget = "owner_wallet",
): Promise<{ feasible: boolean; gasSponsored: boolean; message: string }> {
  try {
    if (!isAddress(to)) {
      throw new Error("Recipient address is invalid.");
    }

    if (privacyMode === "private") {
      const account = await getAccountForExecutionTarget(executionTarget);
      const steps = await buildPrivatePaymentSteps(account, to, amount);
      await quoteTransactionSteps(account, steps, executionTarget);

      return {
        feasible: true,
        gasSponsored: false,
        message: `Ready to wrap ${amount} USDT → cUSDT and send privately to ${to.slice(0, 6)}...${to.slice(-4)}. This will submit approve, wrap, and confidential transfer as sequential owner-wallet transactions. Recipient will receive cUSDT.`,
      };
    }

    const tx = {
      to: getUsdtAddress() as `0x${string}`,
      data: encodeFunctionData({
        abi: USDT_ABI,
        functionName: "transfer",
        args: [to as `0x${string}`, toUsdtRawAmount(amount)],
      }),
      value: 0n,
    };

    const quoteResult = await (
      await getOwnerAccount()
    ).quoteSendTransaction(tx);
    readQuotedFee(quoteResult);

    return {
      feasible: true,
      gasSponsored: false,
      message: `Ready to send ${amount} USDT to ${to.slice(0, 6)}...${to.slice(-4)} from your owner wallet. This is a normal on-chain transfer and uses your wallet's Sepolia ETH for gas.`,
    };
  } catch (error) {
    return {
      feasible: false,
      gasSponsored: false,
      message: normalizePaymentError(error, privacyMode),
    };
  }
}

export async function sendPayment(
  to: string,
  amount: number,
  privacyMode: "normal" | "private" = "normal",
  executionTarget: PaymentExecutionTarget = "owner_wallet",
): Promise<{ hash: string }> {
  if (privacyMode === "private") {
    return await sendPrivatePayment(to, amount, executionTarget);
  }

  if (!isAddress(to)) {
    throw new Error("Recipient address is invalid.");
  }

  const calldata = encodeFunctionData({
    abi: USDT_ABI,
    functionName: "transfer",
    args: [to as `0x${string}`, toUsdtRawAmount(amount)],
  });

  const tx = {
    to: getUsdtAddress() as `0x${string}`,
    data: calldata,
    value: 0n,
  };
  try {
    const account = await getOwnerAccount();
    const quoteResult = await account.quoteSendTransaction(tx);
    readQuotedFee(quoteResult);
    const result = await account.sendTransaction(tx);

    return {
      hash: result.hash,
    };
  } catch (error) {
    throw new Error(normalizePaymentError(error, "normal"));
  }
}

export async function sendPrivatePayment(
  to: string,
  amount: number,
  executionTarget: PaymentExecutionTarget = "owner_wallet",
): Promise<{ hash: string }> {
  try {
    const account = await getAccountForExecutionTarget(executionTarget);
    const steps = await buildPrivatePaymentSteps(account, to, amount);
    if (executionTarget === "smart_account") {
      await quoteTransactionSteps(account, steps, executionTarget);
    }
    const hash = await sendTransactionSteps(account, steps, executionTarget);

    return {
      hash,
    };
  } catch (error) {
    throw new Error(normalizePaymentError(error, "private"));
  }
}

export async function unwrapCUSDT(
  amount: number,
  toAddress: string,
): Promise<{ hash: string; settlementPending: boolean }> {
  if (!isAddress(toAddress)) {
    throw new Error("Unwrap recipient address is invalid.");
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Unwrap amount must be greater than zero.");
  }

  const account =
    (await getOwnerWalletAccount()) as unknown as OwnerAccountLike;
  const fromAddress = await account.getAddress();
  const cusdtAddress = getCusdtAddress() as `0x${string}`;
  const { encryptedAmount, inputProof } = await encryptAmount(
    amount,
    cusdtAddress,
    fromAddress,
  );

  const calldata = encodeFunctionData({
    abi: CUSDT_ABI,
    functionName: "unwrap",
    args: [
      fromAddress as `0x${string}`,
      toAddress as `0x${string}`,
      encryptedAmount,
      inputProof,
    ],
  });

  const tx = {
    to: cusdtAddress,
    data: calldata,
    value: 0n,
  };

  try {
    const publicClient = createPublicClient({
      chain: sepolia,
      transport: http(getSepoliaRpcUrl()),
    });
    const usdtAddress = getUsdtAddress() as `0x${string}`;
    const recipient = toAddress as `0x${string}`;

    const usdtBefore = (await publicClient.readContract({
      address: usdtAddress,
      abi: USDT_ABI,
      functionName: "balanceOf",
      args: [recipient],
    })) as bigint;

    const result = await account.sendTransaction(tx);

    const receipt = await publicClient.waitForTransactionReceipt({
      hash: result.hash as `0x${string}`,
    });

    if (receipt.status !== "success") {
      throw new Error("Unwrap transaction failed on-chain.");
    }

    let settlementPending = true;
    for (const delayMs of [2000, 5000, 8000]) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      const usdtAfter = (await publicClient.readContract({
        address: usdtAddress,
        abi: USDT_ABI,
        functionName: "balanceOf",
        args: [recipient],
      })) as bigint;

      if (usdtAfter > usdtBefore) {
        settlementPending = false;
        break;
      }
    }

    return {
      hash: result.hash,
      settlementPending,
    };
  } catch (error) {
    throw new Error(
      `${normalizePaymentError(error, "normal")} Unwrap uses the confidential unwrap request path and may require asynchronous finalization before underlying USDT is released.`,
    );
  }
}

export async function swapEthToUsdt(
  ethAmount: number,
): Promise<{ hash: string }> {
  const wdk = getWDK() as unknown as WdkTransactionProvider;
  const account = await wdk.getAccount("sepolia-aa", 0);
  const protocol = wdk.getProtocol("sepolia", "swap-velora");

  const result = await protocol.swap(account, {
    fromToken: "ETH",
    toToken: "USDT",
    amount: BigInt(Math.floor(ethAmount * 1e18)),
  });

  return {
    hash: result.hash,
  };
}

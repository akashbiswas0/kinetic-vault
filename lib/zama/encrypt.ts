import {
  createInstance,
  initSDK,
  SepoliaConfigV2,
} from "@zama-fhe/relayer-sdk/web";
import type { Signer } from "ethers";
import { isAddress, toHex } from "viem";

import { getSepoliaRpcUrl } from "@/lib/wdk/rpc";

type EncryptResult = {
  handles?: Uint8Array[];
  inputProof?: Uint8Array;
};

type EncryptedInputLike = {
  add64: (value: number | bigint) => EncryptedInputLike;
  encrypt: () => Promise<EncryptResult>;
};

type FhevmLike = {
  createEncryptedInput: (
    contractAddress: string,
    userAddress: string,
  ) => EncryptedInputLike;
};

let fhevmInstance: FhevmLike | null = null;
let zamaSdkInitialized = false;

const SEPOLIA_ACL = SepoliaConfigV2.aclContractAddress;
const SEPOLIA_KMS = SepoliaConfigV2.kmsContractAddress;
const SEPOLIA_INPUT_VERIFIER = SepoliaConfigV2.inputVerifierContractAddress;
const SEPOLIA_DECRYPTION_ADDRESS =
  SepoliaConfigV2.verifyingContractAddressDecryption;
const SEPOLIA_INPUT_VERIFICATION_ADDRESS =
  SepoliaConfigV2.verifyingContractAddressInputVerification;
const LEGACY_SEPOLIA_RELAYER_URL = "https://relayer.testnet.zama.cloud";
const SEPOLIA_RELAYER_URL = SepoliaConfigV2.relayerUrl;
const SEPOLIA_GATEWAY_CHAIN_ID = SepoliaConfigV2.gatewayChainId;

function getAclContractAddress() {
  return process.env.NEXT_PUBLIC_ACL_CONTRACT ?? SEPOLIA_ACL;
}

function getKmsContractAddress() {
  return process.env.NEXT_PUBLIC_KMS_CONTRACT ?? SEPOLIA_KMS;
}

function getInputVerifierContractAddress() {
  return process.env.NEXT_PUBLIC_INPUT_VERIFIER ?? SEPOLIA_INPUT_VERIFIER;
}

function getDecryptionAddress() {
  return (
    process.env.NEXT_PUBLIC_DECRYPTION_ADDRESS ?? SEPOLIA_DECRYPTION_ADDRESS
  );
}

function getInputVerificationAddress() {
  return (
    process.env.NEXT_PUBLIC_INPUT_VERIFICATION_ADDRESS ??
    SEPOLIA_INPUT_VERIFICATION_ADDRESS
  );
}

function getRelayerUrl() {
  if (typeof window !== "undefined") {
    // Avoid CORS OPTIONS preflight failures returned with 405 Method Not Allowed.
    // We use a custom Next.js API route proxy to guarantee routing stability
    // instead of next.config.ts rewrites, which can sometimes fail hydration sync.
    return `${window.location.origin}/api/zama-relayer`;
  }

  const relayerUrl =
    process.env.NEXT_PUBLIC_ZAMA_RELAYER_URL ?? SEPOLIA_RELAYER_URL;

  if (relayerUrl === LEGACY_SEPOLIA_RELAYER_URL) {
    return SEPOLIA_RELAYER_URL;
  }

  return relayerUrl;
}

function getChainId() {
  const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? "11155111");

  if (!Number.isInteger(chainId) || chainId <= 0) {
    throw new Error("NEXT_PUBLIC_CHAIN_ID must be a positive integer.");
  }

  return chainId;
}

function getGatewayChainId() {
  const gatewayChainId = Number(
    process.env.NEXT_PUBLIC_GATEWAY_CHAIN_ID ??
      String(SEPOLIA_GATEWAY_CHAIN_ID),
  );

  if (!Number.isInteger(gatewayChainId) || gatewayChainId <= 0) {
    throw new Error("NEXT_PUBLIC_GATEWAY_CHAIN_ID must be a positive integer.");
  }

  return gatewayChainId;
}

function bytesToHex(
  value: Uint8Array | undefined,
  label: string,
): `0x${string}` {
  if (!value || value.length === 0) {
    throw new Error(`The Zama relayer did not return ${label}.`);
  }

  return toHex(value) as `0x${string}`;
}

export async function initZama() {
  if (typeof window === "undefined") {
    return null;
  }

  if (fhevmInstance) {
    return fhevmInstance;
  }

  const aclContractAddress = getAclContractAddress();
  const kmsContractAddress = getKmsContractAddress();
  const inputVerifierContractAddress = getInputVerifierContractAddress();
  const verifyingContractAddressDecryption = getDecryptionAddress();
  const verifyingContractAddressInputVerification =
    getInputVerificationAddress();

  if (!isAddress(aclContractAddress)) {
    throw new Error("NEXT_PUBLIC_ACL_CONTRACT is missing or invalid.");
  }

  if (!isAddress(kmsContractAddress)) {
    throw new Error("NEXT_PUBLIC_KMS_CONTRACT is missing or invalid.");
  }

  if (!isAddress(inputVerifierContractAddress)) {
    throw new Error("NEXT_PUBLIC_INPUT_VERIFIER is missing or invalid.");
  }

  if (!isAddress(verifyingContractAddressDecryption)) {
    throw new Error("NEXT_PUBLIC_DECRYPTION_ADDRESS is missing or invalid.");
  }

  if (!isAddress(verifyingContractAddressInputVerification)) {
    throw new Error(
      "NEXT_PUBLIC_INPUT_VERIFICATION_ADDRESS is missing or invalid.",
    );
  }

  if (!zamaSdkInitialized) {
    await initSDK();
    zamaSdkInitialized = true;
  }

  fhevmInstance = (await createInstance({
    aclContractAddress,
    kmsContractAddress,
    inputVerifierContractAddress,
    verifyingContractAddressDecryption,
    verifyingContractAddressInputVerification,
    chainId: getChainId(),
    gatewayChainId: getGatewayChainId(),
    network: getSepoliaRpcUrl(),
    relayerUrl: getRelayerUrl(),
    relayerRouteVersion: 2,
  })) as unknown as FhevmLike;

  return fhevmInstance;
}

export async function encryptAmount(
  amount: number,
  contractAddress: string,
  userAddress: string,
): Promise<{ encryptedAmount: `0x${string}`; inputProof: `0x${string}` }> {
  const instance = await initZama();
  if (!instance) {
    throw new Error("Zama encryption is only available in the browser.");
  }

  if (!isAddress(contractAddress)) {
    throw new Error(
      "A valid cUSDT contract address is required for encryption.",
    );
  }

  if (!isAddress(userAddress)) {
    throw new Error("A valid sender address is required for encryption.");
  }

  const amountRaw = Math.floor(amount * 1_000_000);
  const encryptedInput = instance.createEncryptedInput(
    contractAddress,
    userAddress,
  );
  const encrypted = await encryptedInput.add64(amountRaw).encrypt();

  return {
    encryptedAmount: bytesToHex(
      encrypted.handles?.[0],
      "an encrypted amount handle",
    ),
    inputProof: bytesToHex(encrypted.inputProof, "an input proof"),
  };
}

export async function decryptMyBalance(
  encryptedHandle: string,
  contractAddress: string,
  userAddress: string,
  signer: Signer,
): Promise<number> {
  const instance = await initZama();
  if (!instance) {
    throw new Error("Zama decryption is only available in the browser.");
  }

  const keypair = (instance as any).generateKeypair() as {
    publicKey: string;
    privateKey: string;
  };

  const startTimestamp = Math.floor(Date.now() / 1000);
  const durationDays = 10;
  const eip712 = (instance as any).createEIP712(
    keypair.publicKey,
    [contractAddress],
    startTimestamp,
    durationDays,
  );

  const signature: string = await signer.signTypedData(
    eip712.domain,
    {
      UserDecryptRequestVerification:
        eip712.types.UserDecryptRequestVerification,
    },
    eip712.message,
  );

  console.log(
    `[decryptMyBalance] Starting decryption for handle ${encryptedHandle.slice(0, 10)}... (Address: ${userAddress})`,
  );

  const result = (await (instance as any).userDecrypt(
    [{ handle: encryptedHandle, contractAddress }],
    keypair.privateKey,
    keypair.publicKey,
    signature.replace("0x", ""),
    [contractAddress],
    userAddress,
    startTimestamp,
    durationDays,
  )) as Record<string, bigint>;

  const raw = result[encryptedHandle] ?? 0n;
  const decoded = Number(raw) / 1_000_000;
  console.log(
    `[decryptMyBalance] Successfully decrypted handle ${encryptedHandle.slice(0, 10)}: ${decoded} cUSDT`,
  );
  return decoded;
}

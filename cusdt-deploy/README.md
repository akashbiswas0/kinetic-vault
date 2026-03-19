# cUSDT Deploy

This is a separate Hardhat project for deploying the `ConfidentialUSDT` wrapper on Ethereum Sepolia.

## Setup

1. Copy `.env.example` to `.env`.
2. Fill in `SEPOLIA_RPC_URL`, `DEPLOYER_PRIVATE_KEY`, and optionally `ETHERSCAN_API_KEY`.
3. Install dependencies:

```bash
npm install
```

## Commands

```bash
npm run compile
npm run test
npm run deploy:sepolia
npm run wrap:sepolia
```

After deployment, copy the printed address into the main app:

```bash
NEXT_PUBLIC_CUSDT_CONTRACT=0x...
```

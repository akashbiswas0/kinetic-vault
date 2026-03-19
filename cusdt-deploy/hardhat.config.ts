import '@nomicfoundation/hardhat-toolbox'
import * as dotenv from 'dotenv'
import type { HardhatUserConfig } from 'hardhat/config'

dotenv.config()

const sepoliaRpcUrl = process.env.SEPOLIA_RPC_URL
const deployerPrivateKey = process.env.DEPLOYER_PRIVATE_KEY

if (!sepoliaRpcUrl) {
  throw new Error('Missing SEPOLIA_RPC_URL in .env')
}

if (!deployerPrivateKey) {
  throw new Error('Missing DEPLOYER_PRIVATE_KEY in .env')
}

const config: HardhatUserConfig = {
  solidity: {
    version: '0.8.27',
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
      evmVersion: 'cancun',
    },
  },
  networks: {
    sepolia: {
      url: sepoliaRpcUrl,
      accounts: [deployerPrivateKey],
      chainId: 11155111,
    },
  },
  etherscan: {
    apiKey: process.env.ETHERSCAN_API_KEY ?? '',
  },
}

export default config

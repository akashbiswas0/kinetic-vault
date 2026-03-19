import * as dotenv from 'dotenv'
import { ethers } from 'hardhat'

dotenv.config()

const CUSDT_ADDRESS = process.env.CUSDT_ADDRESS
const USDT_ADDRESS = '0xd077A400968890Eacc75cdc901F0356c943e4fDb'
const WRAP_AMOUNT = process.env.WRAP_AMOUNT ?? '100'

if (!CUSDT_ADDRESS) {
  throw new Error('Missing CUSDT_ADDRESS in .env')
}

const ERC20_ABI = [
  'function approve(address spender, uint256 amount) returns (bool)',
  'function balanceOf(address account) view returns (uint256)',
  'function decimals() view returns (uint8)',
]

const CUSDT_ABI = [
  'function wrap(address to, uint256 amount) external',
  'function underlying() view returns (address)',
]

async function main() {
  const [deployer] = await ethers.getSigners()
  console.log('Wrapping USDT -> cUSDT for:', deployer.address)

  const usdt = new ethers.Contract(USDT_ADDRESS, ERC20_ABI, deployer)
  const cusdt = new ethers.Contract(CUSDT_ADDRESS, CUSDT_ABI, deployer)

  const decimals = await usdt.decimals()
  const rawBalance = await usdt.balanceOf(deployer.address)
  const balance = ethers.formatUnits(rawBalance, decimals)
  console.log('Your USDT balance:', balance, 'USDT')

  const amountRaw = ethers.parseUnits(WRAP_AMOUNT, decimals)

  if (rawBalance < amountRaw) {
    throw new Error(`Insufficient USDT. Have ${balance}, need ${WRAP_AMOUNT}.`)
  }

  console.log(`\nApproving ${WRAP_AMOUNT} USDT for cUSDT contract...`)
  const approveTx = await usdt.approve(CUSDT_ADDRESS, amountRaw)
  await approveTx.wait()
  console.log('Approval confirmed:', approveTx.hash)

  console.log(`\nWrapping ${WRAP_AMOUNT} USDT -> cUSDT...`)
  const wrapTx = await cusdt.wrap(deployer.address, amountRaw)
  await wrapTx.wait()
  console.log('Wrap confirmed:', wrapTx.hash)

  console.log(`\nDone. You now have ${WRAP_AMOUNT} cUSDT.`)
  console.log('View on Etherscan:', `https://sepolia.etherscan.io/tx/${wrapTx.hash}`)
}

main().catch((error) => {
  console.error('Wrap failed:', error instanceof Error ? error.message : error)
  process.exit(1)
})

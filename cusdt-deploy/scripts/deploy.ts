import { ethers } from 'hardhat'

async function main() {
  const [deployer] = await ethers.getSigners()

  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('Deploying ConfidentialUSDT to Sepolia...')
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('Deployer:', deployer.address)

  const balance = await ethers.provider.getBalance(deployer.address)
  console.log('ETH balance:', ethers.formatEther(balance), 'ETH')

  if (balance < ethers.parseEther('0.01')) {
    throw new Error(
      'Insufficient ETH. Need at least 0.01 Sepolia ETH for deployment gas.'
    )
  }

  console.log('\nDeploying contract...')
  const factory = await ethers.getContractFactory('ConfidentialUSDT')
  const contract = await factory.deploy()

  console.log('Waiting for confirmation...')
  await contract.waitForDeployment()

  const address = await contract.getAddress()
  const deployTx = contract.deploymentTransaction()

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('ConfidentialUSDT deployed successfully')
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('Contract address:', address)
  console.log('Deploy TX:', deployTx?.hash ?? 'unknown')
  console.log('Etherscan:', `https://sepolia.etherscan.io/address/${address}`)
  console.log('\nAdd this to your Next.js app .env.local:')
  console.log(`NEXT_PUBLIC_CUSDT_CONTRACT=${address}`)
}

main().catch((error) => {
  console.error('Deploy failed:', error instanceof Error ? error.message : error)
  process.exit(1)
})

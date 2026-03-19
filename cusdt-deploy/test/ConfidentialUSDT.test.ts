import { expect } from 'chai'
import { artifacts, ethers } from 'hardhat'

const USDT_SEPOLIA = '0xd077A400968890Eacc75cdc901F0356c943e4fDb'

describe('ConfidentialUSDT', function () {
  beforeEach(async function () {
    const mockArtifact = await artifacts.readArtifact('MockSepoliaUSDTMetadata')

    await ethers.provider.send('hardhat_setCode', [
      USDT_SEPOLIA,
      mockArtifact.deployedBytecode,
    ])
  })

  it('deploys with the correct name and symbol', async function () {
    const factory = await ethers.getContractFactory('ConfidentialUSDT')
    const contract = await factory.deploy()
    await contract.waitForDeployment()

    expect(await contract.name()).to.equal('Confidential Tether USD')
    expect(await contract.symbol()).to.equal('USDTc')
  })

  it('points to the Sepolia USDT underlying token', async function () {
    const factory = await ethers.getContractFactory('ConfidentialUSDT')
    const contract = await factory.deploy()
    await contract.waitForDeployment()

    const underlying = await contract.underlying()
    expect(underlying.toLowerCase()).to.equal(
      USDT_SEPOLIA.toLowerCase()
    )
  })

  it('uses a 1:1 wrap rate', async function () {
    const factory = await ethers.getContractFactory('ConfidentialUSDT')
    const contract = await factory.deploy()
    await contract.waitForDeployment()

    expect(await contract.rate()).to.equal(1n)
  })

  it('uses the expected wrap interface', async function () {
    const factory = await ethers.getContractFactory('ConfidentialUSDT')
    const contract = await factory.deploy()
    await contract.waitForDeployment()

    expect(contract.interface.getFunction('wrap(address,uint256)')).to.not.equal(null)
    expect(
      contract.interface.getFunction(
        'confidentialTransfer(address,bytes32,bytes)'
      )
    ).to.not.equal(null)
  })
})

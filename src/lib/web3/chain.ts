import { defineChain, type Address } from "viem";

export const litvm = defineChain({
  id: 4441,
  name: "LitVM LiteForge",
  nativeCurrency: { name: "zkLTC", symbol: "zkLTC", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.testnet.liteforge.zeeve.net"] } },
  blockExplorers: {
    default: { name: "LiteForge Explorer", url: "https://explorer.testnet.liteforge.zeeve.net" },
  },
  contracts: { multicall3: { address: "0x25E7345084F79efC1b296d0c4a1B664191544bC4" } },
  testnet: true,
});

/** Deployed ORVEX contracts on LitVM LiteForge. */
export const CONTRACTS = {
  factory: "0xE3931c20519C036587aa084f91059c17B6d33102",
  feeManager: "0x96A80cFC94fE1D3b43205Cc50473241Fe053981b",
  antiBot: "0xA150e41512AF869df01CFB9e321273cD557daA38",
  referral: "0xDC71647Bcca2074862Fe3359cE2397fF1C2EdE12",
  lpLocker: "0x14Dc0697770749d8b19cA78B0CE5676c545c3B1d",
  dexFactory: "0x42e4E19020aa23947e1BE3260b7e4CCFDd246128",
  router: "0x03D2D542100fa926de135a08B609c8538E45F6ee",
  wzkltc: "0x3A153e8BcDe02F4Cf6C5eeECD9c83bC0296FFbD3",
  multicall: "0x25E7345084F79efC1b296d0c4a1B664191544bC4",
  faucet: "0x883A2bEd62d383D1b070dD506D8feC45135a9313",
} as const satisfies Record<string, Address>;

export const explorerTx = (hash: string) => `${litvm.blockExplorers.default.url}/tx/${hash}`;
export const explorerAddress = (a: string) => `${litvm.blockExplorers.default.url}/address/${a}`;

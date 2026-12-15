# Sepolia Wallet Dashboard

A lightweight, single-page Ethereum Sepolia testnet wallet dashboard built with plain HTML, CSS, JavaScript, and [Ethers.js v6](https://docs.ethers.org/v6/) (loaded via CDN). No backend or build tools required.

## Features

- **MetaMask Connection**: Connects via `eth_requestAccounts` with a clear prompt and download link if MetaMask is not installed.
- **Sepolia Network Check**: Verifies `chainId` is `11155111` (Sepolia) and offers a one-click **Switch to Sepolia** button (`wallet_switchEthereumChain`).
- **Account Overview**: Displays shortened wallet address (`0x1234...abcd`) with a copy button and ETH balance (`ethers.formatEther`) with a refresh button.
- **Send ETH with Validation**: Validates recipient addresses (`ethers.isAddress`), prevents self-transfers, and ensures amounts are greater than `0` and within your balance.
- **Live Gas Estimation**: Estimates network fees (`estimateGas` × `feeData`) in ETH before you send.
- **Transaction Tracking & History**: Shows `Pending`, `Confirmed`, or `Failed` status after `tx.wait()`, links directly to Sepolia Etherscan, and lists recent transactions sent during the session.
- **Event Handling**: Automatically updates on `accountsChanged` and `chainChanged`, and handles user rejections (error code `4001`) gracefully without `alert()` popups.

## How to Run

> **Note:** MetaMask injects `window.ethereum` only on `http://localhost` or `https://` pages (not when opening `index.html` directly via `file://`). Serve the folder with any static HTTP server.

### Option 1: Using Python (built-in)

```bash
cd d:\blockchain
python -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000) in your browser.

### Option 2: Using Node.js (`npx serve`)

```bash
cd d:\blockchain
npx serve .
```

### Option 3: VS Code Live Server

1. Open the `d:\blockchain` folder in VS Code.
2. Right-click `index.html` and choose **Open with Live Server**.

## Getting Sepolia Test ETH

To test sending transactions, switch MetaMask to the **Sepolia** test network and request free test ETH from a public Sepolia faucet (e.g. Google Cloud Web3 Faucet or Alchemy Sepolia Faucet).

## Security

This app is strictly non-custodial. It never asks for, reads, or stores private keys or recovery phrases—all transaction signing is handled inside MetaMask.

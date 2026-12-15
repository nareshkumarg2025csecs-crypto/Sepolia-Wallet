/**
 * Sepolia Wallet Dashboard — app.js
 *
 * Uses Ethers.js v6 (loaded globally as `ethers` from CDN).
 * Security note: This app NEVER asks for, reads, or handles private keys
 * or recovery phrases. All signing happens securely inside MetaMask.
 */

// ---------------------------------------------------------------------------
// Constants & State
// ---------------------------------------------------------------------------

// Sepolia Testnet Chain ID: 11155111 in decimal, 0xaa36a7 in hexadecimal.
// In Ethers.js v6, chainId is returned as a JavaScript BigInt (hence the `n`).
const SEPOLIA_CHAIN_ID = 11155111n;
const SEPOLIA_CHAIN_HEX = "0xaa36a7";
const SEPOLIA_EXPLORER_TX = "https://sepolia.etherscan.io/tx/";
const MAX_SESSION_HISTORY = 5;

const state = {
  // PROVIDER vs SIGNER:
  // - A Provider is a read-only connection to the Ethereum network (used to
  //   query balances, gas prices, and wait for confirmations).
  // - A Signer represents an account that can cryptographically sign and send
  //   transactions via MetaMask (write operations that cost ETH/gas).
  provider: null,
  signer: null,
  address: null,
  balanceWei: 0n,
  isSepolia: false,
  isSending: false,
  // Store transactions sent during this browser session (newest first)
  sessionTxs: [],
  gasTimer: null,
};

// ---------------------------------------------------------------------------
// DOM Elements
// ---------------------------------------------------------------------------

const el = {
  connectBtn: document.getElementById("connect-btn"),
  networkPill: document.getElementById("network-pill"),
  networkName: document.getElementById("network-name"),

  feedbackBanner: document.getElementById("feedback-banner"),
  feedbackTitle: document.getElementById("feedback-title"),
  feedbackMessage: document.getElementById("feedback-message"),
  feedbackClose: document.getElementById("feedback-close"),

  noMetamaskBanner: document.getElementById("no-metamask-banner"),
  wrongNetworkBanner: document.getElementById("wrong-network-banner"),
  currentNetworkLabel: document.getElementById("current-network-label"),
  switchNetworkBtn: document.getElementById("switch-network-btn"),

  welcomeCard: document.getElementById("welcome-card"),
  dashboard: document.getElementById("dashboard"),

  accountAddress: document.getElementById("account-address"),
  copyAddressBtn: document.getElementById("copy-address-btn"),
  accountBalance: document.getElementById("account-balance"),
  refreshBalanceBtn: document.getElementById("refresh-balance-btn"),

  sendForm: document.getElementById("send-form"),
  recipientInput: document.getElementById("recipient-input"),
  recipientError: document.getElementById("recipient-error"),
  amountInput: document.getElementById("amount-input"),
  amountError: document.getElementById("amount-error"),
  maxAmountBtn: document.getElementById("max-amount-btn"),
  gasEstimateValue: document.getElementById("gas-estimate-value"),
  gasEstimateNote: document.getElementById("gas-estimate-note"),
  sendBtn: document.getElementById("send-btn"),

  txStatusCard: document.getElementById("tx-status-card"),
  txStatusBadge: document.getElementById("tx-status-badge"),
  txHashText: document.getElementById("tx-hash-text"),
  txEtherscanLink: document.getElementById("tx-etherscan-link"),
  txStatusMessage: document.getElementById("tx-status-message"),

  historyCount: document.getElementById("history-count"),
  historyEmpty: document.getElementById("history-empty"),
  historyList: document.getElementById("history-list"),
};

// ---------------------------------------------------------------------------
// Initialization
// ---------------------------------------------------------------------------

document.addEventListener("DOMContentLoaded", init);

async function init() {
  bindUIEvents();

  if (!isMetaMaskInstalled()) {
    el.noMetamaskBanner.classList.remove("hidden");
    el.connectBtn.disabled = true;
    el.connectBtn.textContent = "MetaMask Required";
    return;
  }

  // Listen for MetaMask account and network changes so the UI stays in sync
  window.ethereum.on("accountsChanged", handleAccountsChanged);
  window.ethereum.on("chainChanged", handleChainChanged);

  // Check if the user already connected this site previously (silent check)
  try {
    const accounts = await window.ethereum.request({ method: "eth_accounts" });
    if (accounts && accounts.length > 0) {
      await setupWalletSession(accounts[0]);
    }
  } catch (err) {
    console.error("Initial account check failed:", err);
  }
}

function bindUIEvents() {
  el.connectBtn.addEventListener("click", connectWallet);
  el.switchNetworkBtn.addEventListener("click", switchToSepolia);
  el.copyAddressBtn.addEventListener("click", copyAddress);
  el.refreshBalanceBtn.addEventListener("click", refreshBalance);
  el.feedbackClose.addEventListener("click", hideFeedback);

  el.recipientInput.addEventListener("input", scheduleGasEstimate);
  el.amountInput.addEventListener("input", scheduleGasEstimate);
  el.maxAmountBtn.addEventListener("click", fillMaxAmount);
  el.sendForm.addEventListener("submit", handleSendSubmit);
}

function isMetaMaskInstalled() {
  return typeof window.ethereum !== "undefined";
}

// ---------------------------------------------------------------------------
// Wallet Connection & Network Management
// ---------------------------------------------------------------------------

async function connectWallet() {
  hideFeedback();

  if (!isMetaMaskInstalled()) {
    el.noMetamaskBanner.classList.remove("hidden");
    return;
  }

  try {
    el.connectBtn.disabled = true;
    el.connectBtn.textContent = "Connecting...";

    // `eth_requestAccounts` opens the MetaMask popup asking the user to connect
    const accounts = await window.ethereum.request({
      method: "eth_requestAccounts",
    });

    if (!accounts || accounts.length === 0) {
      showFeedback("No Account Selected", "Please select an account in MetaMask.", "error");
      resetConnectButton();
      return;
    }

    await setupWalletSession(accounts[0]);
    showFeedback("Wallet Connected", "Connected to MetaMask successfully.", "success");
  } catch (err) {
    handleWalletError(err, "Could not connect wallet.");
    resetConnectButton();
  }
}

async function setupWalletSession(accountAddress) {
  // Wrap MetaMask's `window.ethereum` in an Ethers v6 BrowserProvider (read-only)
  state.provider = new ethers.BrowserProvider(window.ethereum);
  // Request a Signer from the provider so we can send transactions later
  state.signer = await state.provider.getSigner();
  state.address = ethers.getAddress(accountAddress);

  // Update UI to connected state
  el.welcomeCard.classList.add("hidden");
  el.dashboard.classList.remove("hidden");
  el.networkPill.classList.remove("hidden");
  el.connectBtn.textContent = shortenAddress(state.address);
  el.connectBtn.disabled = false;
  el.accountAddress.textContent = shortenAddress(state.address);

  await checkNetworkAndRefresh();
}

async function checkNetworkAndRefresh() {
  if (!state.provider) return;

  const network = await state.provider.getNetwork();
  state.isSepolia = network.chainId === SEPOLIA_CHAIN_ID;

  if (state.isSepolia) {
    el.networkName.textContent = "Sepolia Testnet";
    el.networkPill.classList.remove("is-wrong");
    el.wrongNetworkBanner.classList.add("hidden");
    el.sendBtn.disabled = state.isSending;
  } else {
    const label =
      network.name && network.name !== "unknown"
        ? `${network.name} (Chain ID: ${network.chainId})`
        : `Chain ID ${network.chainId}`;
    el.networkName.textContent = "Wrong Network";
    el.networkPill.classList.add("is-wrong");
    el.currentNetworkLabel.textContent = label;
    el.wrongNetworkBanner.classList.remove("hidden");
    el.sendBtn.disabled = true;
  }

  await refreshBalance();
  scheduleGasEstimate();
}

async function switchToSepolia() {
  hideFeedback();
  try {
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: SEPOLIA_CHAIN_HEX }],
    });
  } catch (err) {
    // Error 4902 means Sepolia isn't added to the user's MetaMask yet
    if (err?.code === 4902) {
      try {
        await window.ethereum.request({
          method: "wallet_addEthereumChain",
          params: [
            {
              chainId: SEPOLIA_CHAIN_HEX,
              chainName: "Sepolia Testnet",
              nativeCurrency: { name: "Sepolia ETH", symbol: "ETH", decimals: 18 },
              rpcUrls: ["https://rpc.sepolia.org"],
              blockExplorerUrls: ["https://sepolia.etherscan.io"],
            },
          ],
        });
      } catch (addErr) {
        handleWalletError(addErr, "Failed to add Sepolia network.");
      }
      return;
    }
    handleWalletError(err, "Failed to switch to Sepolia.");
  }
}

async function handleAccountsChanged(accounts) {
  if (!accounts || accounts.length === 0) {
    // User disconnected all accounts in MetaMask
    state.provider = null;
    state.signer = null;
    state.address = null;
    state.balanceWei = 0n;
    el.dashboard.classList.add("hidden");
    el.wrongNetworkBanner.classList.add("hidden");
    el.networkPill.classList.add("hidden");
    el.welcomeCard.classList.remove("hidden");
    resetConnectButton();
    showFeedback("Wallet Disconnected", "Your MetaMask account was disconnected.", "info");
    return;
  }

  await setupWalletSession(accounts[0]);
}

async function handleChainChanged() {
  // Re-initialize BrowserProvider on chain change as recommended by Ethers v6
  if (state.address) {
    await setupWalletSession(state.address);
  }
}

function resetConnectButton() {
  el.connectBtn.disabled = false;
  el.connectBtn.textContent = "Connect Wallet";
}

// ---------------------------------------------------------------------------
// Account Balance & Utilities
// ---------------------------------------------------------------------------

async function refreshBalance() {
  if (!state.provider || !state.address) return;

  try {
    el.refreshBalanceBtn.disabled = true;

    // WEI vs ETH:
    // Ethereum stores all balances in "wei", the smallest unit of ETH
    // (1 ETH = 1,000,000,000,000,000,000 wei, or 10^18 wei).
    // `getBalance` returns a BigInt in wei, and `ethers.formatEther` converts
    // it into a human-readable ETH decimal string.
    const balanceWei = await state.provider.getBalance(state.address);
    state.balanceWei = balanceWei;

    const formatted = Number(ethers.formatEther(balanceWei)).toFixed(4);
    el.accountBalance.textContent = formatted;
  } catch (err) {
    showFeedback("Balance Error", "Could not fetch account balance.", "error");
  } finally {
    el.refreshBalanceBtn.disabled = false;
  }
}

async function copyAddress() {
  if (!state.address) return;
  try {
    await navigator.clipboard.writeText(state.address);
    el.copyAddressBtn.textContent = "Copied!";
    setTimeout(() => {
      el.copyAddressBtn.textContent = "Copy";
    }, 1500);
  } catch {
    showFeedback("Copy Failed", "Could not copy address to clipboard.", "error");
  }
}

function shortenAddress(address) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

// ---------------------------------------------------------------------------
// Form Validation & Gas Estimation
// ---------------------------------------------------------------------------

function validateForm({ showErrors = true } = {}) {
  const recipient = el.recipientInput.value.trim();
  const amountStr = el.amountInput.value.trim();

  let recipientMsg = "";
  let amountMsg = "";

  // 1. Validate recipient address
  if (!recipient) {
    recipientMsg = "Recipient address is required.";
  } else if (!ethers.isAddress(recipient)) {
    recipientMsg = "Enter a valid Ethereum address (0x...).";
  } else if (state.address && recipient.toLowerCase() === state.address.toLowerCase()) {
    recipientMsg = "You cannot send ETH to your own address.";
  }

  // 2. Validate amount
  let amountWei = 0n;
  if (!amountStr) {
    amountMsg = "Amount is required.";
  } else {
    const numericAmount = Number(amountStr);
    if (Number.isNaN(numericAmount) || numericAmount <= 0) {
      amountMsg = "Amount must be greater than 0.";
    } else {
      try {
        // Convert ETH string to wei BigInt for exact comparison against balance
        amountWei = ethers.parseEther(amountStr);
        if (amountWei > state.balanceWei) {
          amountMsg = "Amount exceeds your available balance.";
        }
      } catch {
        amountMsg = "Enter a valid ETH amount (up to 18 decimals).";
      }
    }
  }

  if (showErrors) {
    el.recipientError.textContent = recipientMsg;
    el.amountError.textContent = amountMsg;
    el.recipientInput.classList.toggle("is-invalid", Boolean(recipientMsg));
    el.amountInput.classList.toggle("is-invalid", Boolean(amountMsg));
  }

  return {
    isValid: !recipientMsg && !amountMsg,
    recipient,
    amountStr,
    amountWei,
  };
}

function scheduleGasEstimate() {
  clearTimeout(state.gasTimer);
  state.gasTimer = setTimeout(updateGasEstimate, 300);
}

async function updateGasEstimate() {
  if (!state.provider || !state.address || !state.isSepolia) {
    el.gasEstimateValue.textContent = "--";
    el.gasEstimateNote.textContent = "Switch to Sepolia to estimate gas.";
    return null;
  }

  const { isValid, recipient, amountWei } = validateForm({ showErrors: false });
  if (!isValid) {
    el.gasEstimateValue.textContent = "--";
    el.gasEstimateNote.textContent = "Enter a valid recipient and amount to estimate gas.";
    return null;
  }

  try {
    el.gasEstimateValue.textContent = "Estimating...";

    // GAS & NETWORK FEE:
    // Every Ethereum transaction requires computational work measured in "gas".
    // - `estimateGas` predicts how many gas units the transaction will consume
    //   (a simple ETH transfer is typically 21,000 gas).
    // - `getFeeData` fetches the current network fee per unit of gas (in wei).
    // - Total estimated fee = gasUnits * feePerGas.
    const [gasUnits, feeData] = await Promise.all([
      state.provider.estimateGas({
        from: state.address,
        to: recipient,
        value: amountWei,
      }),
      state.provider.getFeeData(),
    ]);

    const gasPriceWei = feeData.maxFeePerGas ?? feeData.gasPrice ?? 0n;
    const estimatedFeeWei = gasUnits * gasPriceWei;
    const estimatedFeeEth = ethers.formatEther(estimatedFeeWei);

    el.gasEstimateValue.textContent = `${Number(estimatedFeeEth).toFixed(6)} ETH`;
    el.gasEstimateNote.textContent = `Est. ${gasUnits.toString()} gas units on Sepolia`;
    return estimatedFeeWei;
  } catch (err) {
    el.gasEstimateValue.textContent = "Unavailable";
    el.gasEstimateNote.textContent = "Could not estimate gas for these inputs.";
    return null;
  }
}

async function fillMaxAmount() {
  if (state.balanceWei <= 0n) {
    el.amountInput.value = "0";
    return;
  }

  // Reserve a small buffer for gas (21,000 gas * current fee) so the tx can succeed
  try {
    const feeData = await state.provider.getFeeData();
    const gasPriceWei = feeData.maxFeePerGas ?? feeData.gasPrice ?? 0n;
    const estimatedTransferFee = 21000n * gasPriceWei;
    const maxSendableWei =
      state.balanceWei > estimatedTransferFee ? state.balanceWei - estimatedTransferFee : 0n;

    el.amountInput.value = ethers.formatEther(maxSendableWei);
    validateForm({ showErrors: true });
    scheduleGasEstimate();
  } catch {
    el.amountInput.value = ethers.formatEther(state.balanceWei);
  }
}

// ---------------------------------------------------------------------------
// Sending Transactions & Tracking Confirmation
// ---------------------------------------------------------------------------

async function handleSendSubmit(event) {
  event.preventDefault();
  hideFeedback();

  if (!state.signer || !state.isSepolia) {
    showFeedback("Wrong Network", "Please connect to Sepolia before sending.", "error");
    return;
  }

  const { isValid, recipient, amountStr, amountWei } = validateForm({ showErrors: true });
  if (!isValid) return;

  try {
    state.isSending = true;
    el.sendBtn.disabled = true;
    el.sendBtn.textContent = "Confirm in MetaMask...";

    // Send the transaction through the Signer (triggers MetaMask approval popup)
    const tx = await state.signer.sendTransaction({
      to: recipient,
      value: amountWei,
    });

    // TRANSACTION HASH:
    // `tx.hash` is a unique 66-character identifier (0x...) generated as soon
    // as the transaction is broadcast to the network, before it is mined.
    showTxStatus("pending", tx.hash, "Transaction broadcast! Waiting for block confirmation...");
    const sessionEntry = addSessionTx({
      hash: tx.hash,
      to: recipient,
      amount: amountStr,
      status: "pending",
      timestamp: new Date(),
    });

    el.sendBtn.textContent = "Waiting for Confirmation...";

    // CONFIRMATION:
    // `tx.wait()` pauses until the transaction is included in a Sepolia block
    // and returns a receipt. `receipt.status === 1` means success; `0` means reverted.
    const receipt = await tx.wait();

    if (receipt && receipt.status === 1) {
      sessionEntry.status = "confirmed";
      showTxStatus(
        "confirmed",
        tx.hash,
        `Confirmed in block #${receipt.blockNumber}.`
      );
      showFeedback("Transaction Confirmed", `Sent ${amountStr} ETH to ${shortenAddress(recipient)}.`, "success");
      el.sendForm.reset();
      el.gasEstimateValue.textContent = "--";
      el.gasEstimateNote.textContent = "Enter a valid recipient and amount to estimate gas.";
    } else {
      sessionEntry.status = "failed";
      showTxStatus("failed", tx.hash, "Transaction was mined but failed (reverted).");
      showFeedback("Transaction Failed", "The transaction reverted on-chain.", "error");
    }

    renderSessionHistory();
    await refreshBalance();
  } catch (err) {
    handleWalletError(err, "Transaction failed to send.");
  } finally {
    state.isSending = false;
    el.sendBtn.disabled = !state.isSepolia;
    el.sendBtn.textContent = "Send ETH";
  }
}

function showTxStatus(status, hash, message) {
  el.txStatusCard.classList.remove("hidden");
  el.txHashText.textContent = hash;
  el.txEtherscanLink.href = `${SEPOLIA_EXPLORER_TX}${hash}`;
  el.txStatusMessage.textContent = message;

  el.txStatusBadge.className = "badge";
  if (status === "pending") {
    el.txStatusBadge.classList.add("badge-pending");
    el.txStatusBadge.textContent = "Pending";
  } else if (status === "confirmed") {
    el.txStatusBadge.classList.add("badge-confirmed");
    el.txStatusBadge.textContent = "Confirmed";
  } else {
    el.txStatusBadge.classList.add("badge-failed");
    el.txStatusBadge.textContent = "Failed";
  }
}

// ---------------------------------------------------------------------------
// Session Transaction History
// ---------------------------------------------------------------------------

function addSessionTx(entry) {
  state.sessionTxs.unshift(entry);
  if (state.sessionTxs.length > MAX_SESSION_HISTORY) {
    state.sessionTxs.pop();
  }
  renderSessionHistory();
  return entry;
}

function renderSessionHistory() {
  el.historyCount.textContent = String(state.sessionTxs.length);

  if (state.sessionTxs.length === 0) {
    el.historyEmpty.classList.remove("hidden");
    el.historyList.classList.add("hidden");
    el.historyList.innerHTML = "";
    return;
  }

  el.historyEmpty.classList.add("hidden");
  el.historyList.classList.remove("hidden");
  el.historyList.innerHTML = "";

  for (const tx of state.sessionTxs) {
    const li = document.createElement("li");
    li.className = "history-item";

    const main = document.createElement("div");
    main.className = "history-main";

    const amountLine = document.createElement("span");
    amountLine.className = "history-amount";
    amountLine.textContent = `${tx.amount} ETH -> ${shortenAddress(tx.to)}`;

    const metaLine = document.createElement("span");
    metaLine.className = "history-meta mono";
    metaLine.textContent = `${shortenAddress(tx.hash)} • ${tx.timestamp.toLocaleTimeString()}`;

    main.append(amountLine, metaLine);

    const actions = document.createElement("div");
    actions.className = "history-actions";

    const badge = document.createElement("span");
    badge.className = `badge badge-${tx.status}`;
    badge.textContent = tx.status.charAt(0).toUpperCase() + tx.status.slice(1);

    const link = document.createElement("a");
    link.className = "btn btn-secondary btn-sm";
    link.href = `${SEPOLIA_EXPLORER_TX}${tx.hash}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Etherscan \u2197";

    actions.append(badge, link);
    li.append(main, actions);
    el.historyList.appendChild(li);
  }
}

// ---------------------------------------------------------------------------
// Error & Feedback Helpers (No alert() popups)
// ---------------------------------------------------------------------------

function handleWalletError(err, fallbackMessage) {
  // MetaMask user rejection uses EIP-1193 error code 4001;
  // Ethers.js v6 also wraps this as `err.code === "ACTION_REJECTED"`.
  const isUserRejected =
    err?.code === 4001 ||
    err?.code === "ACTION_REJECTED" ||
    err?.info?.error?.code === 4001;

  if (isUserRejected) {
    showFeedback(
      "Request Cancelled",
      "You rejected the request in MetaMask. No changes were made.",
      "info"
    );
    return;
  }

  const reason = err?.shortMessage || err?.reason || err?.message || fallbackMessage;
  showFeedback("Error", reason, "error");
}

function showFeedback(title, message, type = "info") {
  el.feedbackTitle.textContent = title;
  el.feedbackMessage.textContent = message;
  el.feedbackBanner.className = "alert";
  if (type === "error") el.feedbackBanner.classList.add("alert-error");
  if (type === "success") el.feedbackBanner.classList.add("alert-success");
}

function hideFeedback() {
  el.feedbackBanner.classList.add("hidden");
}

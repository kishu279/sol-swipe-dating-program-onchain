# Sol Swipe — Escrow-Based Pay-Per-Swipe Architecture

> **TL;DR**: Users prepay into an on-chain escrow PDA. Each swipe consumes balance via program rules enforced on-chain. Backend pays transaction fees, verifies payments via x402, and unlocks content. Zero wallet popups per swipe.

---

## 📋 Table of Contents

- [Purpose](#-purpose)
- [Core Design Principle](#-core-design-principle)
- [System Components](#-system-components)
- [Architecture Flow](#-architecture-flow)
- [Detailed Step-by-Step Flow](#-detailed-step-by-step-flow)
- [Why No Popup on Swipe](#-why-no-popup-on-swipe)
- [What x402 Does](#-what-x402-does-and-does-not-do)
- [Security & UX Guarantees](#-security--ux-guarantees)
- [Implementation Status](#-implementation-status)
- [On-Chain Program Design](#-on-chain-program-design)
- [Backend API Specification](#-backend-api-specification)

---

## 🎯 Purpose

**Sol Swipe** charges users per swipe while maintaining:

- ✅ **Zero private-key access** on client
- ✅ **No wallet popup** per swipe
- ✅ **Full compatibility** with Solana Mobile Stack
- ✅ **Verifiable payments** using on-chain logic and x402
- ✅ **Trust-minimized** architecture

---

## 🧠 Core Design Principle

```
┌─────────────────────────────────────────────┐
│ Users prepay into an escrow account         │
│ Swipes consume prepaid balance via program  │
│ Backend verifies payment and unlocks content│
│ Payments are decoupled from UI actions      │
└─────────────────────────────────────────────┘
```

**Key Insight**: The escrow PDA is **program-controlled**, not user-controlled. The program has authority to move funds without requiring wallet signatures.

---

## 🏗️ System Components

### 1. **Client** (React Native + Solana Mobile Stack)

- Handles UI (profiles, swipes)
- Connects user wallet
- Signs transactions **only when funding escrow**
- **Never** stores private keys
- **Never** executes payments per swipe

### 2. **User Wallet**

- Approves funding transactions
- Owns private keys
- Used only for **explicit user actions**
- No silent signing

### 3. **Escrow PDA** (On-chain)

- One escrow **per user**
- Program-derived (no private key)
- Holds prepaid SOL / wSOL
- Funds spent **only via program rules**

**PDA Derivation:**
```rust
seeds = [b"escrow-profile", user_pubkey.as_ref()]
vault_seeds = [b"escrow-user-vault", escrow_profile.key().as_ref()]
```

### 4. **Solana Program** (Anchor)

- Owns escrow PDAs
- Enforces swipe pricing
- Transfers swipe fees to treasury
- Emits verifiable on-chain transactions

**Instructions:**
- `init` - Initialize escrow config (admin)
- `deposit` - User deposits funds into escrow
- `swipe` - Backend charges swipe fee (no user signature required)
- `withdraw` - User withdraws remaining balance

### 5. **Backend Server**

- Coordinates swipe requests
- Submits program transactions
- Acts as **fee payer** (pays SOL for tx fees)
- Integrates with x402 for payment verification
- Decides whether content is unlocked

### 6. **Treasury Wallet**

- Receives swipe fees
- Passive recipient
- No signing during swipe flow

### 7. **x402 Verifier**

- Verifies that a valid on-chain payment occurred
- Gates backend routes
- **Does not** sign transactions
- **Does not** store keys
- **Does not** interact with client wallets

---

## 🔄 Architecture Flow

```
┌──────────────┐
│ User Wallet  │
└──────┬───────┘
       │ 1. Fund Escrow (one-time popup)
       ▼
┌──────────────────┐
│  Escrow PDA      │◄────┐
│  (holds balance) │     │
└──────────────────┘     │
                         │ 3. Program charges escrow
┌──────────────┐         │    (no signature needed)
│    Client    │         │
│   (React)    │         │
└──────┬───────┘         │
       │ 2. Swipe request│
       ▼                 │
┌──────────────────┐     │
│  Backend Server  │─────┘
│                  │
│  ┌────────────┐  │
│  │ Submit tx  │  │
│  │ Get txId   │  │
│  │ Call x402  │  │──────┐
│  └────────────┘  │      │ 4. Verify payment
└──────────────────┘      ▼
                    ┌──────────────┐
                    │ x402 Verifier│
                    └──────┬───────┘
                           │ 5. Valid ✓
                           ▼
                    ┌──────────────┐
                    │   Unlock     │
                    │   Content    │
                    └──────────────┘
```

---

## 📝 Detailed Step-by-Step Flow

### **Step 1: User Funds Escrow** (One-Time or Top-Up)

1. User clicks **"Add Balance"** in app
2. Client creates a Solana transaction:
   ```typescript
   From: user_wallet
   To: escrow_vault (PDA)
   Amount: 1 SOL (or custom)
   Instruction: program.methods.deposit(amount, nonce)
   ```
3. **Wallet popup appears** (Phantom, Solflare, etc.)
4. User **signs and submits** transaction
5. Escrow PDA now holds prepaid balance

> 💡 **This is the only required wallet popup.**

---

### **Step 2: User Swipes** (No Popup)

1. User performs a swipe in the UI (swipe left/right)
2. Client sends request to backend:
   ```http
   POST /api/swipe
   Authorization: Bearer <jwt_token>
   {
     "user_pubkey": "...",
     "direction": "right"
   }
   ```
3. **No wallet interaction occurs**

---

### **Step 3: Backend Charges Swipe Fee**

1. Backend submits a transaction calling the Solana program:
   ```typescript
   program.methods
     .swipe()
     .accounts({
       escrowProfile: userEscrowPDA,
       escrowVault: userVaultPDA,
       treasury: treasuryWallet,
       // ...
     })
     .signers([backendWallet]) // Backend pays tx fee
     .rpc()
   ```

2. **Program instruction logic** (on-chain):
   - Validates escrow PDA exists
   - Checks user has sufficient balance
   - Deducts swipe fee (e.g., 0.001 SOL)
   - Transfers fee to treasury wallet
   - Updates nonce/counter

3. Transaction executes on-chain
4. Backend receives **transaction signature (txId)**

> 🔑 **Key Point**: The escrow PDA moves funds **without a private key**. Authority comes from program rules, not signatures.

---

### **Step 4: Backend Verifies Payment via x402**

1. Backend sends `txId` to x402 verifier:
   ```typescript
   const paymentProof = await x402.verify({
     txId: "...",
     recipient: treasuryWallet,
     amount: 0.001,
     network: "mainnet-beta"
   })
   ```

2. **x402 checks on-chain:**
   - ✅ Transaction exists
   - ✅ Transaction succeeded
   - ✅ Correct recipient (treasury)
   - ✅ Correct amount (swipe fee)
   - ✅ Correct network

3. x402 returns `{ valid: true }` or `{ valid: false }`

> 🛡️ **x402 acts as a payment firewall**, not a signer.

---

### **Step 5: Backend Unlocks Content**

- **If x402 verification passes:**
  - Backend returns swipe result + next profile
  - Client shows next profile
  
- **If verification fails:**
  - Backend rejects request
  - Client shows "Insufficient balance" or "Payment failed"

> ⚡ **UI is not blocked on finality.** Verification happens fast and asynchronously.

---

## ❓ Why No Popup on Swipe

| Fact | Explanation |
|------|-------------|
| **Escrow PDA is program-controlled** | The Solana program has authority over the PDA |
| **Program authority ≠ wallet authority** | Program can execute logic without user signatures |
| **Program can move funds without user signature** | Based on predefined rules encoded in the program |
| **Backend only pays transaction fees** | Backend wallet pays SOL for compute, not the swipe fee itself |

> 🏗️ **This is by design on Solana**, not a workaround.

---

## 🔍 What x402 Does (and Does Not Do)

### ✅ **x402 DOES:**

- Verify that a payment occurred on-chain
- Gate backend API access based on payment proof
- Provide cryptographic payment proofs
- Prevent double-spending at the API layer

### ❌ **x402 DOES NOT:**

- Sign transactions
- Store private keys
- Replace wallets
- Run on the client
- Enable silent wallet signing
- Execute blockchain transactions

---

## 🔒 Security & UX Guarantees

### **Security Guarantees**

- ✅ User private keys **never leave wallet**
- ✅ App **never stores** signing keys
- ✅ Backend **cannot steal** user funds (program rules enforce spending)
- ✅ All payments are **verifiable on-chain**
- ✅ Escrow rules are **enforced by the program** (immutable logic)

### **UX Guarantees**

- ✅ **One wallet popup** per top-up
- ✅ **Zero popups** per swipe
- ✅ **Instant swipe** experience
- ✅ **Mobile-safe** and SMS-compliant
- ✅ **Web3-native** payment flow

---

## 🚧 Implementation Status

### ✅ **Completed**

- [x] Escrow config PDA (`EscrowConfig`)
- [x] Escrow profile PDA (`EscrowProfile`)
- [x] `init` instruction (initialize escrow config)
- [x] `deposit` instruction (user deposits funds)
- [x] Basic state management

### ⏳ **In Progress / TODO**

- [ ] **`swipe` instruction** (deduct fee, transfer to treasury)
- [ ] **`withdraw` instruction** (user withdraws remaining balance)
- [ ] Vault PDA for holding user tokens
- [ ] Backend server (Node.js / Express)
- [ ] x402 integration
- [ ] Client app (React Native)
- [ ] Treasury wallet setup
- [ ] Testing suite (Anchor tests)
- [ ] Deployment scripts

---

## 🧱 On-Chain Program Design

### **State Accounts**

#### `EscrowConfig` (Global)
```rust
pub struct EscrowConfig {
    pub authority: Pubkey,  // Admin/backend wallet
    pub is_locked: bool,    // Global pause switch
    pub bump: u8,
}
```

**Seeds:** `[b"escrow-config", authority.as_ref()]`

#### `EscrowProfile` (Per User)
```rust
pub struct EscrowProfile {
    pub owner: Pubkey,      // User wallet
    pub nonce: u64,         // Swipe counter
    pub bump: u8,
}
```

**Seeds:** `[b"escrow-profile", owner.as_ref()]`

#### `EscrowVault` (Per User - Token Account)
- Holds user's deposited SOL/wSOL
- Associated Token Account owned by program

**Seeds:** `[b"escrow-user-vault", escrow_profile.key().as_ref()]`

---

### **Instructions**

#### 1. `init` (Admin Only)
```rust
pub fn init(ctx: Context<EscrowInitializer>) -> Result<()>
```
- Initializes `EscrowConfig`
- Sets admin authority
- One-time setup

#### 2. `deposit` (User)
```rust
pub fn deposit(ctx: Context<Deposit>, amount: u64, nonce: u64) -> Result<()>
```
- User deposits SOL/wSOL into their vault
- Increments nonce
- **Requires user signature**

#### 3. `swipe` (Backend) — **TODO**
```rust
pub fn swipe(ctx: Context<Swipe>) -> Result<()>
```
- Validates user has sufficient balance
- Deducts swipe fee from user vault
- Transfers fee to treasury
- Increments swipe counter
- **Does NOT require user signature** (program authority)

**Flow:**
```
User Vault (PDA) --[swipe_fee]---> Treasury Wallet
                   (via program)
```

#### 4. `withdraw` (User) — **TODO**
```rust
pub fn withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()>
```
- User withdraws remaining balance
- Transfers from vault back to user wallet
- **Requires user signature**

---

## 🌐 Backend API Specification

### **Endpoints**

#### `POST /api/deposit`
- **Auth:** JWT token
- **Body:** `{ amount: number }`
- **Returns:** Transaction signature
- **Purpose:** Initiates deposit (client still needs to sign)

#### `POST /api/swipe`
- **Auth:** JWT token
- **Body:** `{ direction: "left" | "right" }`
- **Returns:** `{ success: boolean, profile?: Profile }`
- **Purpose:** Executes swipe + charges fee

**Backend Logic:**
1. Get user's escrow PDA
2. Submit `swipe` instruction
3. Get txId
4. Call x402 to verify payment
5. If valid, return next profile
6. If invalid, return error

#### `GET /api/balance`
- **Auth:** JWT token
- **Returns:** `{ balance: number }`
- **Purpose:** Check user's remaining balance

---

## 🎓 Key Learnings

1. **PDAs enable trustless custody** - Program controls funds without holding private keys
2. **Backend as fee payer ≠ backend as authority** - Backend pays tx fees, program enforces rules
3. **x402 decouples payment verification from execution** - Prevents API abuse without blocking UX
4. **Solana's PDA model enables popup-free UX** - Users approve funding once, swipes execute without popups

---

## 📚 Resources

- [Solana PDA Documentation](https://docs.solana.com/developing/programming-model/calling-between-programs#program-derived-addresses)
- [Anchor Framework](https://www.anchor-lang.com/)
- [x402 Payment Protocol](https://docs.x402.com/)
- [Solana Mobile Stack](https://docs.solanamobile.com/)

---

**Last Updated:** 2026-01-01
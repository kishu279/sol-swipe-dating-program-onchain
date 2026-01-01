# Escrow SOL Dating

Below are the **exact steps you should follow**, in order, with **no ambiguity**.
If you implement **only this**, your app will be **secure, fast, SMS-compatible, and x402-compliant**.

---

## STEP 0 — Fix your mental model (read once)

* **Client never signs payments**
* **Client never stores private keys**
* **Escrow PDA pays**
* **Backend triggers payment**
* **x402 enforces batch access, not per swipe**

---

## STEP 1 — On-chain: create ONE escrow PDA per user

**Instruction:** `initialize_escrow`

**Who signs:** user (once)

**What happens:**

* PDA created with seeds:

  ```
  ["escrow", user_pubkey]
  ```
* PDA stores:

  * `user`
  * `nonce`
  * `bump`
* PDA holds SOL

✔ This is the user's prepaid balance
✔ No vault authority needed

---

## STEP 2 — On-chain: fund escrow (top-up)

**Instruction:** `fund_escrow`

**Who signs:** user

**What happens:**

* SOL transferred:

  ```
  user → escrow PDA
  ```

✔ Wallet popup
✔ User consent done
✔ No more signing needed

---

## STEP 3 — Backend: define batch policy (OFF-CHAIN)

Decide constants:

```
SWIPE_FEE = 0.001 SOL
BATCH_SIZE = 10 swipes
BATCH_COST = 0.01 SOL
SESSION_TTL = 10 minutes
```

This is backend logic only.

---

## STEP 4 — Backend API: start swipe session (USES x402)

### Client calls:

```http
POST /api/session/start
```

### Backend does (in this exact order):

1. Fetch escrow PDA from chain
2. Check:

   * `escrow.balance >= BATCH_COST`
3. Submit on-chain tx:

   ```
   charge_batch(escrow, treasury, BATCH_COST)
   ```
4. Wait for tx (processed or confirmed)
5. Pass tx hash to **x402**
6. x402 validates payment
7. Create session in DB:

   ```
   session_id
   remaining_swipes = 10
   expires_at = now + 10 min
   ```

### Backend responds:

```json
{
  "sessionId": "...",
  "remaining": 10
}
```

✔ x402 satisfied
✔ One tx pays for many swipes

---

## STEP 5 — Fast swipe loop (NO chain, NO x402)

### Client swipe:

```http
POST /api/swipe
{
  "sessionId": "...",
  "direction": "right"
}
```

### Backend:

* Validate session
* Decrement `remaining_swipes`
* Return next profile

⏱ Instant
⏱ No wallet
⏱ No x402
⏱ No chain

---

## STEP 6 — When batch ends

When `remaining_swipes == 0` **or** session expired:

Backend returns:

```http
402 Payment Required
```

Client:

* Calls `/api/session/start`
* New batch charged
* Swiping continues

---

## STEP 7 — Failure handling (important)

| Case                 | Action              |
| -------------------- | ------------------- |
| Insufficient escrow  | Ask user to top-up  |
| Tx fails             | Deny session        |
| Backend crash        | Session invalidated |
| Double spend attempt | PDA prevents it     |

---

## STEP 8 — What you must NOT do (final warning)

* ❌ Do NOT store secret keys on client
* ❌ Do NOT sign payments in React Native
* ❌ Do NOT call x402 per swipe
* ❌ Do NOT trust DB balance alone

---

## FINAL FLOW (single glance)

```
User signs once → funds escrow
↓
Session start → batch charged → x402 validates
↓
10 fast swipes (no chain)
↓
Batch exhausted → recharge session
```

---

## ONE-LINE SUMMARY (memorize this)

> **Charge escrow once per swipe session using x402, then let swipes consume prepaid allowance instantly without touching the chain.**

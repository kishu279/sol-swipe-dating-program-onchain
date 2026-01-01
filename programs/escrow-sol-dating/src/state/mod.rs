use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct EscrowConfig {
    pub authority: Pubkey, // backend / admin
    pub is_locked: bool,   // global pause
    pub bump: u8,
    pub swipe_price: u64,
}

#[account]
#[derive(InitSpace)]
pub struct EscrowProfile {
    pub owner: Pubkey, // user wallet
    pub nonce: u64,    // batch / session counter
    pub bump: u8,
}

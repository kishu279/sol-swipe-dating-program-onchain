use anchor_lang::prelude::*;

declare_id!("3rUhRXxZJgjnGcfFuRdK1iAEhccW9pPMDfNSjZryzzRX");

pub mod instructions;
pub mod state;
pub mod error;

use instructions::*;

#[program]
pub mod escrow_sol_dating {
    use super::*;

    pub fn init(ctx: Context<EscrowInitializer>, swipe_price: u64) -> Result<()> {
        ctx.accounts.init(&ctx.bumps, swipe_price)?;
        Ok(())
    }

    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        ctx.accounts.deposit(amount, &ctx.bumps)?;
        Ok(())
    }

    pub fn swipe(ctx: Context<Swipe>) -> Result<()> {
        ctx.accounts.swipe()?;
        Ok(())
    }
}

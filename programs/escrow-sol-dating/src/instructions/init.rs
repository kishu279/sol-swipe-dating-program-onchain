use anchor_lang::prelude::*;

use crate::state::EscrowConfig;

#[derive(Accounts)]
pub struct EscrowInitializer<'info> {
    #[account(mut)]
    pub signer: Signer<'info>,

    #[account(
        init,
        payer = signer,
        space = 8 + EscrowConfig::INIT_SPACE,
        seeds = [b"escrow-config", signer.key().as_ref()],
        bump,
    )]
    pub escrow_config: Account<'info, EscrowConfig>,

    pub system_program: Program<'info, System>,
}

impl<'info> EscrowInitializer<'info> {
    pub fn init(&mut self, bumps: &EscrowInitializerBumps, swipe_price: u64) -> Result<()> {
        let escrow_config = &mut self.escrow_config;

        escrow_config.set_inner(EscrowConfig {
            bump: bumps.escrow_config,
            authority: self.signer.key(),
            is_locked: false,
            swipe_price
        });

        Ok(())
    }
}

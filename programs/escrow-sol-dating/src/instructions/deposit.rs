use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{Transfer, Token, Mint, transfer, TokenAccount},
};

use crate::error::EscrowError;
use crate::state::EscrowProfile;
use crate::state::EscrowConfig;

#[derive(Accounts)]
pub struct Deposit <'info> {
    // signer
    #[account(mut)]
    pub signer: Signer<'info>,

    // escrow config - global config created by admin
    #[account(
        mut,
        seeds = [b"escrow-config", escrow_config.authority.as_ref()],
        bump = escrow_config.bump,
    )]
    pub escrow_config: Account<'info, EscrowConfig>,
    
    // token mint
    pub mint: Account<'info, Mint>,

    // user ata
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = signer,
    )]
    pub user_ata: Account<'info, TokenAccount>,

    // escrow profile -> specific for each user
    #[account(
        init_if_needed,
        payer = signer,
        space = 8 + EscrowProfile::INIT_SPACE,
        seeds = [b"escrow-profile", signer.key().as_ref()],
        bump,
    )]
    pub escrow_profile: Account<'info, EscrowProfile>,

    // user vault - initialized on first deposit, owned by escrow_profile PDA
    #[account(
        init_if_needed,
        payer = signer,
        associated_token::mint = mint,
        associated_token::authority = escrow_profile,
    )]
    pub escrow_user_vault: Account<'info, TokenAccount>,
    
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
}

impl <'info> Deposit <'info> {
    pub fn deposit(&mut self, amount: u64, bumps: &DepositBumps) -> Result<()> {
        require!(amount > 0, EscrowError::InvalidAmount);

        // Initialize all fields of escrow_profile (handles init_if_needed)
        let escrow_profile = &mut self.escrow_profile;
        escrow_profile.owner = self.signer.key();
        escrow_profile.bump = bumps.escrow_profile;
        
        // calculate the nonce
        let new_swipes = amount.checked_div(self.escrow_config.swipe_price).unwrap() as u64;
escrow_profile.nonce = escrow_profile.nonce.checked_add(new_swipes).unwrap();

        // cpi to transfer the funds from the user ata to vault
        let cpi_context = CpiContext::new(
            self.token_program.to_account_info(),
            Transfer {
                from: self.user_ata.to_account_info(),
                to: self.escrow_user_vault.to_account_info(),
                authority: self.signer.to_account_info(),
            },
        );

        transfer(cpi_context, amount)
    }


}
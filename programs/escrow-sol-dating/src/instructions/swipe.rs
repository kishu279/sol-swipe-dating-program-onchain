use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{Transfer, Token, Mint, transfer, TokenAccount},
};

use crate::state::EscrowProfile;
use crate::error::EscrowError;
use crate::state::EscrowConfig;

#[derive(Accounts)]
pub struct Swipe<'info> {
    #[account(mut)]
    /// CHECK: depositor pubkey (used only for PDA derivation)
    pub depositor: UncheckedAccount<'info>,

    pub mint: Account<'info, Mint>,

    // profile 
    #[account(
        mut,
        seeds = [b"escrow-profile", depositor.key().as_ref()],
        bump = escrow_profile.bump,
    )]
    pub escrow_profile:Account<'info, EscrowProfile>,

    // vault
    #[account(
        mut,
        associated_token::mint = mint,  
        associated_token::authority = escrow_profile,
    )]
    pub escrow_user_vault:Account<'info, TokenAccount>,

    // escrow config
    #[account(
        mut,
        seeds = [b"escrow-config", escrow_config.authority.as_ref()],
        bump = escrow_config.bump,
    )]
    pub escrow_config:Account<'info, EscrowConfig>,
    
    // treasury 
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = escrow_config.authority,
    )]
    pub treasury:Account<'info, TokenAccount>,

    // system program
    pub system_program: Program<'info, System>,
    // token program
    pub token_program: Program<'info, Token>,
    // associated token program
    pub associated_token_program: Program<'info, AssociatedToken>,
}

impl <'info> Swipe<'info> {
    pub fn swipe(&mut self) -> Result<()> {
        // each swipe will reduce the nonce by one
        let escrow_profile = &mut self.escrow_profile;

        require!(escrow_profile.nonce > 0, EscrowError::NonceNotSufficient);
        escrow_profile.nonce -= 1;

        let binding = self.depositor.key();
        let seeds = &[b"escrow-profile", binding.as_ref(),
           &[escrow_profile.bump],
        ];
        let signer = &[&seeds[..]];
    
        // transfer the funds from the depositor vault to treasury
        // ...
        let cpi_context = CpiContext::new_with_signer(
            self.token_program.to_account_info(),
            Transfer {
                from: self.escrow_user_vault.to_account_info(),
                to: self.treasury.to_account_info(),
                authority: self.escrow_profile.to_account_info(),
            },
            signer,
        );
        transfer(cpi_context, self.escrow_config.swipe_price)?; // transfer sucess

        // emit event about the funds released 
        // ...


        Ok(())
    }
}   
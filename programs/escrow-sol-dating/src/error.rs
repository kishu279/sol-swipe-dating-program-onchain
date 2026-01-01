use anchor_lang::prelude::*;

#[error_code]
pub enum EscrowError {
    #[msg("Invalid Amount to the Escrow Wallet")]
    InvalidAmount,
    #[msg("Invalid Swiper")]
    InvalidSwiper,
    #[msg("Nonce Not Sufficient")]
    NonceNotSufficient,

}
import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { EscrowSolDating } from "../target/types/escrow_sol_dating";
import * as spl from "@solana/spl-token";
import * as web3 from "@solana/web3.js";

describe("escrow-sol-dating", () => {
  // Configure the client to use the local cluster.

  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.escrowSolDating as Program<EscrowSolDating>;

  let mint: anchor.web3.PublicKey;
  let user_ata: anchor.web3.PublicKey;
  let escrow_user_vault: anchor.web3.PublicKey;
  let escrow_config: anchor.web3.PublicKey;
  let escrow_profile: anchor.web3.PublicKey;
  let amount = new anchor.BN(5_000_000); // 5 wsol
  let swipe_price = new anchor.BN(500_000); // 0.0005 -> 0.5 wsol means 10 swipe

  let depositor1 = provider.wallet; // Use provider wallet instead of generating new keypair
  // let depositor2 = anchor.web3.Keypair.generate()

  let depositorAta1: anchor.web3.PublicKey;
  // let depositorAta2: anchor.web3.PublicKey;

  before(async () => {
    // Use getOrCreateAssociatedTokenAccount instead
    const ata = await spl.getOrCreateAssociatedTokenAccount(
      provider.connection,
      provider.wallet.payer,
      spl.NATIVE_MINT,
      provider.wallet.publicKey
    );
    depositorAta1 = ata.address;

    // Wrap SOL
    const wrapTx = new anchor.web3.Transaction().add(
      anchor.web3.SystemProgram.transfer({
        fromPubkey: provider.wallet.publicKey,
        toPubkey: depositorAta1,
        lamports: amount.toNumber(),
      }),
      spl.createSyncNativeInstruction(depositorAta1)
    );
    await provider.sendAndConfirm(wrapTx);
  });

  it("Is initialized!", async () => {
    // Derive the escrow config PDA first
    const [escrowConfigPda, escrowConfigBump] =
      anchor.web3.PublicKey.findProgramAddressSync(
        [Buffer.from("escrow-config"), provider.wallet.publicKey.toBuffer()],
        program.programId
      );
    escrow_config = escrowConfigPda; // store on the global state

    console.log("Escrow Config PDA:", escrowConfigPda.toBase58());

    // ALREADY INITIALIZED
    // Call init instruction with proper accounts
    // const tx = await program.methods
    //   .init(swipe_price)
    //   .accountsPartial({
    //     signer: provider.wallet.publicKey,
    //     escrowConfig: escrowConfigPda,
    //     systemProgram: anchor.web3.SystemProgram.programId,
    //   })
    //   .rpc();

    // console.log("Init transaction signature:", tx);

    // Fetch and verify the escrow config
    const escrowAccount = await program.account.escrowConfig.fetch(
      escrowConfigPda
    );

    console.log("Escrow Config Account:", {
      authority: escrowAccount.authority.toBase58(),
      isLocked: escrowAccount.isLocked,
      bump: escrowAccount.bump,
      swipe_price: escrowAccount.swipePrice.toNumber(),
    });
  });

  it("Create a profile", async () => {
    // derive the escrow profile pda
    // call create profile instruction
    // fetch and verify the escrow profile

    const [escrow_profile_pda, escrow_profile_bump] =
      await anchor.web3.PublicKey.findProgramAddressSync(
        [Buffer.from("escrow-profile"), depositor1.publicKey.toBuffer()],
        program.programId
      );
    escrow_profile = escrow_profile_pda;

    // Derive the vault as an ATA with escrow_profile as authority
    const escrow_user_vault_pda = await spl.getAssociatedTokenAddress(
      spl.NATIVE_MINT,
      escrow_profile_pda,
      true // allowOwnerOffCurve: true because escrow_profile is a PDA
    );
    escrow_user_vault = escrow_user_vault_pda;

    console.log("Escrow Profile PDA:", escrow_profile_pda.toBase58());
    // derivation succesfully

    const tx = await program.methods
      .deposit(amount)
      .accountsPartial({
        signer: depositor1.publicKey,
        escrowConfig: escrow_config,
        userAta: depositorAta1,
        escrowUserVault: escrow_user_vault,
        escrowProfile: escrow_profile_pda,
        mint: spl.NATIVE_MINT,
        systemProgram: anchor.web3.SystemProgram.programId,
        associatedTokenProgram: spl.ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: spl.TOKEN_PROGRAM_ID,
      })
      .signers([])
      .rpc();

    console.log("Deposit transaction signature:", tx);

    // Fetch and verify the escrow profile
    const escrowProfileAccount = await program.account.escrowProfile.fetch(
      escrow_profile_pda
    );

    console.log("Escrow Profile Account:", {
      nonce: escrowProfileAccount.nonce.abs().toNumber(),
      bump: escrowProfileAccount.bump,
    });
  });

  it("Swipe", async () => {
    const treasuryAta = await spl.getOrCreateAssociatedTokenAccount(
      provider.connection,
      provider.wallet.payer,
      spl.NATIVE_MINT,
      provider.wallet.publicKey
    );

    // Swipe 8 times
    const swipePromises = Array.from({ length: 8 }, (_, i) =>
      program.methods
        .swipe()
        .accountsPartial({
          depositor: depositor1.publicKey,
          escrowConfig: escrow_config,
          escrowProfile: escrow_profile,
          treasury: treasuryAta.address,
          escrowUserVault: escrow_user_vault,
          mint: spl.NATIVE_MINT,
          systemProgram: anchor.web3.SystemProgram.programId,
          associatedTokenProgram: spl.ASSOCIATED_TOKEN_PROGRAM_ID,
          tokenProgram: spl.TOKEN_PROGRAM_ID,
        })
        .signers([provider.wallet.payer])
        .rpc()
        .then((tx) => console.log(`Swipe ${i + 1} tx:`, tx))
    );

    await Promise.all(swipePromises);

    const depositorAccount = await program.account.escrowProfile.fetch(
      escrow_profile
    );
    console.log("Depositor Account:", {
      nonce: depositorAccount.nonce.abs().toNumber(),
      bump: depositorAccount.bump,
    });

    const treasuryAccount = await spl.getAssociatedTokenAddress(
      spl.NATIVE_MINT,
      provider.wallet.publicKey
    );
    console.log("Treasury Account:", treasuryAccount.toBase58());

    const treasuryAccountInfo = await provider.connection.getAccountInfo(
      treasuryAccount
    );
    console.log(
      "Treasury Account Info:",
      treasuryAccountInfo.lamports / web3.LAMPORTS_PER_SOL
    );

    console.log("✅ - Step 4: Swiped 8 times");
  });
});

// CONVER THE NATIVE SOL TO WSOL
async function wSol(
  connection: anchor.web3.Connection,
  wallet: anchor.web3.Keypair,
  amount: anchor.BN
): Promise<anchor.web3.PublicKey> {
  const ata = await spl.getAssociatedTokenAddress(
    spl.NATIVE_MINT,
    wallet.publicKey
  );

  const ataInfo = await connection.getAccountInfo(ata);
  const instructions = [];

  if (!ataInfo) {
    instructions.push(
      spl.createAssociatedTokenAccountInstruction(
        wallet.publicKey,
        ata,
        wallet.publicKey,
        spl.NATIVE_MINT
      )
    );
  }

  instructions.push(
    anchor.web3.SystemProgram.transfer({
      fromPubkey: wallet.publicKey,
      toPubkey: ata,
      lamports: amount.toNumber(),
    }),
    spl.createSyncNativeInstruction(ata)
  );

  const wrapTransaction = new anchor.web3.Transaction().add(...instructions);
  await web3.sendAndConfirmTransaction(connection, wrapTransaction, [wallet]);

  console.log("✅ - Step 2: SOL wrapped");
  return ata;
}

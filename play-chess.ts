// play-chess.ts
import * as anchor from "@coral-xyz/anchor";
import { Program, AnchorProvider } from "@coral-xyz/anchor";
import { SolanaChess } from "./target/types/solana_chess";
import { PublicKey, Keypair, SystemProgram } from "@solana/web3.js";
import fs from "fs";
import readlineSync from "readline-sync";

const player1 = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(fs.readFileSync(process.env.HOME + "/player1.json", "utf8")))
);
const player2 = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(fs.readFileSync(process.env.HOME + "/player2.json", "utf8")))
);

const connection = new anchor.web3.Connection("https://api.devnet.solana.com", "confirmed");

const provider1 = new AnchorProvider(connection, new anchor.Wallet(player1), { commitment: "confirmed" });
const provider2 = new AnchorProvider(connection, new anchor.Wallet(player2), { commitment: "confirmed" });

anchor.setProvider(provider1);
const program = anchor.workspace.SolanaChess as Program<SolanaChess>;

async function main() {
  const [gamePda] = PublicKey.findProgramAddressSync(
    [Buffer.from("game"), player1.publicKey.toBuffer(), player2.publicKey.toBuffer()],
    program.programId
  );

  console.log("Game PDA:", gamePda.toBase58());

  // Create game if not exists
  try {
    await program.methods
      .createGame(player2.publicKey)
      .accountsStrict({
        game: gamePda,
        player1: player1.publicKey,
        player2: player2.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .signers([player1])
      .rpc();
    console.log("Game created!");
  } catch (err: any) {
    if (err.message.includes("already in use")) {
      console.log("Game already exists, proceeding...");
    } else {
      throw err;
    }
  }

  const printBoard = async () => {
    const game = await program.account.gameState.fetch(gamePda);
    const pieces = " .PRNBQK..prnbqk"; // 0=.,1=P,2=R,3=N,4=B,5=Q,6=K,9=p,10=r,11=n,12=b,13=q,14=k
    let boardStr = "\n  a b c d e f g h\n";
    for (let row = 7; row >= 0; row--) {
      boardStr += `${row + 1} `;
      for (let col = 0; col < 8; col++) {
        const p = game.board[row * 8 + col];
        boardStr += pieces.charAt(p) + " ";
      }
      boardStr += `${row + 1}\n`;
    }
    boardStr += "  a b c d e f g h\n";

    let status = "Active";
    if (game.status.draw !== undefined) status = "Draw";
    else if (game.status.whiteWins !== undefined) status = "White Wins!";
    else if (game.status.blackWins !== undefined) status = "Black Wins!";

    boardStr += `Turn: ${game.turn === 0 ? "White (Player1)" : "Black (Player2)"} | Status: ${status}\n`;
    console.log(boardStr);
  };

  await printBoard();

  // Example moves (will be executed if valid)
  const exampleMoves = [
    { from: 12, to: 28 }, // e2-e4
    { from: 52, to: 36 }, // e7-e5
    { from: 1, to: 18 },  // b1-c3
    { from: 57, to: 42 }, // b8-c6
  ];

  for (let i = 0; i < exampleMoves.length; i++) {
    const { from, to } = exampleMoves[i];
    const isWhite = i % 2 === 0;
    const currentProvider = isWhite ? provider1 : provider2;
    const currentSigner = isWhite ? player1 : player2;
    const prog = new Program<SolanaChess>(program.idl, currentProvider);

    const fromAlg = `${String.fromCharCode(97 + (from % 8))}${Math.floor(from / 8) + 1}`;
    const toAlg = `${String.fromCharCode(97 + (to % 8))}${Math.floor(to / 8) + 1}`;
    console.log(`Example Move ${i + 1} (${isWhite ? "White" : "Black"}): ${fromAlg}-${toAlg}`);

    try {
      await prog.methods
        .makeMove(from, to)  // u8 as number
        .accountsStrict({
          game: gamePda,
          player: currentSigner.publicKey,
        })
        .signers([currentSigner])
        .rpc();
      console.log("Accepted!");
    } catch (err: any) {
      console.log("Rejected:", err.message);
    }

    await printBoard();
  }

  // Interactive mode
  console.log("\nEntering interactive mode. Enter moves in algebraic notation (e.g., e2e4). Type 'quit' to exit.");
  let turn = (await program.account.gameState.fetch(gamePda)).turn;
  while (true) {
    const input = readlineSync.question(`Player ${turn === 0 ? 1 : 2} move: `).trim();
    if (input === "quit") break;

    try {
      const fromFile = input.charCodeAt(0) - "a".charCodeAt(0);
      const fromRank = parseInt(input[1]) - 1;
      const toFile = input.charCodeAt(2) - "a".charCodeAt(0);
      const toRank = parseInt(input[3]) - 1;
      const from = fromRank * 8 + fromFile;
      const to = toRank * 8 + toFile;

      const isWhite = turn === 0;
      const currentProvider = isWhite ? provider1 : provider2;
      const currentSigner = isWhite ? player1 : player2;
      const prog = new Program<SolanaChess>(program.idl, currentProvider);

      await prog.methods
        .makeMove(from, to)
        .accountsStrict({
          game: gamePda,
          player: currentSigner.publicKey,
        })
        .signers([currentSigner])
        .rpc();
      console.log("Accepted!");
      turn = 1 - turn;
    } catch (err: any) {
      console.log("Invalid or illegal move:", err.message);
    }

    await printBoard();
  }
}

main().catch(console.error);
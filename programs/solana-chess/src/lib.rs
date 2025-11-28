use anchor_lang::prelude::*;

declare_id!("3fKySnLXxHZBsMk1TCjCpaJ3TXgHcCqR6PrYYZtgzxcS");

#[program]
pub mod solana_chess {
    use super::*;

    pub fn create_game(ctx: Context<CreateGame>, opponent: Pubkey) -> Result<()> {
        let game = &mut ctx.accounts.game;
        game.player1 = ctx.accounts.player1.key();
        game.player2 = opponent;
        game.turn = 0; // 0 = white (player1), 1 = black (player2)
        game.board = initial_board();
        game.status = GameStatus::Active;
        Ok(())
    }

    pub fn make_move(ctx: Context<MakeMove>, from: u8, to: u8) -> Result<()> {
        let game = &mut ctx.accounts.game;

        require!(game.status == GameStatus::Active, ErrorCode::GameOver);
        require!(
            (game.turn == 0 && game.player1 == ctx.accounts.player.key()) ||
            (game.turn == 1 && game.player2 == ctx.accounts.player.key()),
            ErrorCode::NotYourTurn
        );

        // Very simple validation: piece exists at "from" and square is different
        require!(game.board[from as usize] != 0, ErrorCode::NoPiece);
        require!(from != to, ErrorCode::SameSquare);

        // For this simple version: allow any move if it's your turn and a piece exists
        // (We'll upgrade validation later)
        game.board[to as usize] = game.board[from as usize];
        game.board[from as usize] = 0;
        game.turn = 1 - game.turn;

        // Emit an event so clients can react immediately (and for easier UI updates)
        emit!(MoveMade { from, to, player: ctx.accounts.player.key() });

        Ok(())
    }
}

fn initial_board() -> [u8; 64] {
    let mut board = [0u8; 64];
    // 1=W_PAWN, 2=W_ROOK, 3=W_KNIGHT, 4=W_BISHOP, 5=W_QUEEN, 6=W_KING
    // Add 8 for black pieces
    let back = [2,3,4,5,6,4,3,2];
    for i in 0..8 {
        board[i] = back[i];           // White back row
        board[i+8] = 1;               // White pawns
        board[i+48] = 1+8;            // Black pawns
        board[i+56] = back[i]+8;      // Black back row
    }
    board
}

#[derive(Accounts)]
pub struct CreateGame<'info> {
    #[account(
        init,
        payer = player1,
        space = 8 + 64 + 32 + 32 + 1 + 8 + 1,
        seeds = [b"game", player1.key().as_ref(), player2.key().as_ref()],
        bump
    )]
    pub game: Account<'info, GameState>,
    #[account(mut)]
    pub player1: Signer<'info>,
    pub player2: SystemAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct MakeMove<'info> {
    #[account(mut)]
    pub game: Account<'info, GameState>,
    pub player: Signer<'info>,
}

#[account]
pub struct GameState {
    pub player1: Pubkey,
    pub player2: Pubkey,
    pub board: [u8; 64],
    pub turn: u8,
    pub status: GameStatus,
}

#[derive(AnchorSerialize, AnchorDeserialize, PartialEq, Eq, Clone, Copy)]
pub enum GameStatus { Active, Draw, WhiteWins, BlackWins }

// Event emitted when a move is made (clients can listen and update UI optimistically)
#[event]
pub struct MoveMade {
    pub from: u8,
    pub to: u8,
    pub player: Pubkey,
}

#[error_code]
pub enum ErrorCode {
    #[msg("Game is already over")]
    GameOver,
    #[msg("Not your turn")]
    NotYourTurn,
    #[msg("No piece on source square")]
    NoPiece,
    #[msg("Cannot move to the same square")]
    SameSquare,
}
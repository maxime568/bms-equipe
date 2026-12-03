-- CreateTable
CREATE TABLE "GuessRound" (
    "week" INTEGER NOT NULL,
    "starId" TEXT NOT NULL,
    "options" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuessRound_pkey" PRIMARY KEY ("week")
);

-- CreateTable
CREATE TABLE "Guess" (
    "week" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "pickId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Guess_pkey" PRIMARY KEY ("week","userId")
);

CREATE TABLE "BridgeGame" (
  "id" TEXT NOT NULL,
  "mode" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'WAITING',
  "playerOneId" TEXT NOT NULL,
  "playerTwoId" TEXT,
  "playerOneWord" TEXT,
  "playerTwoWord" TEXT,
  "playerOneChain" JSONB NOT NULL DEFAULT '[]',
  "playerTwoChain" JSONB NOT NULL DEFAULT '[]',
  "threshold" DOUBLE PRECISION NOT NULL,
  "model" TEXT NOT NULL,
  "modelVersion" INTEGER NOT NULL DEFAULT 1,
  "judgeModel" TEXT NOT NULL,
  "judgeVersion" INTEGER NOT NULL DEFAULT 1,
  "stateVersion" INTEGER NOT NULL DEFAULT 0,
  "playerOneVersion" INTEGER NOT NULL DEFAULT 0,
  "playerTwoVersion" INTEGER NOT NULL DEFAULT 0,
  "selectionDeadline" TIMESTAMP(3),
  "startedAt" TIMESTAMP(3),
  "deadline" TIMESTAMP(3),
  "endedAt" TIMESTAMP(3),
  "winnerUserId" TEXT,
  "endReason" TEXT,
  "playerOneHeartbeat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "playerTwoHeartbeat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BridgeGame_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "BridgeGame_playerOneId_status_idx" ON "BridgeGame"("playerOneId", "status");
CREATE INDEX "BridgeGame_playerTwoId_status_idx" ON "BridgeGame"("playerTwoId", "status");
CREATE TABLE "BridgeEmbedding" (
  "word" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "dimensions" INTEGER NOT NULL,
  "version" INTEGER NOT NULL,
  "vector" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BridgeEmbedding_pkey" PRIMARY KEY ("word", "model", "dimensions", "version")
);
CREATE TABLE "BridgeEdgeJudgment" (
  "firstWord" TEXT NOT NULL,
  "secondWord" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "accepted" BOOLEAN NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BridgeEdgeJudgment_pkey" PRIMARY KEY ("firstWord", "secondWord", "model", "version")
);
ALTER TYPE "GameType" ADD VALUE IF NOT EXISTS 'BRIDGE';
ALTER TABLE "DuelInvite" ADD COLUMN "bridgeGameId" TEXT;
CREATE UNIQUE INDEX "DuelInvite_bridgeGameId_key" ON "DuelInvite"("bridgeGameId");
ALTER TABLE "DuelInvite" ADD CONSTRAINT "DuelInvite_bridgeGameId_fkey" FOREIGN KEY ("bridgeGameId") REFERENCES "BridgeGame"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BridgeGame" ADD CONSTRAINT "BridgeGame_playerOneId_fkey" FOREIGN KEY ("playerOneId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BridgeGame" ADD CONSTRAINT "BridgeGame_playerTwoId_fkey" FOREIGN KEY ("playerTwoId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

/*
  Warnings:

  - A unique constraint covering the columns `[visitorTokenHash]` on the table `Conversation` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[widgetKey]` on the table `Organization` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "ConversationMode" AS ENUM ('AI', 'HUMAN_REQUESTED', 'HUMAN');

-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "mode" "ConversationMode" NOT NULL DEFAULT 'AI',
ADD COLUMN     "visitorTokenHash" TEXT;

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "allowedDomains" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "widgetEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "widgetGreeting" TEXT,
ADD COLUMN     "widgetKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_visitorTokenHash_key" ON "Conversation"("visitorTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "Organization_widgetKey_key" ON "Organization"("widgetKey");

-- CreateEnum
CREATE TYPE "OrderProviderType" AS ENUM ('LOCAL', 'SHOPIFY');

-- CreateTable
CREATE TABLE "OrderIntegration" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "provider" "OrderProviderType" NOT NULL DEFAULT 'LOCAL',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "shopDomain" TEXT,
    "tokenEnc" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderIntegration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocalOrder" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "cancelled" BOOLEAN NOT NULL DEFAULT false,
    "paymentStatus" TEXT NOT NULL DEFAULT 'paid',
    "fulfillment" TEXT NOT NULL DEFAULT 'unfulfilled',
    "trackingNumber" TEXT,
    "carrier" TEXT,
    "trackingUrl" TEXT,
    "total" TEXT,
    "currency" TEXT,
    "items" JSONB NOT NULL DEFAULT '[]',
    "placedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LocalOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrderIntegration_orgId_key" ON "OrderIntegration"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "LocalOrder_orgId_orderNumber_key" ON "LocalOrder"("orgId", "orderNumber");

-- AddForeignKey
ALTER TABLE "OrderIntegration" ADD CONSTRAINT "OrderIntegration_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocalOrder" ADD CONSTRAINT "LocalOrder_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

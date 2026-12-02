-- AlterTable
ALTER TABLE "User" ADD COLUMN     "signOutOnLeave" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sessionTimeoutMinutes" INTEGER NOT NULL DEFAULT 15;

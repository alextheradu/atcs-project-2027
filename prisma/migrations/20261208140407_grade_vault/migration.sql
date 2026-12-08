-- AlterTable
ALTER TABLE "Appeal" ADD COLUMN     "reportedAverageEnc" TEXT,
ADD COLUMN     "reportedGradeEnc" TEXT;

-- AlterTable
ALTER TABLE "PlanEntry" ADD COLUMN     "gradeEnc" TEXT;

-- AlterTable
ALTER TABLE "StudentProfile" ADD COLUMN     "eighthMathGradeEnc" TEXT,
ADD COLUMN     "englishGradeEnc" TEXT,
ADD COLUMN     "historyGradeEnc" TEXT,
ADD COLUMN     "scienceGradeEnc" TEXT;

-- CreateTable
CREATE TABLE "GradeKey" (
    "userId" TEXT NOT NULL,
    "sealed" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GradeKey_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "GradeKey" ADD CONSTRAINT "GradeKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

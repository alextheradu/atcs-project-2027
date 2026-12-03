-- A class taken off the usual path: over the summer, outside school, or another case the student explains
-- to their counselor. Self-reported, like everything else on a plan.
CREATE TYPE "SpecialCase" AS ENUM ('SUMMER', 'OUTSIDE', 'OTHER');

ALTER TABLE "PlanEntry" ADD COLUMN "specialCase" "SpecialCase";

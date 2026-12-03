-- When a class's requirements change, students already partway through keep the earlier ones. The class stays
-- one row: the earlier rule sits beside the current one, with the last graduating class it still applies to.
ALTER TABLE "Course" ADD COLUMN "priorRules" JSONB;
ALTER TABLE "Course" ADD COLUMN "priorRulesThroughGradYear" INTEGER;

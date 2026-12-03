-- Computer science grade levels given by the owner on 2026-12-03: Honors for any grade (9th by placement),
-- AP for 10th to 12th, Advanced Topics for 11th and 12th. Only rows still holding the seeded values change,
-- so staff edits made in the catalog admin or the rule builder are kept.

UPDATE "Course" SET "gradesOffered" = ARRAY[9, 10, 11, 12]
WHERE "slug" = 'honors-computer-science' AND "gradesOffered" = ARRAY[10, 11, 12];

UPDATE "Course" SET "gradesOffered" = ARRAY[10, 11, 12]
WHERE "slug" = 'ap-computer-science-a' AND "gradesOffered" = ARRAY[11, 12];

UPDATE "Course" SET "gradesOffered" = ARRAY[11, 12]
WHERE "slug" = 'advanced-topics-in-computer-science-honors' AND "gradesOffered" = ARRAY[12];

UPDATE "Course"
SET "rules" = '{"type": "all", "rules": [{"type": "any", "rules": [{"type": "gradeLevel", "in": [10, 11, 12]}, {"type": "manual", "label": "9th grade is by placement. Ask the computer science teacher or supervisor"}]}, {"type": "any", "rules": [{"type": "all", "rules": [{"type": "any", "rules": [{"type": "completed", "courses": ["honors-algebra-ii-with-trigonometry", "algebra-ii-with-trigonometry-enhanced"]}, {"type": "coreq", "courses": ["honors-algebra-ii-with-trigonometry", "algebra-ii-with-trigonometry-enhanced"]}]}, {"type": "manual", "label": "A high level of interest in programming"}]}, {"type": "any", "rules": [{"type": "completed", "courses": ["introduction-to-computer-science-and-app-development"]}, {"type": "coreq", "courses": ["introduction-to-computer-science-and-app-development"]}]}]}, {"type": "manual", "label": "Recommendation of teacher and supervisor"}]}'::jsonb
WHERE "slug" = 'honors-computer-science'
  AND "rules" = '{"type": "all", "rules": [{"type": "any", "rules": [{"type": "all", "rules": [{"type": "any", "rules": [{"type": "completed", "courses": ["honors-algebra-ii-with-trigonometry", "algebra-ii-with-trigonometry-enhanced"]}, {"type": "coreq", "courses": ["honors-algebra-ii-with-trigonometry", "algebra-ii-with-trigonometry-enhanced"]}]}, {"type": "manual", "label": "A high level of interest in programming"}]}, {"type": "any", "rules": [{"type": "completed", "courses": ["introduction-to-computer-science-and-app-development"]}, {"type": "coreq", "courses": ["introduction-to-computer-science-and-app-development"]}]}]}, {"type": "manual", "label": "Recommendation of teacher and supervisor"}]}'::jsonb;

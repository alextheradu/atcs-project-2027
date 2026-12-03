-- Students who took Algebra I in 7th grade take Geometry in 8th.
ALTER TYPE "EighthMath" ADD VALUE IF NOT EXISTS 'GEOMETRY' BEFORE 'UNSURE';

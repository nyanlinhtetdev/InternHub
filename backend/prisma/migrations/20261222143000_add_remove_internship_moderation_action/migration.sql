-- Additive Person 5 migration: admin internship removal moderation action.
-- Preserves all existing ModerationActionType values and records.

ALTER TYPE "ModerationActionType" ADD VALUE IF NOT EXISTS 'REMOVE_INTERNSHIP';

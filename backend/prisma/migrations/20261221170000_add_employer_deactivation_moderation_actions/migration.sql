-- Additive Person 5 migration: employer deactivation/reactivation moderation actions.
-- Preserves all existing ModerationActionType values and records.

ALTER TYPE "ModerationActionType" ADD VALUE IF NOT EXISTS 'DEACTIVATE_EMPLOYER';
ALTER TYPE "ModerationActionType" ADD VALUE IF NOT EXISTS 'REACTIVATE_EMPLOYER';

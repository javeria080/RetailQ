-- AlterTable: add directional in_count, out_count, and line_config to videos (nullable additive)
ALTER TABLE `videos`
  ADD COLUMN `in_count` INTEGER NULL,
  ADD COLUMN `out_count` INTEGER NULL,
  ADD COLUMN `line_config` JSON NULL;

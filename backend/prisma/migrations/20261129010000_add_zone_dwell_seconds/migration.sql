-- AlterTable: add avg_dwell_seconds to heatmap_analytics (nullable additive)
ALTER TABLE `heatmap_analytics`
  ADD COLUMN `avg_dwell_seconds` DOUBLE NULL;

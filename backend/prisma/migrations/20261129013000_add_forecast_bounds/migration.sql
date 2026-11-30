ALTER TABLE `forecasts`
  ADD COLUMN `lower_bound` DECIMAL(14, 2) NULL,
  ADD COLUMN `upper_bound` DECIMAL(14, 2) NULL;

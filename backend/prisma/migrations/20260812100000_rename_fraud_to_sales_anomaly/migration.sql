-- ==========================================================
-- RETAILQ - Rename fraud_alerts -> sales_anomalies
-- Reframes sales-anomaly detection away from "fraud" language: an
-- elevated score means "this transaction looks statistically
-- unusual," not a confirmed fraud finding. Renames the table,
-- columns, and enum to match; a pure rename, no data semantics
-- change, so existing rows (if any) are preserved via RENAME TABLE.
-- ==========================================================

RENAME TABLE `fraud_alerts` TO `sales_anomalies`;

ALTER TABLE `sales_anomalies`
    CHANGE COLUMN `risk_score` `anomaly_score` DECIMAL(5, 2) NOT NULL,
    CHANGE COLUMN `risk_level` `severity` ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') NOT NULL;

DROP INDEX `fraud_alerts_risk_level_idx` ON `sales_anomalies`;
CREATE INDEX `sales_anomalies_severity_idx` ON `sales_anomalies`(`severity`);

DROP INDEX `fraud_alerts_is_reviewed_idx` ON `sales_anomalies`;
CREATE INDEX `sales_anomalies_is_reviewed_idx` ON `sales_anomalies`(`is_reviewed`);

ALTER TABLE `sales_anomalies`
    RENAME INDEX `fraud_alerts_sale_id_key` TO `sales_anomalies_sale_id_key`;

ALTER TABLE `sales_anomalies`
    DROP FOREIGN KEY `fraud_alerts_sale_id_fkey`;
ALTER TABLE `sales_anomalies`
    ADD CONSTRAINT `sales_anomalies_sale_id_fkey` FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `sales_anomalies`
    DROP FOREIGN KEY `fraud_alerts_reviewed_by_id_fkey`;
ALTER TABLE `sales_anomalies`
    ADD CONSTRAINT `sales_anomalies_reviewed_by_id_fkey` FOREIGN KEY (`reviewed_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

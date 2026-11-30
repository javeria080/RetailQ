-- ==========================================================
-- RETAILQ - Add the `audit-logs:read` permission (Audit Log viewer)
-- Data-only migration (no schema change). Guarantees databases that
-- were seeded before the audit-log viewer existed get the new
-- permission, granted to ADMIN only, without having to re-run the
-- seeder. Idempotent: INSERT IGNORE skips rows that already exist
-- (the seeder upserts the same permission, so either order works).
-- ==========================================================

INSERT IGNORE INTO `permissions` (`id`, `code`, `description`)
VALUES (UUID(), 'audit-logs:read', 'View audit logs');

INSERT IGNORE INTO `role_permissions` (`id`, `role_id`, `permission_id`)
SELECT UUID(), r.`id`, p.`id`
FROM `roles` r
JOIN `permissions` p ON p.`code` = 'audit-logs:read'
WHERE r.`name` = 'ADMIN';

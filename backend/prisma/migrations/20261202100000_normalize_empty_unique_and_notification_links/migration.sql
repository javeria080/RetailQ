-- RETAILQ: Normalize existing empty-string optional fields to NULL on unique/nullable columns
-- and add nullable link / actor_name columns to notifications.

ALTER TABLE `notifications`
  ADD COLUMN `link` VARCHAR(255) NULL,
  ADD COLUMN `actor_name` VARCHAR(150) NULL;

UPDATE `products` SET `barcode` = NULL WHERE `barcode` IS NOT NULL AND TRIM(`barcode`) = '';
UPDATE `products` SET `description` = NULL WHERE `description` IS NOT NULL AND TRIM(`description`) = '';
UPDATE `products` SET `image_url` = NULL WHERE `image_url` IS NOT NULL AND TRIM(`image_url`) = '';

UPDATE `customers` SET `email` = NULL WHERE `email` IS NOT NULL AND TRIM(`email`) = '';
UPDATE `customers` SET `phone` = NULL WHERE `phone` IS NOT NULL AND TRIM(`phone`) = '';
UPDATE `customers` SET `address` = NULL WHERE `address` IS NOT NULL AND TRIM(`address`) = '';

UPDATE `suppliers` SET `email` = NULL WHERE `email` IS NOT NULL AND TRIM(`email`) = '';
UPDATE `suppliers` SET `phone` = NULL WHERE `phone` IS NOT NULL AND TRIM(`phone`) = '';
UPDATE `suppliers` SET `contact_person` = NULL WHERE `contact_person` IS NOT NULL AND TRIM(`contact_person`) = '';
UPDATE `suppliers` SET `address` = NULL WHERE `address` IS NOT NULL AND TRIM(`address`) = '';

UPDATE `categories` SET `description` = NULL WHERE `description` IS NOT NULL AND TRIM(`description`) = '';
UPDATE `users` SET `phone` = NULL WHERE `phone` IS NOT NULL AND TRIM(`phone`) = '';
UPDATE `reports` SET `file_url` = NULL WHERE `file_url` IS NOT NULL AND TRIM(`file_url`) = '';
UPDATE `sales` SET `notes` = NULL WHERE `notes` IS NOT NULL AND TRIM(`notes`) = '';

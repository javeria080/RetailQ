-- CreateTable
CREATE TABLE `inventory_movements` (
    `id` VARCHAR(191) NOT NULL,
    `product_id` VARCHAR(191) NOT NULL,
    `type` ENUM('SALE', 'RESTOCK', 'VOID_RESTORE', 'REFUND_RESTORE', 'ADJUSTMENT', 'IMPORT_ROLLBACK') NOT NULL,
    `quantity_delta` INTEGER NOT NULL,
    `previous_quantity` INTEGER NOT NULL,
    `new_quantity` INTEGER NOT NULL,
    `reference_id` VARCHAR(191) NULL,
    `reason` VARCHAR(191) NULL,
    `created_by_id` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `inventory_movements_product_id_idx`(`product_id`),
    INDEX `inventory_movements_type_idx`(`type`),
    INDEX `inventory_movements_created_at_idx`(`created_at`),
    INDEX `inventory_movements_reference_id_idx`(`reference_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- AddForeignKey
ALTER TABLE `inventory_movements` ADD CONSTRAINT `inventory_movements_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

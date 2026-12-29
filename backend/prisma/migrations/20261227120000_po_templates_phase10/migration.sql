-- AlterTable: why a purchase order was raised without an RFQ
ALTER TABLE `purchase_orders` ADD COLUMN `direct_reason` VARCHAR(1000) NULL;

-- CreateTable
CREATE TABLE `po_templates` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `description` VARCHAR(300) NULL,
    `vendor_id` CHAR(36) NULL,
    `delivery_location` VARCHAR(300) NULL,
    `delivery_days` INTEGER NULL,
    `payment_terms` VARCHAR(1000) NULL,
    `other_terms` TEXT NULL,
    `tax_percent` DECIMAL(5, 2) NOT NULL,
    `charges` TEXT NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `po_templates_tenant_id_name_key`(`tenant_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `po_templates` ADD CONSTRAINT `po_templates_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

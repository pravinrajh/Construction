-- AlterTable
ALTER TABLE `indents` ADD COLUMN `procurement_at` DATETIME(3) NULL,
    ADD COLUMN `procurement_by_id` CHAR(36) NULL,
    ADD COLUMN `procurement_remarks` VARCHAR(2000) NULL,
    ADD COLUMN `procurement_status` ENUM('NONE', 'PENDING', 'ACCEPTED', 'SENT_BACK', 'REJECTED') NOT NULL DEFAULT 'NONE';

-- AlterTable
ALTER TABLE `approval_steps` MODIFY `stage` ENUM('PROJECT_MANAGER', 'PROJECT_HEAD', 'DIRECTOR', 'MD', 'PURCHASE_APPROVER') NOT NULL;

-- CreateTable
CREATE TABLE `rfqs` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `project_id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `due_date` DATE NOT NULL,
    `status` ENUM('DRAFT', 'ISSUED', 'AWARDED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `notes` VARCHAR(2000) NULL,
    `issued_at` DATETIME(3) NULL,
    `awarded_at` DATETIME(3) NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `rfqs_tenant_status_idx`(`tenant_id`, `status`),
    UNIQUE INDEX `rfqs_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `rfqs_tenant_id_code_key`(`tenant_id`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `rfq_lines` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `rfq_id` CHAR(36) NOT NULL,
    `sort_order` INTEGER NOT NULL,
    `indent_line_id` CHAR(36) NOT NULL,
    `indent_id` CHAR(36) NOT NULL,
    `boq_item_id` CHAR(36) NULL,
    `material_id` CHAR(36) NOT NULL,
    `description` VARCHAR(500) NOT NULL,
    `uom` VARCHAR(20) NOT NULL,
    `quantity` DECIMAL(14, 3) NOT NULL,
    `boq_rate` DECIMAL(14, 2) NOT NULL,
    `awarded_vendor_id` CHAR(36) NULL,
    `justification` VARCHAR(1000) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `rfq_lines_indent_line_idx`(`tenant_id`, `indent_line_id`),
    UNIQUE INDEX `rfq_lines_id_tenant_id_key`(`id`, `tenant_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `rfq_vendors` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `rfq_id` CHAR(36) NOT NULL,
    `vendor_id` CHAR(36) NOT NULL,
    `status` ENUM('INVITED', 'QUOTED', 'DECLINED') NOT NULL DEFAULT 'INVITED',
    `quote_ref` VARCHAR(100) NULL,
    `quote_date` DATE NULL,
    `freight` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `other_charges` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `delivery_days` INTEGER NULL,
    `payment_terms` VARCHAR(500) NULL,
    `validity_days` INTEGER NULL,
    `remarks` VARCHAR(1000) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `rfq_vendors_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `rfq_vendors_rfq_id_vendor_id_key`(`rfq_id`, `vendor_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `rfq_quotes` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `rfq_vendor_id` CHAR(36) NOT NULL,
    `rfq_line_id` CHAR(36) NOT NULL,
    `rate` DECIMAL(14, 2) NOT NULL,
    `tax_percent` DECIMAL(5, 2) NOT NULL,
    `amount` DECIMAL(16, 2) NOT NULL,
    `tax_amount` DECIMAL(16, 2) NOT NULL,
    `total` DECIMAL(16, 2) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `rfq_quotes_rfq_vendor_id_rfq_line_id_key`(`rfq_vendor_id`, `rfq_line_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `purchase_orders` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `project_id` CHAR(36) NOT NULL,
    `rfq_id` CHAR(36) NULL,
    `vendor_id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `revision` INTEGER NOT NULL DEFAULT 0,
    `status` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'RELEASED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `delivery_location` VARCHAR(300) NOT NULL,
    `delivery_date` DATE NOT NULL,
    `payment_terms` VARCHAR(1000) NULL,
    `other_terms` TEXT NULL,
    `freight` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `other_charges` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `subtotal` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `tax_amount` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `total` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `round` INTEGER NOT NULL DEFAULT 0,
    `rules_snapshot` VARCHAR(500) NULL,
    `revision_reason` VARCHAR(2000) NULL,
    `closing_remarks` VARCHAR(2000) NULL,
    `submitted_at` DATETIME(3) NULL,
    `approved_at` DATETIME(3) NULL,
    `released_at` DATETIME(3) NULL,
    `released_by_id` CHAR(36) NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `purchase_orders_status_idx`(`tenant_id`, `status`),
    INDEX `purchase_orders_project_idx`(`tenant_id`, `project_id`),
    UNIQUE INDEX `purchase_orders_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `purchase_orders_tenant_id_code_key`(`tenant_id`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `po_lines` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `po_id` CHAR(36) NOT NULL,
    `sort_order` INTEGER NOT NULL,
    `indent_line_id` CHAR(36) NOT NULL,
    `indent_id` CHAR(36) NOT NULL,
    `rfq_line_id` CHAR(36) NULL,
    `boq_item_id` CHAR(36) NULL,
    `material_id` CHAR(36) NOT NULL,
    `description` VARCHAR(500) NOT NULL,
    `uom` VARCHAR(20) NOT NULL,
    `quantity` DECIMAL(14, 3) NOT NULL,
    `rate` DECIMAL(14, 2) NOT NULL,
    `tax_percent` DECIMAL(5, 2) NOT NULL,
    `amount` DECIMAL(16, 2) NOT NULL,
    `tax_amount` DECIMAL(16, 2) NOT NULL,
    `total` DECIMAL(16, 2) NOT NULL,
    `boq_rate` DECIMAL(14, 2) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `po_lines_indent_line_idx`(`tenant_id`, `indent_line_id`),
    INDEX `po_lines_po_idx`(`tenant_id`, `po_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `po_revisions` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `po_id` CHAR(36) NOT NULL,
    `revision` INTEGER NOT NULL,
    `snapshot` LONGTEXT NOT NULL,
    `reason` VARCHAR(2000) NOT NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `po_revisions_po_id_revision_key`(`po_id`, `revision`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `indents_procurement_idx` ON `indents`(`tenant_id`, `procurement_status`);

-- CreateIndex
CREATE UNIQUE INDEX `indent_lines_id_tenant_id_key` ON `indent_lines`(`id`, `tenant_id`);

-- AddForeignKey
ALTER TABLE `rfqs` ADD CONSTRAINT `rfqs_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `rfqs` ADD CONSTRAINT `rfqs_project_id_tenant_id_fkey` FOREIGN KEY (`project_id`, `tenant_id`) REFERENCES `projects`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `rfqs` ADD CONSTRAINT `rfqs_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `rfq_lines` ADD CONSTRAINT `rfq_lines_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `rfq_lines` ADD CONSTRAINT `rfq_lines_rfq_id_tenant_id_fkey` FOREIGN KEY (`rfq_id`, `tenant_id`) REFERENCES `rfqs`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `rfq_lines` ADD CONSTRAINT `rfq_lines_indent_line_id_tenant_id_fkey` FOREIGN KEY (`indent_line_id`, `tenant_id`) REFERENCES `indent_lines`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `rfq_vendors` ADD CONSTRAINT `rfq_vendors_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `rfq_vendors` ADD CONSTRAINT `rfq_vendors_rfq_id_tenant_id_fkey` FOREIGN KEY (`rfq_id`, `tenant_id`) REFERENCES `rfqs`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `rfq_vendors` ADD CONSTRAINT `rfq_vendors_vendor_id_tenant_id_fkey` FOREIGN KEY (`vendor_id`, `tenant_id`) REFERENCES `vendors`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `rfq_quotes` ADD CONSTRAINT `rfq_quotes_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `rfq_quotes` ADD CONSTRAINT `rfq_quotes_rfq_vendor_id_tenant_id_fkey` FOREIGN KEY (`rfq_vendor_id`, `tenant_id`) REFERENCES `rfq_vendors`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `rfq_quotes` ADD CONSTRAINT `rfq_quotes_rfq_line_id_tenant_id_fkey` FOREIGN KEY (`rfq_line_id`, `tenant_id`) REFERENCES `rfq_lines`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_project_id_tenant_id_fkey` FOREIGN KEY (`project_id`, `tenant_id`) REFERENCES `projects`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_rfq_id_tenant_id_fkey` FOREIGN KEY (`rfq_id`, `tenant_id`) REFERENCES `rfqs`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_vendor_id_tenant_id_fkey` FOREIGN KEY (`vendor_id`, `tenant_id`) REFERENCES `vendors`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `po_lines` ADD CONSTRAINT `po_lines_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `po_lines` ADD CONSTRAINT `po_lines_po_id_tenant_id_fkey` FOREIGN KEY (`po_id`, `tenant_id`) REFERENCES `purchase_orders`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `po_lines` ADD CONSTRAINT `po_lines_indent_line_id_tenant_id_fkey` FOREIGN KEY (`indent_line_id`, `tenant_id`) REFERENCES `indent_lines`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `po_revisions` ADD CONSTRAINT `po_revisions_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `po_revisions` ADD CONSTRAINT `po_revisions_po_id_tenant_id_fkey` FOREIGN KEY (`po_id`, `tenant_id`) REFERENCES `purchase_orders`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;


-- Give every existing company admin the procurement permissions. Member stays unchanged.
INSERT INTO `permissions` (`id`, `tenant_id`, `code`, `name`, `description`, `status`, `is_system`, `created_at`, `updated_at`)
SELECT UUID(), t.`id`, seed.`code`, seed.`name`, NULL, 'ACTIVE', true, NOW(3), NOW(3)
FROM `tenants` t
JOIN (
    SELECT 'procurement.manage' AS `code`, 'Manage procurement, RFQs and purchase orders' AS `name`
    UNION ALL SELECT 'po.approve', 'Approve purchase orders'
    UNION ALL SELECT 'po.approve_director', 'Approve purchase orders as Director'
    UNION ALL SELECT 'po.approve_md', 'Approve purchase orders as MD'
) seed
WHERE NOT EXISTS (
    SELECT 1 FROM `permissions` existing
    WHERE existing.`tenant_id` = t.`id` AND existing.`code` = seed.`code`
);

INSERT INTO `role_permissions` (`id`, `tenant_id`, `role_id`, `permission_id`, `created_at`, `updated_at`)
SELECT UUID(), r.`tenant_id`, r.`id`, p.`id`, NOW(3), NOW(3)
FROM `roles` r
JOIN `permissions` p
    ON p.`tenant_id` = r.`tenant_id`
    AND p.`code` IN ('procurement.manage', 'po.approve', 'po.approve_director', 'po.approve_md')
WHERE r.`code` = 'company_admin'
AND NOT EXISTS (
    SELECT 1 FROM `role_permissions` existing
    WHERE existing.`role_id` = r.`id` AND existing.`permission_id` = p.`id`
);

-- Indents approved before this phase go to the purchase team's review queue.
UPDATE `indents` SET `procurement_status` = 'PENDING' WHERE `status` = 'APPROVED' AND `procurement_status` = 'NONE';

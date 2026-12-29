-- Phase 3: material master, vendor master with approval, project BOQ with versions.
-- Additive only: new tables, indexes, and company-admin permissions. Existing rows are not changed.

-- CreateTable
CREATE TABLE `material_categories` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `name_key` VARCHAR(100) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `material_categories_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `material_categories_tenant_id_name_key_key`(`tenant_id`, `name_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `materials` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `code` VARCHAR(20) NOT NULL,
    `description` VARCHAR(300) NOT NULL,
    `description_key` VARCHAR(300) NOT NULL,
    `specification` VARCHAR(1000) NULL,
    `spec_key` VARCHAR(255) NOT NULL DEFAULT '',
    `uom` VARCHAR(20) NOT NULL,
    `category_id` CHAR(36) NOT NULL,
    `hsn_code` VARCHAR(10) NULL,
    `gst_rate` DECIMAL(5, 2) NULL,
    `aliases` VARCHAR(1000) NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `created_by_id` CHAR(36) NOT NULL,
    `updated_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `materials_tenant_status_idx`(`tenant_id`, `status`),
    UNIQUE INDEX `materials_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `materials_tenant_id_code_key`(`tenant_id`, `code`),
    UNIQUE INDEX `materials_duplicate_key`(`tenant_id`, `description_key`, `spec_key`, `uom`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vendors` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `code` VARCHAR(20) NOT NULL,
    `legal_name` VARCHAR(200) NOT NULL,
    `legal_name_key` VARCHAR(200) NOT NULL,
    `trade_name` VARCHAR(200) NULL,
    `gstin` VARCHAR(15) NULL,
    `pan` VARCHAR(10) NULL,
    `contact_person` VARCHAR(150) NULL,
    `email` VARCHAR(255) NULL,
    `phone` VARCHAR(30) NULL,
    `address_line1` VARCHAR(200) NULL,
    `address_line2` VARCHAR(200) NULL,
    `city` VARCHAR(100) NULL,
    `state` VARCHAR(100) NULL,
    `postal_code` VARCHAR(12) NULL,
    `payment_terms` VARCHAR(1000) NULL,
    `credit_days` INTEGER NULL,
    `bank_name` VARCHAR(150) NULL,
    `bank_account_name` VARCHAR(200) NULL,
    `bank_account_number` VARCHAR(30) NULL,
    `bank_ifsc` VARCHAR(11) NULL,
    `status` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'BLOCKED') NOT NULL DEFAULT 'DRAFT',
    `approval_round` INTEGER NOT NULL DEFAULT 0,
    `submitted_by_id` CHAR(36) NULL,
    `approved_at` DATETIME(3) NULL,
    `blocked_reason` VARCHAR(1000) NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `updated_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `vendors_tenant_status_idx`(`tenant_id`, `status`),
    UNIQUE INDEX `vendors_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `vendors_tenant_id_code_key`(`tenant_id`, `code`),
    UNIQUE INDEX `vendors_tenant_gstin_key`(`tenant_id`, `gstin`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vendor_categories` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `vendor_id` CHAR(36) NOT NULL,
    `category_id` CHAR(36) NOT NULL,

    UNIQUE INDEX `vendor_categories_vendor_id_category_id_key`(`vendor_id`, `category_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vendor_documents` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `vendor_id` CHAR(36) NOT NULL,
    `doc_type` ENUM('GST_CERTIFICATE', 'PAN_CARD', 'MSME_CERTIFICATE', 'CANCELLED_CHEQUE', 'TRADE_LICENSE', 'ISO_CERTIFICATE', 'INSURANCE', 'OTHER') NOT NULL,
    `doc_number` VARCHAR(100) NULL,
    `valid_from` DATE NULL,
    `valid_to` DATE NULL,
    `notes` VARCHAR(500) NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `vendor_documents_expiry_idx`(`tenant_id`, `valid_to`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vendor_approvals` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `vendor_id` CHAR(36) NOT NULL,
    `round` INTEGER NOT NULL,
    `action` ENUM('SUBMITTED', 'CHANGE_SUBMITTED', 'APPROVED', 'SENT_BACK', 'BLOCKED', 'UNBLOCKED') NOT NULL,
    `remarks` VARCHAR(2000) NULL,
    `actor_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `vendor_approvals_vendor_idx`(`tenant_id`, `vendor_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `boq_items` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `project_id` CHAR(36) NOT NULL,
    `item_no` INTEGER NOT NULL,
    `package` ENUM('INTERIOR', 'MEP', 'HVAC') NOT NULL,
    `material_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `boq_items_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `boq_items_project_id_item_no_key`(`project_id`, `item_no`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `boq_versions` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `project_id` CHAR(36) NOT NULL,
    `version_number` INTEGER NOT NULL,
    `status` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'SUPERSEDED') NOT NULL DEFAULT 'DRAFT',
    `reason` VARCHAR(2000) NULL,
    `effective_date` DATE NULL,
    `total_value` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `review_remarks` VARCHAR(2000) NULL,
    `requested_by_id` CHAR(36) NOT NULL,
    `submitted_at` DATETIME(3) NULL,
    `submitted_by_id` CHAR(36) NULL,
    `approved_by_id` CHAR(36) NULL,
    `approved_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `boq_versions_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `boq_versions_project_id_version_number_key`(`project_id`, `version_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `boq_lines` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `version_id` CHAR(36) NOT NULL,
    `item_id` CHAR(36) NOT NULL,
    `description` VARCHAR(500) NOT NULL,
    `specification` VARCHAR(1000) NULL,
    `uom` VARCHAR(20) NOT NULL,
    `quantity` DECIMAL(14, 3) NOT NULL,
    `rate` DECIMAL(14, 2) NOT NULL,
    `amount` DECIMAL(16, 2) NOT NULL,
    `remarks` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `boq_lines_version_id_item_id_key`(`version_id`, `item_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `material_categories` ADD CONSTRAINT `material_categories_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `materials` ADD CONSTRAINT `materials_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `materials` ADD CONSTRAINT `materials_category_id_tenant_id_fkey` FOREIGN KEY (`category_id`, `tenant_id`) REFERENCES `material_categories`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `materials` ADD CONSTRAINT `materials_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `materials` ADD CONSTRAINT `materials_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vendors` ADD CONSTRAINT `vendors_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vendors` ADD CONSTRAINT `vendors_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vendors` ADD CONSTRAINT `vendors_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vendor_categories` ADD CONSTRAINT `vendor_categories_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vendor_categories` ADD CONSTRAINT `vendor_categories_vendor_id_tenant_id_fkey` FOREIGN KEY (`vendor_id`, `tenant_id`) REFERENCES `vendors`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vendor_categories` ADD CONSTRAINT `vendor_categories_category_id_tenant_id_fkey` FOREIGN KEY (`category_id`, `tenant_id`) REFERENCES `material_categories`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vendor_documents` ADD CONSTRAINT `vendor_documents_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vendor_documents` ADD CONSTRAINT `vendor_documents_vendor_id_tenant_id_fkey` FOREIGN KEY (`vendor_id`, `tenant_id`) REFERENCES `vendors`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vendor_approvals` ADD CONSTRAINT `vendor_approvals_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vendor_approvals` ADD CONSTRAINT `vendor_approvals_vendor_id_tenant_id_fkey` FOREIGN KEY (`vendor_id`, `tenant_id`) REFERENCES `vendors`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vendor_approvals` ADD CONSTRAINT `vendor_approvals_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `boq_items` ADD CONSTRAINT `boq_items_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `boq_items` ADD CONSTRAINT `boq_items_project_id_tenant_id_fkey` FOREIGN KEY (`project_id`, `tenant_id`) REFERENCES `projects`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `boq_items` ADD CONSTRAINT `boq_items_material_id_tenant_id_fkey` FOREIGN KEY (`material_id`, `tenant_id`) REFERENCES `materials`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `boq_versions` ADD CONSTRAINT `boq_versions_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `boq_versions` ADD CONSTRAINT `boq_versions_project_id_tenant_id_fkey` FOREIGN KEY (`project_id`, `tenant_id`) REFERENCES `projects`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `boq_versions` ADD CONSTRAINT `boq_versions_requested_by_id_fkey` FOREIGN KEY (`requested_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `boq_versions` ADD CONSTRAINT `boq_versions_approved_by_id_fkey` FOREIGN KEY (`approved_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `boq_lines` ADD CONSTRAINT `boq_lines_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `boq_lines` ADD CONSTRAINT `boq_lines_version_id_tenant_id_fkey` FOREIGN KEY (`version_id`, `tenant_id`) REFERENCES `boq_versions`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `boq_lines` ADD CONSTRAINT `boq_lines_item_id_tenant_id_fkey` FOREIGN KEY (`item_id`, `tenant_id`) REFERENCES `boq_items`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Give every existing company admin the new permissions. Member stays unchanged.
INSERT INTO `permissions` (`id`, `tenant_id`, `code`, `name`, `description`, `status`, `is_system`, `created_at`, `updated_at`)
SELECT UUID(), t.`id`, seed.`code`, seed.`name`, NULL, 'ACTIVE', true, NOW(3), NOW(3)
FROM `tenants` t
JOIN (
    SELECT 'materials.manage' AS `code`, 'Create and edit materials' AS `name`
    UNION ALL SELECT 'vendors.read', 'View vendors'
    UNION ALL SELECT 'vendors.manage', 'Create and edit vendors'
    UNION ALL SELECT 'vendors.approve', 'Approve or block vendors'
    UNION ALL SELECT 'vendors.bank', 'View and edit vendor bank details'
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
    AND p.`code` IN ('materials.manage', 'vendors.read', 'vendors.manage', 'vendors.approve', 'vendors.bank')
WHERE r.`code` = 'company_admin'
AND NOT EXISTS (
    SELECT 1 FROM `role_permissions` existing
    WHERE existing.`role_id` = r.`id` AND existing.`permission_id` = p.`id`
);

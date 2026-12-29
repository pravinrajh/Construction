-- Phase 6: goods received notes, supplier invoices and payment releases. Additive only.

-- CreateTable
CREATE TABLE `grns` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `project_id` CHAR(36) NOT NULL,
    `po_id` CHAR(36) NOT NULL,
    `po_revision` INTEGER NOT NULL,
    `vendor_id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `status` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `receipt_date` DATE NOT NULL,
    `delivery_note` VARCHAR(100) NOT NULL,
    `delivery_note_date` DATE NULL,
    `vehicle_no` VARCHAR(40) NULL,
    `inspection_status` ENUM('PENDING', 'PASSED', 'PARTIAL', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `remarks` VARCHAR(2000) NULL,
    `discrepancy` VARCHAR(2000) NULL,
    `return_status` ENUM('NONE', 'PENDING', 'RETURNED', 'REPLACED') NOT NULL DEFAULT 'NONE',
    `return_remarks` VARCHAR(2000) NULL,
    `decision_remarks` VARCHAR(2000) NULL,
    `submitted_at` DATETIME(3) NULL,
    `approved_at` DATETIME(3) NULL,
    `decided_by_id` CHAR(36) NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `grns_status_idx`(`tenant_id`, `status`),
    INDEX `grns_po_idx`(`tenant_id`, `po_id`),
    UNIQUE INDEX `grns_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `grns_tenant_id_code_key`(`tenant_id`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `grn_lines` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `grn_id` CHAR(36) NOT NULL,
    `sort_order` INTEGER NOT NULL,
    `indent_line_id` CHAR(36) NOT NULL,
    `boq_item_id` CHAR(36) NULL,
    `material_id` CHAR(36) NOT NULL,
    `description` VARCHAR(500) NOT NULL,
    `uom` VARCHAR(20) NOT NULL,
    `ordered_qty` DECIMAL(14, 3) NOT NULL,
    `challan_qty` DECIMAL(14, 3) NOT NULL,
    `received_qty` DECIMAL(14, 3) NOT NULL,
    `accepted_qty` DECIMAL(14, 3) NOT NULL,
    `rejected_qty` DECIMAL(14, 3) NOT NULL,
    `rate` DECIMAL(14, 2) NOT NULL,
    `tax_percent` DECIMAL(5, 2) NOT NULL,
    `rejection_reason` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `grn_lines_grn_idx`(`tenant_id`, `grn_id`),
    INDEX `grn_lines_indent_line_idx`(`tenant_id`, `indent_line_id`),
    UNIQUE INDEX `grn_lines_id_tenant_id_key`(`id`, `tenant_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoices` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `project_id` CHAR(36) NOT NULL,
    `po_id` CHAR(36) NOT NULL,
    `vendor_id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `invoice_no` VARCHAR(60) NOT NULL,
    `invoice_date` DATE NOT NULL,
    `due_date` DATE NOT NULL,
    `vendor_gstin` VARCHAR(20) NULL,
    `subtotal` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `tax_amount` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `freight` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `other_charges` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `total` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `status` ENUM('DRAFT', 'SUBMITTED', 'ON_HOLD', 'VERIFIED', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `match_status` ENUM('PENDING', 'MATCHED', 'MISMATCH') NOT NULL DEFAULT 'PENDING',
    `match_notes` TEXT NULL,
    `exception_by_id` CHAR(36) NULL,
    `exception_at` DATETIME(3) NULL,
    `exception_remarks` VARCHAR(2000) NULL,
    `hold_reason` VARCHAR(2000) NULL,
    `account_code` VARCHAR(60) NULL,
    `verified_by_id` CHAR(36) NULL,
    `verified_at` DATETIME(3) NULL,
    `remarks` VARCHAR(2000) NULL,
    `closing_remarks` VARCHAR(2000) NULL,
    `submitted_at` DATETIME(3) NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `invoices_status_idx`(`tenant_id`, `status`),
    INDEX `invoices_po_idx`(`tenant_id`, `po_id`),
    UNIQUE INDEX `invoices_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `invoices_tenant_id_code_key`(`tenant_id`, `code`),
    UNIQUE INDEX `invoices_vendor_invoice_no_key`(`tenant_id`, `vendor_id`, `invoice_no`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoice_lines` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `invoice_id` CHAR(36) NOT NULL,
    `sort_order` INTEGER NOT NULL,
    `grn_id` CHAR(36) NOT NULL,
    `grn_line_id` CHAR(36) NOT NULL,
    `indent_line_id` CHAR(36) NOT NULL,
    `description` VARCHAR(500) NOT NULL,
    `uom` VARCHAR(20) NOT NULL,
    `quantity` DECIMAL(14, 3) NOT NULL,
    `rate` DECIMAL(14, 2) NOT NULL,
    `tax_percent` DECIMAL(5, 2) NOT NULL,
    `amount` DECIMAL(16, 2) NOT NULL,
    `tax_amount` DECIMAL(16, 2) NOT NULL,
    `total` DECIMAL(16, 2) NOT NULL,
    `po_rate` DECIMAL(14, 2) NOT NULL,
    `po_tax_percent` DECIMAL(5, 2) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `invoice_lines_invoice_idx`(`tenant_id`, `invoice_id`),
    INDEX `invoice_lines_grn_line_idx`(`tenant_id`, `grn_line_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payments` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `invoice_id` CHAR(36) NOT NULL,
    `project_id` CHAR(36) NOT NULL,
    `vendor_id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `amount` DECIMAL(16, 2) NOT NULL,
    `status` ENUM('REQUESTED', 'APPROVED', 'PAID', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'REQUESTED',
    `mode` ENUM('NEFT', 'RTGS', 'IMPS', 'CHEQUE', 'UPI', 'CASH', 'OTHER') NOT NULL DEFAULT 'NEFT',
    `planned_date` DATE NOT NULL,
    `bank_account` VARCHAR(100) NULL,
    `reference` VARCHAR(100) NULL,
    `paid_date` DATE NULL,
    `remarks` VARCHAR(2000) NULL,
    `decision_remarks` VARCHAR(2000) NULL,
    `decided_by_id` CHAR(36) NULL,
    `decided_at` DATETIME(3) NULL,
    `paid_by_id` CHAR(36) NULL,
    `paid_at` DATETIME(3) NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `payments_status_idx`(`tenant_id`, `status`),
    INDEX `payments_invoice_idx`(`tenant_id`, `invoice_id`),
    UNIQUE INDEX `payments_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `payments_tenant_id_code_key`(`tenant_id`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `grns` ADD CONSTRAINT `grns_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `grns` ADD CONSTRAINT `grns_project_id_tenant_id_fkey` FOREIGN KEY (`project_id`, `tenant_id`) REFERENCES `projects`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `grns` ADD CONSTRAINT `grns_po_id_tenant_id_fkey` FOREIGN KEY (`po_id`, `tenant_id`) REFERENCES `purchase_orders`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `grns` ADD CONSTRAINT `grns_vendor_id_tenant_id_fkey` FOREIGN KEY (`vendor_id`, `tenant_id`) REFERENCES `vendors`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `grns` ADD CONSTRAINT `grns_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `grn_lines` ADD CONSTRAINT `grn_lines_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `grn_lines` ADD CONSTRAINT `grn_lines_grn_id_tenant_id_fkey` FOREIGN KEY (`grn_id`, `tenant_id`) REFERENCES `grns`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_project_id_tenant_id_fkey` FOREIGN KEY (`project_id`, `tenant_id`) REFERENCES `projects`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_po_id_tenant_id_fkey` FOREIGN KEY (`po_id`, `tenant_id`) REFERENCES `purchase_orders`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_vendor_id_tenant_id_fkey` FOREIGN KEY (`vendor_id`, `tenant_id`) REFERENCES `vendors`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoice_lines` ADD CONSTRAINT `invoice_lines_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoice_lines` ADD CONSTRAINT `invoice_lines_invoice_id_tenant_id_fkey` FOREIGN KEY (`invoice_id`, `tenant_id`) REFERENCES `invoices`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoice_lines` ADD CONSTRAINT `invoice_lines_grn_id_tenant_id_fkey` FOREIGN KEY (`grn_id`, `tenant_id`) REFERENCES `grns`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoice_lines` ADD CONSTRAINT `invoice_lines_grn_line_id_tenant_id_fkey` FOREIGN KEY (`grn_line_id`, `tenant_id`) REFERENCES `grn_lines`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_invoice_id_tenant_id_fkey` FOREIGN KEY (`invoice_id`, `tenant_id`) REFERENCES `invoices`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_project_id_tenant_id_fkey` FOREIGN KEY (`project_id`, `tenant_id`) REFERENCES `projects`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_vendor_id_tenant_id_fkey` FOREIGN KEY (`vendor_id`, `tenant_id`) REFERENCES `vendors`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Give every existing company admin the Phase 6 permissions. Member stays unchanged.
INSERT INTO `permissions` (`id`, `tenant_id`, `code`, `name`, `description`, `status`, `is_system`, `created_at`, `updated_at`)
SELECT UUID(), t.`id`, seed.`code`, seed.`name`, NULL, 'ACTIVE', true, NOW(3), NOW(3)
FROM `tenants` t
JOIN (
    SELECT 'grn.manage' AS `code`, 'Record deliveries (GRN)' AS `name`
    UNION ALL SELECT 'grn.approve', 'Approve GRN discrepancies'
    UNION ALL SELECT 'invoices.manage', 'Register supplier invoices'
    UNION ALL SELECT 'invoices.verify', 'Verify supplier invoices'
    UNION ALL SELECT 'invoices.approve_exception', 'Approve invoice match exceptions'
    UNION ALL SELECT 'payments.manage', 'Request and record payments'
    UNION ALL SELECT 'payments.approve', 'Approve payment releases'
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
    AND p.`code` IN ('grn.manage', 'grn.approve', 'invoices.manage', 'invoices.verify', 'invoices.approve_exception', 'payments.manage', 'payments.approve')
WHERE r.`code` = 'company_admin'
AND NOT EXISTS (
    SELECT 1 FROM `role_permissions` existing
    WHERE existing.`role_id` = r.`id` AND existing.`permission_id` = p.`id`
);

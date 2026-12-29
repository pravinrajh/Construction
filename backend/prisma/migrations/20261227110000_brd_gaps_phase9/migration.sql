-- CreateTable
CREATE TABLE `po_charges` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `po_id` CHAR(36) NOT NULL,
    `sort_order` INTEGER NOT NULL,
    `type` ENUM('TRANSPORT', 'DELIVERY', 'INSTALLATION', 'LOADING_UNLOADING', 'OTHER') NOT NULL,
    `description` VARCHAR(300) NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `po_charges_po_idx`(`tenant_id`, `po_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pay_components` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `code` VARCHAR(20) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `kind` ENUM('EARNING', 'DEDUCTION') NOT NULL,
    `method` ENUM('FIXED', 'PERCENT_OF_COMPONENT', 'PERCENT_OF_GROSS') NOT NULL,
    `base_component_id` CHAR(36) NULL,
    `default_value` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `max_amount` DECIMAL(14, 2) NULL,
    `pro_rata` BOOLEAN NOT NULL DEFAULT true,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `pay_components_tenant_id_code_key`(`tenant_id`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `salary_structures` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `effective_from` DATE NOT NULL,
    `lines` TEXT NOT NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `salary_structures_from_key`(`tenant_id`, `employee_id`, `effective_from`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payroll_runs` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `month` CHAR(7) NOT NULL,
    `status` ENUM('DRAFT', 'SUBMITTED', 'APPROVED') NOT NULL DEFAULT 'DRAFT',
    `basis` VARCHAR(20) NOT NULL,
    `employee_count` INTEGER NOT NULL DEFAULT 0,
    `gross` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `deductions` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `net` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `calculated_at` DATETIME(3) NOT NULL,
    `submitted_by_id` CHAR(36) NULL,
    `submitted_at` DATETIME(3) NULL,
    `decided_by_id` CHAR(36) NULL,
    `decided_at` DATETIME(3) NULL,
    `remarks` VARCHAR(2000) NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `payroll_runs_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `payroll_runs_month_key`(`tenant_id`, `month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payslips` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `run_id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `month` CHAR(7) NOT NULL,
    `details` TEXT NOT NULL,
    `adjustments` TEXT NOT NULL,
    `total_days` DECIMAL(6, 2) NOT NULL,
    `paid_days` DECIMAL(6, 2) NOT NULL,
    `gross` DECIMAL(14, 2) NOT NULL,
    `deductions` DECIMAL(14, 2) NOT NULL,
    `net` DECIMAL(14, 2) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `payslips_employee_idx`(`tenant_id`, `employee_id`),
    UNIQUE INDEX `payslips_run_employee_key`(`tenant_id`, `run_id`, `employee_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notifications` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `event` VARCHAR(40) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `body` VARCHAR(1000) NULL,
    `link` VARCHAR(100) NULL,
    `dedupe_key` VARCHAR(150) NULL,
    `read_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `notifications_user_idx`(`tenant_id`, `user_id`, `created_at`),
    UNIQUE INDEX `notifications_dedupe_key`(`tenant_id`, `user_id`, `dedupe_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `email_outbox` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `subject` VARCHAR(200) NOT NULL,
    `body` TEXT NOT NULL,
    `status` ENUM('PENDING', 'SENT', 'FAILED', 'SKIPPED') NOT NULL DEFAULT 'PENDING',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `last_error` VARCHAR(500) NULL,
    `sent_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `email_outbox_status_idx`(`tenant_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `record_documents` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `entity_type` ENUM('EMPLOYEE', 'GRN', 'INVOICE') NOT NULL,
    `entity_id` CHAR(36) NOT NULL,
    `category` VARCHAR(40) NOT NULL,
    `file_name` VARCHAR(255) NOT NULL,
    `mime_type` VARCHAR(150) NOT NULL,
    `size_bytes` INTEGER NOT NULL,
    `storage_key` VARCHAR(300) NOT NULL,
    `uploaded_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `record_documents_entity_idx`(`tenant_id`, `entity_type`, `entity_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `accounting_entries` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `adapter` VARCHAR(30) NOT NULL,
    `source_type` ENUM('VENDOR', 'INVOICE', 'PAYMENT') NOT NULL,
    `source_id` CHAR(36) NOT NULL,
    `batch_id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `status` ENUM('EXPORTED', 'POSTED', 'FAILED') NOT NULL,
    `message` VARCHAR(1000) NULL,
    `exported_by_id` CHAR(36) NOT NULL,
    `exported_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `accounting_entries_batch_idx`(`tenant_id`, `batch_id`),
    UNIQUE INDEX `accounting_entries_source_key`(`tenant_id`, `adapter`, `source_type`, `source_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `po_charges` ADD CONSTRAINT `po_charges_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `po_charges` ADD CONSTRAINT `po_charges_po_id_tenant_id_fkey` FOREIGN KEY (`po_id`, `tenant_id`) REFERENCES `purchase_orders`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pay_components` ADD CONSTRAINT `pay_components_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `salary_structures` ADD CONSTRAINT `salary_structures_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `salary_structures` ADD CONSTRAINT `salary_structures_employee_id_tenant_id_fkey` FOREIGN KEY (`employee_id`, `tenant_id`) REFERENCES `employees`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payroll_runs` ADD CONSTRAINT `payroll_runs_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payslips` ADD CONSTRAINT `payslips_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payslips` ADD CONSTRAINT `payslips_run_id_tenant_id_fkey` FOREIGN KEY (`run_id`, `tenant_id`) REFERENCES `payroll_runs`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payslips` ADD CONSTRAINT `payslips_employee_id_tenant_id_fkey` FOREIGN KEY (`employee_id`, `tenant_id`) REFERENCES `employees`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `email_outbox` ADD CONSTRAINT `email_outbox_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `record_documents` ADD CONSTRAINT `record_documents_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `accounting_entries` ADD CONSTRAINT `accounting_entries_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Existing purchase orders: turn the two charge totals into charge lines.
INSERT INTO `po_charges` (`id`, `tenant_id`, `po_id`, `sort_order`, `type`, `description`, `amount`, `created_at`, `updated_at`)
SELECT UUID(), `tenant_id`, `id`, 1, 'TRANSPORT', 'Freight', `freight`, NOW(3), NOW(3) FROM `purchase_orders` WHERE `freight` > 0;
INSERT INTO `po_charges` (`id`, `tenant_id`, `po_id`, `sort_order`, `type`, `description`, `amount`, `created_at`, `updated_at`)
SELECT UUID(), `tenant_id`, `id`, 2, 'OTHER', 'Other charges', `other_charges`, NOW(3), NOW(3) FROM `purchase_orders` WHERE `other_charges` > 0;

-- New permissions, granted to company admins.
INSERT INTO `permissions` (`id`, `tenant_id`, `code`, `name`, `description`, `status`, `is_system`, `created_at`, `updated_at`)
SELECT UUID(), t.`id`, seed.`code`, seed.`name`, NULL, 'ACTIVE', true, NOW(3), NOW(3)
FROM `tenants` t
JOIN (
    SELECT 'payroll.manage' AS `code`, 'Prepare payroll and employee salaries' AS `name`
    UNION ALL SELECT 'payroll.approve', 'Approve payroll'
    UNION ALL SELECT 'accounting.export', 'Export vouchers to the accounting system'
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
    AND p.`code` IN ('payroll.manage', 'payroll.approve', 'accounting.export')
WHERE r.`code` = 'company_admin'
AND NOT EXISTS (
    SELECT 1 FROM `role_permissions` existing
    WHERE existing.`role_id` = r.`id` AND existing.`permission_id` = p.`id`
);

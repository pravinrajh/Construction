import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { AppError } from '../shared/errors/app-error.js';
import type { DataStore } from '../shared/types/data-store.js';
import type {
  BoqLineRecord,
  BoqVersionFields,
  BoqVersionRecord,
  MaterialRecord,
  VendorDocumentRecord,
  VendorFields,
  VendorRecord,
  VendorStateFields,
} from '../shared/types/masters.js';

type Db = Prisma.TransactionClient | PrismaClient;

const dateOnly = (value: string) => new Date(`${value}T00:00:00.000Z`);
const isoDate = (value: Date) => value.toISOString().slice(0, 10);
const isConflict = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

function toMaterial(record: Prisma.MaterialGetPayload<object>): MaterialRecord {
  return { ...record, gstRate: record.gstRate ? record.gstRate.toFixed(2) : null };
}

const withCategories = { categories: { select: { categoryId: true } } } satisfies Prisma.VendorInclude;

function toVendor(record: Prisma.VendorGetPayload<{ include: typeof withCategories }>): VendorRecord {
  const { categories, ...rest } = record;
  return { ...rest, categoryIds: categories.map((item) => item.categoryId) };
}

function toDocument(record: Prisma.VendorDocumentGetPayload<object>): VendorDocumentRecord {
  return {
    ...record,
    validFrom: record.validFrom ? isoDate(record.validFrom) : null,
    validTo: record.validTo ? isoDate(record.validTo) : null,
  };
}

function toVersion(record: Prisma.BoqVersionGetPayload<object>): BoqVersionRecord {
  return {
    ...record,
    effectiveDate: record.effectiveDate ? isoDate(record.effectiveDate) : null,
    totalValue: record.totalValue.toFixed(2),
  };
}

function versionColumns(patch: Partial<BoqVersionFields>) {
  const { effectiveDate, ...rest } = patch;
  return { ...rest, ...(effectiveDate === undefined ? {} : { effectiveDate: effectiveDate ? dateOnly(effectiveDate) : null }) };
}

function toLine(record: Prisma.BoqLineGetPayload<object>): BoqLineRecord {
  return {
    id: record.id,
    versionId: record.versionId,
    itemId: record.itemId,
    description: record.description,
    specification: record.specification,
    uom: record.uom,
    quantity: record.quantity.toFixed(3),
    rate: record.rate.toFixed(2),
    amount: record.amount.toFixed(2),
    remarks: record.remarks,
  };
}

type MasterStore = Pick<DataStore, 'materialCategories' | 'materials' | 'vendors' | 'boq'>;

export function bindMasterStore(db: Db): MasterStore {
  return {
    materialCategories: {
      async list(tenantId) {
        return db.materialCategory.findMany({
          where: { tenantId },
          orderBy: { name: 'asc' },
          select: { id: true, tenantId: true, name: true, nameKey: true },
        });
      },
      async findByKey(tenantId, nameKey) {
        return db.materialCategory.findFirst({
          where: { tenantId, nameKey },
          select: { id: true, tenantId: true, name: true, nameKey: true },
        });
      },
      async insert(input) {
        const record = await db.materialCategory.create({ data: input });
        return { id: record.id, tenantId: record.tenantId, name: record.name, nameKey: record.nameKey };
      },
    },
    materials: {
      async insert(input) {
        try {
          return toMaterial(await db.material.create({ data: input }));
        } catch (error) {
          if (isConflict(error)) {
            throw new AppError(409, 'MATERIAL_DUPLICATE', 'This material already exists in the catalogue.');
          }
          throw error;
        }
      },
      async update(tenantId, id, patch) {
        const current = await db.material.findFirst({ where: { id, tenantId } });
        if (!current) {
          return null;
        }
        try {
          return toMaterial(await db.material.update({ where: { id }, data: patch }));
        } catch (error) {
          if (isConflict(error)) {
            throw new AppError(409, 'MATERIAL_DUPLICATE', 'Another material already has this description, specification and unit.');
          }
          throw error;
        }
      },
      async findById(tenantId, id) {
        const record = await db.material.findFirst({ where: { id, tenantId } });
        return record ? toMaterial(record) : null;
      },
      async findManyByIds(tenantId, ids) {
        if (ids.length === 0) {
          return [];
        }
        return (await db.material.findMany({ where: { tenantId, id: { in: [...ids] } } })).map(toMaterial);
      },
      async findDuplicate(tenantId, key, excludeId) {
        const record = await db.material.findFirst({
          where: { tenantId, ...key, ...(excludeId ? { id: { not: excludeId } } : {}) },
        });
        return record ? toMaterial(record) : null;
      },
      async findSimilar(tenantId, descriptionKey, excludeId) {
        const records = await db.material.findMany({
          where: { tenantId, descriptionKey, ...(excludeId ? { id: { not: excludeId } } : {}) },
          take: 10,
        });
        return records.map(toMaterial);
      },
      async list(tenantId, query) {
        const where: Prisma.MaterialWhereInput = {
          tenantId,
          ...(query.categoryId ? { categoryId: query.categoryId } : {}),
          ...(query.status ? { status: query.status } : {}),
          ...(query.q
            ? {
                OR: [
                  { code: { contains: query.q } },
                  { description: { contains: query.q } },
                  { specification: { contains: query.q } },
                  { aliases: { contains: query.q } },
                  { hsnCode: { contains: query.q } },
                ],
              }
            : {}),
        };
        const [records, total] = await Promise.all([
          db.material.findMany({ where, orderBy: { code: 'asc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
          db.material.count({ where }),
        ]);
        return { items: records.map(toMaterial), total };
      },
    },
    vendors: {
      async insert(input) {
        const { categoryIds, ...rest } = input;
        try {
          // Category links use a composite foreign key, which Prisma rejects inside a nested create.
          const created = await db.vendor.create({ data: rest });
          if (categoryIds.length > 0) {
            await db.vendorCategory.createMany({
              data: categoryIds.map((categoryId) => ({ tenantId: input.tenantId, vendorId: created.id, categoryId })),
            });
          }
          const record = await db.vendor.findFirstOrThrow({ where: { id: created.id }, include: withCategories });
          return toVendor(record);
        } catch (error) {
          if (isConflict(error)) {
            throw new AppError(409, 'VENDOR_GSTIN_EXISTS', 'A vendor with this GSTIN already exists.');
          }
          throw error;
        }
      },
      async update(tenantId, id, patch) {
        const current = await db.vendor.findFirst({ where: { id, tenantId } });
        if (!current) {
          return null;
        }
        const { categoryIds, ...rest } = patch as Partial<VendorFields & VendorStateFields> & { categoryIds?: string[] };
        try {
          if (categoryIds) {
            await db.vendorCategory.deleteMany({ where: { tenantId, vendorId: id } });
            if (categoryIds.length > 0) {
              await db.vendorCategory.createMany({ data: categoryIds.map((categoryId) => ({ tenantId, vendorId: id, categoryId })) });
            }
          }
          return toVendor(await db.vendor.update({ where: { id }, data: rest, include: withCategories }));
        } catch (error) {
          if (isConflict(error)) {
            throw new AppError(409, 'VENDOR_GSTIN_EXISTS', 'A vendor with this GSTIN already exists.');
          }
          throw error;
        }
      },
      async findById(tenantId, id) {
        const record = await db.vendor.findFirst({ where: { id, tenantId }, include: withCategories });
        return record ? toVendor(record) : null;
      },
      async findByGstin(tenantId, gstin, excludeId) {
        const record = await db.vendor.findFirst({
          where: { tenantId, gstin, ...(excludeId ? { id: { not: excludeId } } : {}) },
          include: withCategories,
        });
        return record ? toVendor(record) : null;
      },
      async findByPan(tenantId, pan, excludeId) {
        const records = await db.vendor.findMany({
          where: { tenantId, pan, ...(excludeId ? { id: { not: excludeId } } : {}) },
          include: withCategories,
          take: 10,
        });
        return records.map(toVendor);
      },
      async list(tenantId, query) {
        const where: Prisma.VendorWhereInput = {
          tenantId,
          ...(query.status ? { status: query.status } : {}),
          ...(query.categoryId ? { categories: { some: { categoryId: query.categoryId } } } : {}),
          ...(query.q
            ? {
                OR: [
                  { code: { contains: query.q } },
                  { legalName: { contains: query.q } },
                  { tradeName: { contains: query.q } },
                  { gstin: { contains: query.q } },
                  { city: { contains: query.q } },
                ],
              }
            : {}),
        };
        const [records, total] = await Promise.all([
          db.vendor.findMany({
            where,
            include: withCategories,
            orderBy: { legalName: 'asc' },
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
          }),
          db.vendor.count({ where }),
        ]);
        return { items: records.map(toVendor), total };
      },
      async statusCounts(tenantId) {
        const rows = await db.vendor.groupBy({ by: ['status'], where: { tenantId }, _count: { _all: true } });
        return Object.fromEntries(rows.map((row) => [row.status, row._count._all]));
      },
      async addDocument(input) {
        return toDocument(
          await db.vendorDocument.create({
            data: {
              ...input,
              validFrom: input.validFrom ? dateOnly(input.validFrom) : null,
              validTo: input.validTo ? dateOnly(input.validTo) : null,
            },
          }),
        );
      },
      async removeDocument(tenantId, vendorId, documentId) {
        const result = await db.vendorDocument.deleteMany({ where: { tenantId, vendorId, id: documentId } });
        return result.count > 0;
      },
      async listDocuments(tenantId, vendorIds) {
        if (vendorIds.length === 0) {
          return [];
        }
        const records = await db.vendorDocument.findMany({
          where: { tenantId, vendorId: { in: [...vendorIds] } },
          orderBy: { createdAt: 'asc' },
        });
        return records.map(toDocument);
      },
      async addApproval(input) {
        return db.vendorApproval.create({ data: input });
      },
      async listApprovals(tenantId, vendorId) {
        return db.vendorApproval.findMany({ where: { tenantId, vendorId }, orderBy: { createdAt: 'asc' } });
      },
    },
    boq: {
      async listItems(tenantId, projectId) {
        return db.boqItem.findMany({
          where: { tenantId, projectId },
          orderBy: { itemNo: 'asc' },
          select: { id: true, tenantId: true, projectId: true, itemNo: true, package: true, materialId: true },
        });
      },
      async insertItem(input) {
        const last = await db.boqItem.findFirst({ where: { tenantId: input.tenantId, projectId: input.projectId }, orderBy: { itemNo: 'desc' } });
        const record = await db.boqItem.create({ data: { ...input, itemNo: (last?.itemNo ?? 0) + 1 } });
        return { id: record.id, tenantId: record.tenantId, projectId: record.projectId, itemNo: record.itemNo, package: record.package, materialId: record.materialId };
      },
      async removeItem(tenantId, itemId) {
        await db.boqItem.deleteMany({ where: { tenantId, id: itemId } });
      },
      async listVersions(tenantId, projectId) {
        const records = await db.boqVersion.findMany({ where: { tenantId, projectId }, orderBy: { versionNumber: 'asc' } });
        return records.map(toVersion);
      },
      async findVersion(tenantId, versionId) {
        const record = await db.boqVersion.findFirst({ where: { tenantId, id: versionId } });
        return record ? toVersion(record) : null;
      },
      async insertVersion(input, lines) {
        try {
          const created = await db.boqVersion.create({ data: versionColumns(input) as Prisma.BoqVersionUncheckedCreateInput });
          if (lines.length > 0) {
            await db.boqLine.createMany({ data: lines.map((line) => ({ ...line, tenantId: input.tenantId, versionId: created.id })) });
          }
          return toVersion(created);
        } catch (error) {
          if (isConflict(error)) {
            throw new AppError(409, 'BOQ_VERSION_CONFLICT', 'Another BOQ version was created at the same time. Reload and try again.');
          }
          throw error;
        }
      },
      async updateVersion(tenantId, versionId, patch) {
        const current = await db.boqVersion.findFirst({ where: { tenantId, id: versionId } });
        if (!current) {
          return null;
        }
        return toVersion(await db.boqVersion.update({ where: { id: versionId }, data: versionColumns(patch) }));
      },
      async listLines(tenantId, versionIds) {
        if (versionIds.length === 0) {
          return [];
        }
        const records = await db.boqLine.findMany({ where: { tenantId, versionId: { in: [...versionIds] } } });
        return records.map(toLine);
      },
      async upsertLine(tenantId, versionId, line) {
        const record = await db.boqLine.upsert({
          where: { versionId_itemId: { versionId, itemId: line.itemId } },
          create: { ...line, tenantId, versionId },
          update: line,
        });
        return toLine(record);
      },
      async removeLine(tenantId, versionId, itemId) {
        await db.boqLine.deleteMany({ where: { tenantId, versionId, itemId } });
      },
    },
  };
}

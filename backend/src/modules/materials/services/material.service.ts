import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { MaterialRecord } from '../../../shared/types/masters.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { normalizeMoney } from '../../../shared/utils/decimal.js';
import { loadPeople, personOf } from '../../../shared/utils/people.js';
import type { MaterialInput, MaterialListInput } from '../validators/material.schema.js';

/** Lower-case, single-spaced, punctuation-light key used for duplicate detection. */
export function textKey(value: string | null): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9.%/x×]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 255);
}

export function formatMaterialCode(sequence: number): string {
  return `MAT-${String(sequence).padStart(5, '0')}`;
}

async function categoryMap(store: DataStore, tenantId: string) {
  return new Map((await store.materialCategories.list(tenantId)).map((item) => [item.id, item.name]));
}

export function presentMaterial(material: MaterialRecord, categories: Map<string, string>) {
  return {
    id: material.id,
    code: material.code,
    description: material.description,
    specification: material.specification,
    uom: material.uom,
    categoryId: material.categoryId,
    categoryName: categories.get(material.categoryId) ?? 'Unknown',
    hsnCode: material.hsnCode,
    gstRate: material.gstRate,
    aliases: material.aliases ? material.aliases.split('|').filter(Boolean) : [],
    status: material.status,
    createdAt: material.createdAt.toISOString(),
    updatedAt: material.updatedAt.toISOString(),
  };
}

export async function listCategories(store: DataStore, tenantId: string) {
  const categories = await store.materialCategories.list(tenantId);
  return { categories: categories.map((item) => ({ id: item.id, name: item.name })) };
}

export async function createCategory(store: DataStore, tenantId: string, actorUserId: string, name: string, meta: RequestMeta) {
  const nameKey = textKey(name);
  const existing = await store.materialCategories.findByKey(tenantId, nameKey);
  if (existing) {
    return { category: { id: existing.id, name: existing.name }, existed: true };
  }
  const created = await store.transaction(async (transaction) => {
    const category = await transaction.materialCategories.insert({ tenantId, name: name.trim(), nameKey });
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: 'material_category.created',
      entityType: 'material_category',
      entityId: category.id,
      metadata: { name: category.name },
      meta,
    });
    return category;
  });
  return { category: { id: created.id, name: created.name }, existed: false };
}

async function assertCategory(store: DataStore, tenantId: string, categoryId: string) {
  const categories = await categoryMap(store, tenantId);
  if (!categories.has(categoryId)) {
    throw new AppError(422, 'CATEGORY_INVALID', 'Choose a category from the list.');
  }
  return categories;
}

function columnsOf(input: MaterialInput) {
  return {
    description: input.description,
    descriptionKey: textKey(input.description),
    specification: input.specification,
    specKey: textKey(input.specification),
    uom: input.uom,
    categoryId: input.categoryId,
    hsnCode: input.hsnCode,
    gstRate: input.gstRate === null ? null : normalizeMoney(input.gstRate),
    aliases: input.aliases.length > 0 ? [...new Set(input.aliases)].join('|') : null,
    status: input.status,
  };
}

async function assertNotDuplicate(store: DataStore, tenantId: string, columns: ReturnType<typeof columnsOf>, excludeId: string | null) {
  const duplicate = await store.materials.findDuplicate(
    tenantId,
    { descriptionKey: columns.descriptionKey, specKey: columns.specKey, uom: columns.uom },
    excludeId,
  );
  if (duplicate) {
    throw new AppError(
      409,
      'MATERIAL_DUPLICATE',
      `${duplicate.code} already has this description, specification and unit. Use it instead of creating a duplicate.`,
    );
  }
}

async function similarTo(store: DataStore, tenantId: string, descriptionKey: string, excludeId: string | null) {
  const similar = await store.materials.findSimilar(tenantId, descriptionKey, excludeId);
  return similar.map((item) => ({ id: item.id, code: item.code, description: item.description, specification: item.specification, uom: item.uom }));
}

export async function createMaterial(store: DataStore, tenantId: string, actorUserId: string, input: MaterialInput, meta: RequestMeta) {
  const categories = await assertCategory(store, tenantId, input.categoryId);
  const columns = columnsOf(input);
  await assertNotDuplicate(store, tenantId, columns, null);
  const material = await store.transaction(async (transaction) => {
    const sequence = await transaction.sequences.next(tenantId, 'MATERIAL', 0);
    const created = await transaction.materials.insert({
      ...columns,
      tenantId,
      code: formatMaterialCode(sequence),
      createdById: actorUserId,
      updatedById: actorUserId,
    });
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: 'material.created',
      entityType: 'material',
      entityId: created.id,
      metadata: { code: created.code },
      meta,
    });
    return created;
  });
  return {
    material: presentMaterial(material, categories),
    similar: await similarTo(store, tenantId, columns.descriptionKey, material.id),
  };
}

export async function updateMaterial(
  store: DataStore,
  tenantId: string,
  actorUserId: string,
  id: string,
  input: MaterialInput,
  meta: RequestMeta,
) {
  const current = await store.materials.findById(tenantId, id);
  if (!current) {
    throw new AppError(404, 'MATERIAL_NOT_FOUND', 'Material was not found.');
  }
  const categories = await assertCategory(store, tenantId, input.categoryId);
  const columns = columnsOf(input);
  await assertNotDuplicate(store, tenantId, columns, id);
  const material = await store.transaction(async (transaction) => {
    const updated = await transaction.materials.update(tenantId, id, { ...columns, updatedById: actorUserId });
    if (!updated) {
      throw new AppError(404, 'MATERIAL_NOT_FOUND', 'Material was not found.');
    }
    await transaction.audit.write({
      tenantId,
      actorUserId,
      action: current.status !== input.status ? 'material.status_changed' : 'material.updated',
      entityType: 'material',
      entityId: id,
      metadata: { code: updated.code, status: updated.status },
      meta,
    });
    return updated;
  });
  return { material: presentMaterial(material, categories) };
}

export async function listMaterials(store: DataStore, tenantId: string, query: MaterialListInput) {
  const [result, categories] = await Promise.all([store.materials.list(tenantId, query), categoryMap(store, tenantId)]);
  return {
    materials: result.items.map((item) => presentMaterial(item, categories)),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  };
}

export async function getMaterial(store: DataStore, tenantId: string, id: string) {
  const material = await store.materials.findById(tenantId, id);
  if (!material) {
    throw new AppError(404, 'MATERIAL_NOT_FOUND', 'Material was not found.');
  }
  const [categories, activity] = await Promise.all([categoryMap(store, tenantId), store.audit.listForEntity(tenantId, 'material', id)]);
  const people = await loadPeople(store, [material.createdById, material.updatedById]);
  return {
    material: { ...presentMaterial(material, categories), createdBy: personOf(people, material.createdById), updatedBy: personOf(people, material.updatedById) },
    similar: await similarTo(store, tenantId, material.descriptionKey, id),
    activityCount: activity.length,
  };
}

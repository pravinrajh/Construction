import { COMMON_UOMS, GST_RATES, type MaterialCategory, type MaterialView } from '@sipl/shared';
import { Alert, AutoComplete, Form, Input, Modal, Select, Switch, message } from 'antd';
import { useEffect, useState } from 'react';
import { readApiError } from '@/modules/auth/services/auth-api';
import { createCategory, createMaterial, updateMaterial, type Similar } from '@/modules/materials/services/master-api';

type Values = {
  description: string;
  specification?: string | undefined;
  uom: string;
  categoryId: string;
  hsnCode?: string | undefined;
  gstRate?: string | undefined;
  aliases?: string[] | undefined;
  active: boolean;
};

const clean = (value: string | undefined | null) => (value && value.trim().length > 0 ? value.trim() : null);
const ADD_PREFIX = '__add__:';

export function MaterialFormModal({
  open,
  material,
  categories,
  onCategoriesChanged,
  onClose,
  onSaved,
}: {
  open: boolean;
  material?: MaterialView | undefined;
  categories: MaterialCategory[];
  onCategoriesChanged: () => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<Values>();
  const [saving, setSaving] = useState(false);
  const [categorySearch, setCategorySearch] = useState('');
  const [similar, setSimilar] = useState<Similar[]>([]);

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    setSimilar([]);
    form.setFieldsValue(
      material
        ? {
            description: material.description,
            specification: material.specification ?? undefined,
            uom: material.uom,
            categoryId: material.categoryId,
            hsnCode: material.hsnCode ?? undefined,
            gstRate: material.gstRate ? String(Number(material.gstRate)) : undefined,
            aliases: material.aliases,
            active: material.status === 'ACTIVE',
          }
        : { active: true, gstRate: '18' },
    );
  }, [open, material, form]);

  const typed = categorySearch.trim();
  const exists = categories.some((item) => item.name.toLowerCase() === typed.toLowerCase());
  const categoryOptions = [
    ...categories.map((item) => ({ value: item.id, label: item.name })),
    ...(typed.length >= 2 && !exists ? [{ value: `${ADD_PREFIX}${typed}`, label: `+ Add category “${typed}”` }] : []),
  ];

  return (
    <Modal
      open={open}
      width={680}
      title={material ? `Edit ${material.code}` : 'New material'}
      okText={material ? 'Save changes' : 'Add to catalogue'}
      confirmLoading={saving}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        void form.validateFields().then(async (values) => {
          setSaving(true);
          const input = {
            description: values.description.trim(),
            specification: clean(values.specification),
            uom: values.uom.trim().toUpperCase(),
            categoryId: values.categoryId,
            hsnCode: clean(values.hsnCode),
            gstRate: values.gstRate ?? null,
            aliases: (values.aliases ?? []).map((item) => item.trim()).filter(Boolean),
            status: values.active ? ('ACTIVE' as const) : ('INACTIVE' as const),
          };
          try {
            if (material) {
              await updateMaterial(material.id, input);
              void message.success(`${material.code} updated.`);
              onSaved();
            } else {
              const result = await createMaterial(input);
              void message.success(`${result.material.code} added to the catalogue.`);
              if (result.similar.length > 0) {
                setSimilar(result.similar);
                onSaved();
                return;
              }
              onSaved();
              onClose();
              return;
            }
            onClose();
          } catch (reason) {
            void message.error(readApiError(reason, 'Unable to save the material.'));
          } finally {
            setSaving(false);
          }
        });
      }}
    >
      {similar.length > 0 ? (
        <Alert
          className="mb-4"
          type="warning"
          showIcon
          title="Saved. Similar items already exist — check this is not a duplicate"
          description={
            <ul className="m-0 pl-4">
              {similar.map((item) => (
                <li key={item.id}>
                  {item.code} · {item.description}
                  {item.specification ? ` · ${item.specification}` : ''} · {item.uom}
                </li>
              ))}
            </ul>
          }
        />
      ) : null}
      <Form form={form} layout="vertical" requiredMark="optional">
        <Form.Item name="description" label="Description" rules={[{ required: true, min: 2, message: 'Describe the material.' }]}>
          <Input maxLength={300} placeholder="e.g. Gypsum board ceiling" />
        </Form.Item>
        <Form.Item name="specification" label="Specification">
          <Input.TextArea rows={2} maxLength={1000} placeholder="Size, grade, make, finish" />
        </Form.Item>
        <div className="grid gap-x-3 md:grid-cols-3">
          <Form.Item name="uom" label="Unit" rules={[{ required: true, message: 'Choose a unit.' }]}>
            <AutoComplete options={COMMON_UOMS.map((value) => ({ value }))} filterOption placeholder="SQM" />
          </Form.Item>
          <Form.Item name="hsnCode" label="HSN / SAC" rules={[{ pattern: /^\d{4}(\d{2})?(\d{2})?$/, message: '4, 6 or 8 digits.' }]}>
            <Input maxLength={8} inputMode="numeric" />
          </Form.Item>
          <Form.Item name="gstRate" label="GST %">
            <Select allowClear options={GST_RATES.map((value) => ({ value, label: `${value}%` }))} />
          </Form.Item>
        </div>
        <Form.Item name="categoryId" label="Category" rules={[{ required: true, message: 'Choose a category.' }]}>
          <Select
            showSearch
            optionFilterProp="label"
            options={categoryOptions}
            onSearch={setCategorySearch}
            onChange={(value: string) => {
              if (!value.startsWith(ADD_PREFIX)) return;
              const name = value.slice(ADD_PREFIX.length);
              void createCategory(name)
                .then((result) => {
                  onCategoriesChanged();
                  form.setFieldValue('categoryId', result.category.id);
                  setCategorySearch('');
                })
                .catch((reason: unknown) => {
                  form.setFieldValue('categoryId', undefined);
                  void message.error(readApiError(reason, 'Unable to add the category.'));
                });
            }}
          />
        </Form.Item>
        <Form.Item name="aliases" label="Search aliases" extra="Other names people use for this item. Press Enter after each.">
          <Select mode="tags" tokenSeparators={[',']} open={false} suffixIcon={null} />
        </Form.Item>
        {material ? (
          <Form.Item name="active" label="Active" valuePropName="checked" extra="Inactive items stay on existing BOQs but cannot be added to new lines.">
            <Switch />
          </Form.Item>
        ) : null}
      </Form>
    </Modal>
  );
}

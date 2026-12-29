import { ArrowLeftOutlined } from '@ant-design/icons';
import { EMPLOYMENT_TYPE_LABELS, EMPLOYMENT_TYPES, type EmployeeDetail, type EmployeeInput, type EmployeeListItem, type HrMasters } from '@sipl/shared';
import { Alert, Button, Card, Form, Input, Select, message } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { todayIso } from '@/modules/leads/format';
import { createEmployee, fetchEmployee, fetchEmployees, fetchHrMasters, fetchLinkableUsers, updateEmployee } from '@/modules/hr/services/hr-api';

type Values = Omit<EmployeeInput, 'lastName' | 'email' | 'mobile' | 'dateOfBirth' | 'gender' | 'address' | 'emergencyContact' | 'userId'> & {
  lastName?: string;
  email?: string;
  mobile?: string;
  dateOfBirth?: string;
  gender?: string;
  address?: string;
  emergencyContact?: string;
  userId?: string;
};
const clean = (value: string | undefined) => (value && value.trim() ? value.trim() : null);

/** Add an employee, or edit the profile of one. Department, designation and manager change through Transfer / role change. */
export function EmployeeFormPage() {
  const { employeeId } = useParams();
  const editing = Boolean(employeeId);
  const navigate = useNavigate();
  const [form] = Form.useForm<Values>();
  const [masters, setMasters] = useState<HrMasters | null>(null);
  const [people, setPeople] = useState<EmployeeListItem[]>([]);
  const [logins, setLogins] = useState<{ id: string; email: string; name: string }[]>([]);
  const [current, setCurrent] = useState<EmployeeDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchHrMasters().then(setMasters).catch(() => undefined);
    void fetchEmployees({ status: 'ACTIVE', pageSize: 100 }).then((result) => setPeople(result.employees)).catch(() => undefined);
    void fetchLinkableUsers().then(setLogins).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!employeeId) {
      form.setFieldsValue({ employmentType: 'PERMANENT', joiningDate: todayIso() });
      return;
    }
    void fetchEmployee(employeeId)
      .then((detail) => {
        setCurrent(detail);
        const e = detail.employee;
        form.setFieldsValue({
          firstName: e.firstName,
          lastName: e.lastName ?? '',
          email: e.email ?? '',
          mobile: e.mobile ?? '',
          dateOfBirth: e.dateOfBirth ?? '',
          gender: e.gender ?? '',
          address: e.address ?? '',
          emergencyContact: e.emergencyContact ?? '',
          employmentType: e.employmentType,
          joiningDate: e.joiningDate,
          ...(e.user ? { userId: e.user.id } : {}),
        });
      })
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to open this employee.')));
  }, [employeeId, form]);

  const loginOptions = [
    ...(current?.employee.user ? [{ value: current.employee.user.id, label: `${current.employee.user.name} (${current.employee.user.email})` }] : []),
    ...logins.map((user) => ({ value: user.id, label: `${user.name} (${user.email})` })),
  ];

  const submit = async (values: Values) => {
    setBusy(true);
    setError(null);
    const input: EmployeeInput = {
      firstName: values.firstName.trim(),
      lastName: clean(values.lastName),
      email: clean(values.email),
      mobile: clean(values.mobile),
      dateOfBirth: clean(values.dateOfBirth),
      gender: clean(values.gender),
      address: clean(values.address),
      emergencyContact: clean(values.emergencyContact),
      employmentType: values.employmentType,
      userId: values.userId ?? null,
      joiningDate: values.joiningDate,
      ...(editing ? {} : { departmentId: values.departmentId ?? null, designationId: values.designationId ?? null, managerId: values.managerId ?? null }),
    };
    try {
      const saved = editing ? await updateEmployee(employeeId!, input) : await createEmployee(input);
      void message.success(editing ? 'Profile saved.' : `${saved.employee.code} added.`);
      navigate(`/hr/employees/${saved.employee.id}`);
    } catch (reason) {
      setError(readApiError(reason, 'Unable to save the employee.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageTitle
        title={editing ? `Edit ${current?.employee.name ?? 'employee'}` : 'Add employee'}
        subtitle={editing ? current?.employee.code : 'The employee code is assigned automatically. Link a login so they can punch and apply for leave.'}
        actions={
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(editing ? `/hr/employees/${employeeId}` : '/hr')}>
            Back
          </Button>
        }
      />
      {error ? <Alert type="error" showIcon title={error} /> : null}
      <Form form={form} layout="vertical" onFinish={(values) => void submit(values)}>
        <Card title="Profile">
          <div className="grid gap-x-4 md:grid-cols-3">
            <Form.Item name="firstName" label="First name" rules={[{ required: true, message: 'Enter the first name.' }]}>
              <Input maxLength={100} />
            </Form.Item>
            <Form.Item name="lastName" label="Last name">
              <Input maxLength={100} />
            </Form.Item>
            <Form.Item name="employmentType" label="Employment type" rules={[{ required: true }]}>
              <Select options={EMPLOYMENT_TYPES.map((value) => ({ value, label: EMPLOYMENT_TYPE_LABELS[value] }))} />
            </Form.Item>
            <Form.Item name="email" label="Email" rules={[{ type: 'email', message: 'Enter a valid email.' }]}>
              <Input maxLength={255} />
            </Form.Item>
            <Form.Item name="mobile" label="Mobile">
              <Input maxLength={30} />
            </Form.Item>
            <Form.Item name="joiningDate" label="Joining date" rules={[{ required: true, message: 'Enter the joining date.' }]}>
              <Input type="date" />
            </Form.Item>
            <Form.Item name="dateOfBirth" label="Date of birth">
              <Input type="date" max={todayIso()} />
            </Form.Item>
            <Form.Item name="gender" label="Gender">
              <Select allowClear options={['Female', 'Male', 'Other'].map((value) => ({ value, label: value }))} />
            </Form.Item>
            <Form.Item name="emergencyContact" label="Emergency contact">
              <Input maxLength={200} placeholder="Name and phone" />
            </Form.Item>
            <Form.Item name="address" label="Address" className="md:col-span-2">
              <Input.TextArea rows={2} maxLength={500} />
            </Form.Item>
            <Form.Item name="userId" label="Login (company member)" extra="Roles and permissions stay with the login; designation is separate.">
              <Select allowClear showSearch optionFilterProp="label" options={loginOptions} placeholder="No login" />
            </Form.Item>
          </div>
        </Card>
        {!editing ? (
          <Card title="Placement" className="mt-4">
            <div className="grid gap-x-4 md:grid-cols-3">
              <Form.Item name="departmentId" label="Department">
                <Select allowClear options={(masters?.departments ?? []).filter((item) => item.status === 'ACTIVE').map((item) => ({ value: item.id, label: item.name }))} />
              </Form.Item>
              <Form.Item name="designationId" label="Designation">
                <Select allowClear options={(masters?.designations ?? []).filter((item) => item.status === 'ACTIVE').map((item) => ({ value: item.id, label: item.name }))} />
              </Form.Item>
              <Form.Item name="managerId" label="Reporting manager">
                <Select allowClear showSearch optionFilterProp="label" options={people.map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))} />
              </Form.Item>
            </div>
            <p className="text-xs text-slate-500">Sites are assigned from the employee page after saving.</p>
          </Card>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={() => navigate(-1)}>Cancel</Button>
          <Button type="primary" htmlType="submit" loading={busy}>
            {editing ? 'Save profile' : 'Add employee'}
          </Button>
        </div>
      </Form>
    </div>
  );
}

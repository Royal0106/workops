import { useEffect, useState } from 'react';
import { Alert, App, Button, Card, Form, Input, Modal, Space, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { EditOutlined, PlusOutlined } from '@ant-design/icons';
import { Link } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { useCustomers, useSave } from '../api/hooks';
import type { Customer } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { CompanySelect } from '../components/CompanySelect';
import { PageHeader } from '../components/PageHeader';

type CustomerForm = { companyId?: string; fullName: string; email?: string; phone?: string; address?: string };

function CustomerModal({ open, customer, onClose }: { open: boolean; customer?: Customer; onClose: () => void }) {
  const { message } = App.useApp();
  const { hasRole } = useAuth();
  const [form] = Form.useForm<CustomerForm>();
  const save = useSave<CustomerForm>(customer ? 'patch' : 'post', customer ? `/customers/${customer.id}` : '/customers', ['customers']);

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    if (customer) {
      form.setFieldsValue({ fullName: customer.fullName, email: customer.email ?? '', phone: customer.phone ?? '', address: customer.address ?? '' });
    }
  }, [open, customer, form]);

  const onOk = async () => {
    const values = await form.validateFields();
    try {
      await save.mutateAsync(values);
      message.success(customer ? 'Customer updated' : 'Customer created');
      onClose();
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  return (
    <Modal open={open} title={customer ? 'Edit customer' : 'New customer'} onOk={onOk} onCancel={onClose} confirmLoading={save.isPending} okText={customer ? 'Save' : 'Create'} destroyOnHidden>
      <Form form={form} layout="vertical">
        {!customer && hasRole('CORPORATE_ADMIN') && (
          <Form.Item name="companyId" label="Company" rules={[{ required: true, message: 'Select a company' }]}>
            <CompanySelect allowClear={false} placeholder="Select a company" style={{ width: '100%' }} />
          </Form.Item>
        )}
        <Form.Item name="fullName" label="Name" rules={[{ required: true, whitespace: true, max: 150 }]}>
          <Input />
        </Form.Item>
        <Form.Item name="email" label="Email" rules={[{ type: 'email' }, { max: 254 }]}>
          <Input />
        </Form.Item>
        <Form.Item name="phone" label="Phone" rules={[{ max: 40 }]}>
          <Input />
        </Form.Item>
        <Form.Item name="address" label="Address" rules={[{ max: 300 }]}>
          <Input />
        </Form.Item>
      </Form>
    </Modal>
  );
}

export function CustomersPage() {
  const { hasRole } = useAuth();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState<string>();
  const [companyId, setCompanyId] = useState<string>();
  const [modal, setModal] = useState<{ open: boolean; customer?: Customer }>({ open: false });
  const { data, isFetching, error } = useCustomers({ page, pageSize, search, companyId });

  const columns: ColumnsType<Customer> = [
    { title: 'Name', dataIndex: 'fullName', render: (name, c) => <Link to={`/properties?customerId=${c.id}`}>{name}</Link> },
    { title: 'Email', dataIndex: 'email', responsive: ['md'], render: (v) => v ?? '—' },
    { title: 'Phone', dataIndex: 'phone', responsive: ['sm'], render: (v) => v ?? '—' },
    { title: 'Address', dataIndex: 'address', responsive: ['lg'], render: (v) => v ?? '—' },
    { title: 'Properties', key: 'props', width: 100, responsive: ['md'], render: (_, c) => c._count.properties },
    ...(hasRole('CORPORATE_ADMIN') ? [{ title: 'Company', key: 'company', responsive: ['xl' as const], render: (_: unknown, c: Customer) => c.company.name }] : []),
    {
      title: '',
      key: 'actions',
      width: 60,
      render: (_, c) => <Button type="text" icon={<EditOutlined />} aria-label={`Edit ${c.fullName}`} onClick={() => setModal({ open: true, customer: c })} />,
    },
  ];

  return (
    <>
      <PageHeader title="Customers" extra={<Button type="primary" icon={<PlusOutlined />} onClick={() => setModal({ open: true })}>New customer</Button>} />
      <Card>
        <Space wrap style={{ marginBottom: 16 }}>
          <Input.Search allowClear placeholder="Search name, email, phone" onSearch={(v) => { setSearch(v.trim() || undefined); setPage(1); }} style={{ width: 260 }} aria-label="Search customers" />
          <CompanySelect value={companyId} onChange={(v) => { setCompanyId(v); setPage(1); }} />
        </Space>
        {error && <Alert type="error" showIcon title={errorMessage(error)} style={{ marginBottom: 16 }} />}
        <Table
          rowKey="id"
          columns={columns}
          dataSource={data?.items}
          loading={isFetching}
          scroll={{ x: 'max-content' }}
          pagination={{ current: page, pageSize, total: data?.total, showSizeChanger: true, onChange: (p, s) => { setPage(p); setPageSize(s); }, showTotal: (t) => `${t} customers` }}
        />
        <Typography.Text type="secondary">Tip: select a customer to see their properties.</Typography.Text>
      </Card>
      <CustomerModal open={modal.open} customer={modal.customer} onClose={() => setModal({ open: false })} />
    </>
  );
}

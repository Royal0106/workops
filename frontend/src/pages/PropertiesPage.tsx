import { useEffect, useState } from 'react';
import { Alert, App, Button, Card, Col, Form, Input, Modal, Row, Select, Space, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { EditOutlined, PlusOutlined } from '@ant-design/icons';
import { Link, useSearchParams } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { useCustomers, useDebouncedValue, useProperties, useSave } from '../api/hooks';
import type { Property } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { CompanySelect } from '../components/CompanySelect';
import { PageHeader } from '../components/PageHeader';

type PropertyForm = { customerId: string; name: string; address: string; city?: string; state?: string; postalCode?: string; description?: string };

function PropertyModal({ open, property, onClose }: { open: boolean; property?: Property; onClose: () => void }) {
  const { message } = App.useApp();
  const { user, hasRole } = useAuth();
  const [form] = Form.useForm<PropertyForm>();
  const [companyId, setCompanyId] = useState<string | undefined>();
  const [customerSearch, setCustomerSearch] = useState('');
  const debouncedCustomerSearch = useDebouncedValue(customerSearch);
  const effectiveCompany = property?.companyId ?? companyId ?? user?.companyId ?? undefined;
  // Only customers of the property's company are offered (the API/DB would reject others anyway).
  const customers = useCustomers(
    { companyId: effectiveCompany, pageSize: 100, search: debouncedCustomerSearch || undefined },
    open && !!effectiveCompany,
  );
  const customerOptions = (customers.data?.items ?? []).map((c) => ({ value: c.id, label: c.fullName }));
  if (property && !customerOptions.some((option) => option.value === property.customerId)) {
    customerOptions.unshift({ value: property.customerId, label: property.customer.fullName });
  }
  const save = useSave<PropertyForm>(property ? 'patch' : 'post', property ? `/properties/${property.id}` : '/properties', ['properties', 'customers']);

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    setCustomerSearch('');
    setCompanyId(undefined);
    if (property) {
      form.setFieldsValue({
        customerId: property.customerId, name: property.name, address: property.address,
        city: property.city ?? '', state: property.state ?? '', postalCode: property.postalCode ?? '', description: property.description ?? '',
      });
    }
  }, [open, property, form]);

  const onOk = async () => {
    const values = await form.validateFields();
    try {
      await save.mutateAsync(values);
      message.success(property ? 'Property updated' : 'Property created');
      onClose();
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  return (
    <Modal open={open} title={property ? 'Edit property' : 'New property'} onOk={onOk} onCancel={onClose} confirmLoading={save.isPending} okText={property ? 'Save' : 'Create'} destroyOnHidden width={600}>
      <Form form={form} layout="vertical">
        {!property && hasRole('CORPORATE_ADMIN') && (
          <Form.Item label="Company" required>
            <CompanySelect value={companyId} allowClear={false} placeholder="Select a company" style={{ width: '100%' }} onChange={(v) => { setCompanyId(v); setCustomerSearch(''); form.setFieldValue('customerId', undefined); }} />
          </Form.Item>
        )}
        <Form.Item name="customerId" label="Customer" rules={[{ required: true, message: 'Select a customer' }]}>
          <Select
            showSearch
            filterOption={false}
            onSearch={setCustomerSearch}
            disabled={!effectiveCompany}
            loading={customers.isFetching}
            placeholder={effectiveCompany ? 'Search customers' : 'Select a company first'}
            options={customerOptions}
          />
        </Form.Item>
        <Form.Item name="name" label="Name" rules={[{ required: true, whitespace: true, max: 150 }]}><Input /></Form.Item>
        <Form.Item name="address" label="Address" rules={[{ required: true, whitespace: true, max: 300 }]}><Input /></Form.Item>
        <Row gutter={12}>
          <Col xs={24} sm={10}><Form.Item name="city" label="City" rules={[{ max: 100 }]}><Input /></Form.Item></Col>
          <Col xs={12} sm={7}><Form.Item name="state" label="State" rules={[{ max: 100 }]}><Input /></Form.Item></Col>
          <Col xs={12} sm={7}><Form.Item name="postalCode" label="Postal code" rules={[{ max: 20 }]}><Input /></Form.Item></Col>
        </Row>
        <Form.Item name="description" label="Description" rules={[{ max: 5000 }]}><Input.TextArea rows={3} /></Form.Item>
      </Form>
    </Modal>
  );
}

export function PropertiesPage() {
  const { hasRole } = useAuth();
  const [params, setParams] = useSearchParams();
  const customerId = params.get('customerId') ?? undefined;
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState<string>();
  const [companyId, setCompanyId] = useState<string>();
  const [modal, setModal] = useState<{ open: boolean; property?: Property }>({ open: false });
  const { data, isFetching, error } = useProperties({ page, pageSize, search, companyId, customerId });

  const columns: ColumnsType<Property> = [
    { title: 'Name', dataIndex: 'name', render: (name, p) => <Link to={`/work-orders?search=${encodeURIComponent(p.name)}`}>{name}</Link> },
    { title: 'Address', key: 'address', responsive: ['sm'], render: (_, p) => [p.address, p.city, p.state, p.postalCode].filter(Boolean).join(', ') },
    { title: 'Customer', key: 'customer', responsive: ['md'], render: (_, p) => p.customer.fullName },
    { title: 'Work orders', key: 'wo', width: 110, responsive: ['lg'], render: (_, p) => p._count.workOrders },
    ...(hasRole('CORPORATE_ADMIN') ? [{ title: 'Company', key: 'company', responsive: ['xl' as const], render: (_: unknown, p: Property) => p.company.name }] : []),
    { title: '', key: 'actions', width: 60, render: (_, p) => <Button type="text" icon={<EditOutlined />} aria-label={`Edit ${p.name}`} onClick={() => setModal({ open: true, property: p })} /> },
  ];

  return (
    <>
      <PageHeader title="Properties" extra={<Button type="primary" icon={<PlusOutlined />} onClick={() => setModal({ open: true })}>New property</Button>} />
      <Card>
        <Space wrap style={{ marginBottom: 16 }}>
          <Input.Search allowClear placeholder="Search name, address, city" onSearch={(v) => { setSearch(v.trim() || undefined); setPage(1); }} style={{ width: 260 }} aria-label="Search properties" />
          <CompanySelect value={companyId} onChange={(v) => { setCompanyId(v); setPage(1); }} />
          {customerId && (
            <Tag closable onClose={() => { params.delete('customerId'); setParams(params, { replace: true }); }}>
              Filtered by customer
            </Tag>
          )}
        </Space>
        {error && <Alert type="error" showIcon title={errorMessage(error)} style={{ marginBottom: 16 }} />}
        <Table
          rowKey="id"
          columns={columns}
          dataSource={data?.items}
          loading={isFetching}
          scroll={{ x: 'max-content' }}
          pagination={{ current: page, pageSize, total: data?.total, showSizeChanger: true, onChange: (p, s) => { setPage(p); setPageSize(s); }, showTotal: (t) => `${t} properties` }}
        />
      </Card>
      <PropertyModal open={modal.open} property={modal.property} onClose={() => setModal({ open: false })} />
    </>
  );
}

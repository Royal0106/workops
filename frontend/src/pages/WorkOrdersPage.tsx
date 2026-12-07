import { useState } from 'react';
import { Alert, Button, Card, Input, Select, Space, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { PlusOutlined } from '@ant-design/icons';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { useWorkOrders } from '../api/hooks';
import { PRIORITIES, STATUSES, type WorkOrder, type WorkOrderPriority, type WorkOrderStatus } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { CompanySelect } from '../components/CompanySelect';
import { PageHeader } from '../components/PageHeader';
import { formatDate, label, PriorityTag, StatusTag } from '../components/Tags';
import { WorkOrderFormModal } from './WorkOrderFormModal';

export function WorkOrdersPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('CORPORATE_ADMIN', 'COMPANY_ADMIN');
  const isCorporate = hasRole('CORPORATE_ADMIN');
  const navigate = useNavigate();
  // Filters live in the URL so they survive reloads and can be linked from the dashboard.
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);

  const filters = {
    page: Number(params.get('page') ?? 1),
    pageSize: Number(params.get('pageSize') ?? 20),
    status: (params.get('status') as WorkOrderStatus) || undefined,
    priority: (params.get('priority') as WorkOrderPriority) || undefined,
    companyId: params.get('companyId') || undefined,
    search: params.get('search') || undefined,
    unassigned: params.get('unassigned') === 'true' || undefined,
  };
  const { data, isFetching, error } = useWorkOrders(filters);

  const setFilter = (key: string, value: string | number | undefined) => {
    const next = new URLSearchParams(params);
    if (value === undefined || value === '') next.delete(key);
    else next.set(key, String(value));
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  };

  const columns: ColumnsType<WorkOrder> = [
    { title: 'Title', dataIndex: 'title', render: (t, w) => <Link to={`/work-orders/${w.id}`}>{t}</Link> },
    { title: 'Status', dataIndex: 'status', width: 130, render: (s) => <StatusTag status={s} /> },
    { title: 'Priority', dataIndex: 'priority', width: 110, render: (p) => <PriorityTag priority={p} />, responsive: ['sm'] },
    { title: 'Scheduled', dataIndex: 'scheduledDate', width: 120, render: formatDate, responsive: ['md'] },
    {
      title: 'Property',
      key: 'property',
      responsive: ['md'],
      render: (_, w) => (
        <>
          {w.property.name}
          <br />
          <Typography.Text type="secondary">{w.property.customer.fullName}</Typography.Text>
        </>
      ),
    },
    { title: 'Technician', key: 'tech', responsive: ['lg'], render: (_, w) => w.assignedTechnician?.fullName ?? <Typography.Text type="secondary">Unassigned</Typography.Text> },
    ...(isCorporate ? [{ title: 'Company', key: 'company', responsive: ['xl' as const], render: (_: unknown, w: WorkOrder) => w.company.name }] : []),
  ];

  return (
    <>
      <PageHeader
        title={isAdmin ? 'Work orders' : 'My work orders'}
        extra={isAdmin && <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>New work order</Button>}
      />
      <Card>
        <Space wrap style={{ marginBottom: 16 }}>
          <Input.Search
            allowClear
            placeholder="Search title, property, customer"
            defaultValue={filters.search}
            onSearch={(v) => setFilter('search', v.trim())}
            style={{ width: 260 }}
            aria-label="Search work orders"
          />
          <Select
            allowClear
            placeholder="Status"
            style={{ width: 150 }}
            value={filters.status}
            onChange={(v) => setFilter('status', v)}
            options={STATUSES.map((s) => ({ value: s, label: label(s) }))}
            aria-label="Filter by status"
          />
          <Select
            allowClear
            placeholder="Priority"
            style={{ width: 130 }}
            value={filters.priority}
            onChange={(v) => setFilter('priority', v)}
            options={PRIORITIES.map((p) => ({ value: p, label: label(p) }))}
            aria-label="Filter by priority"
          />
          {isAdmin && (
            <Select
              allowClear
              placeholder="Assignment"
              style={{ width: 150 }}
              value={filters.unassigned ? 'true' : undefined}
              onChange={(v) => setFilter('unassigned', v)}
              options={[{ value: 'true', label: 'Unassigned only' }]}
              aria-label="Filter by assignment"
            />
          )}
          <CompanySelect value={filters.companyId} onChange={(v) => setFilter('companyId', v)} />
        </Space>
        {error && <Alert type="error" showIcon title={errorMessage(error)} style={{ marginBottom: 16 }} />}
        <Table
          rowKey="id"
          size="middle"
          columns={columns}
          dataSource={data?.items}
          loading={isFetching}
          onRow={(w) => ({ onDoubleClick: () => navigate(`/work-orders/${w.id}`) })}
          pagination={{
            current: filters.page,
            pageSize: filters.pageSize,
            total: data?.total,
            showSizeChanger: true,
            showTotal: (total) => `${total} work orders`,
            onChange: (page, pageSize) => {
              const next = new URLSearchParams(params);
              next.set('page', String(page));
              next.set('pageSize', String(pageSize));
              setParams(next, { replace: true });
            },
          }}
          scroll={{ x: 'max-content' }}
        />
      </Card>
      {isAdmin && <WorkOrderFormModal open={creating} onClose={() => setCreating(false)} />}
    </>
  );
}

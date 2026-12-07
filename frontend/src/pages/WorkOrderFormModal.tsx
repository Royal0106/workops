import { useEffect, useState } from 'react';
import { App, DatePicker, Form, Input, Modal, Select } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { errorMessage } from '../api/client';
import { useDebouncedValue, useProperties, useSave, useTechnicians } from '../api/hooks';
import { PRIORITIES, STATUSES, type WorkOrder, type WorkOrderPriority, type WorkOrderStatus } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { CompanySelect } from '../components/CompanySelect';
import { label } from '../components/Tags';

interface FormValues {
  companyId?: string;
  propertyId: string;
  title: string;
  description: string;
  priority: WorkOrderPriority;
  status?: WorkOrderStatus;
  scheduledDate?: Dayjs | null;
  assignedTechnicianId?: string | null;
  completionNotes?: string;
}

/** Create or edit (admins). Property and technician options are limited to the selected company. */
export function WorkOrderFormModal({ open, workOrder, onClose }: { open: boolean; workOrder?: WorkOrder; onClose: () => void }) {
  const { message } = App.useApp();
  const { user, hasRole } = useAuth();
  const isCorporate = hasRole('CORPORATE_ADMIN');
  const [form] = Form.useForm<FormValues>();
  const [companyId, setCompanyId] = useState<string | undefined>(workOrder?.companyId ?? user?.companyId ?? undefined);
  const [propertySearch, setPropertySearch] = useState('');
  const debouncedPropertySearch = useDebouncedValue(propertySearch);
  const status = Form.useWatch('status', form);
  const effectiveCompany = workOrder?.companyId ?? companyId;

  const properties = useProperties(
    { companyId: effectiveCompany, pageSize: 100, search: debouncedPropertySearch || undefined },
    open && !!effectiveCompany,
  );
  const propertyOptions = (properties.data?.items ?? []).map((p) => ({ value: p.id, label: `${p.name} — ${p.customer.fullName}` }));
  if (workOrder && !propertyOptions.some((option) => option.value === workOrder.propertyId)) {
    propertyOptions.unshift({ value: workOrder.propertyId, label: `${workOrder.property.name} — ${workOrder.property.customer.fullName}` });
  }
  const technicians = useTechnicians(effectiveCompany, open && !!effectiveCompany);
  const save = useSave<Record<string, unknown>, WorkOrder>(
    workOrder ? 'patch' : 'post',
    workOrder ? `/work-orders/${workOrder.id}` : '/work-orders',
    ['work-orders', 'work-order'],
  );

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    setPropertySearch('');
    setCompanyId(workOrder?.companyId ?? user?.companyId ?? undefined);
    if (workOrder) {
      form.setFieldsValue({
        propertyId: workOrder.propertyId,
        title: workOrder.title,
        description: workOrder.description,
        priority: workOrder.priority,
        status: workOrder.status,
        scheduledDate: workOrder.scheduledDate ? dayjs(workOrder.scheduledDate.slice(0, 10)) : null,
        assignedTechnicianId: workOrder.assignedTechnicianId,
        completionNotes: workOrder.completionNotes ?? undefined,
      });
    }
  }, [open, workOrder, form, user?.companyId]);

  const onOk = async () => {
    const values = await form.validateFields();
    const body: Record<string, unknown> = {
      propertyId: values.propertyId,
      title: values.title,
      description: values.description,
      priority: values.priority,
      scheduledDate: values.scheduledDate ? values.scheduledDate.format('YYYY-MM-DD') : null,
      assignedTechnicianId: values.assignedTechnicianId ?? null,
    };
    if (workOrder) {
      if (values.status !== workOrder.status) body.status = values.status;
      if (values.status === 'COMPLETED') body.completionNotes = values.completionNotes;
    } else if (isCorporate) {
      body.companyId = companyId;
    }
    try {
      await save.mutateAsync(body);
      message.success(workOrder ? 'Work order updated' : 'Work order created');
      onClose();
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  return (
    <Modal
      open={open}
      title={workOrder ? 'Edit work order' : 'New work order'}
      onCancel={onClose}
      onOk={onOk}
      okText={workOrder ? 'Save' : 'Create'}
      confirmLoading={save.isPending}
      destroyOnHidden
      width={640}
    >
      <Form form={form} layout="vertical" initialValues={{ priority: 'MEDIUM' }}>
        {isCorporate && !workOrder && (
          <Form.Item label="Company" required>
            <CompanySelect
              value={companyId}
              allowClear={false}
              placeholder="Select a company"
              style={{ width: '100%' }}
              onChange={(v) => {
                setCompanyId(v);
                setPropertySearch('');
                form.setFieldsValue({ propertyId: undefined, assignedTechnicianId: undefined });
              }}
            />
          </Form.Item>
        )}
        <Form.Item name="propertyId" label="Property" rules={[{ required: true, message: 'Select a property' }]}>
          <Select
            showSearch
            filterOption={false}
            onSearch={setPropertySearch}
            disabled={!effectiveCompany}
            loading={properties.isFetching}
            placeholder={effectiveCompany ? 'Search properties' : 'Select a company first'}
            options={propertyOptions}
          />
        </Form.Item>
        <Form.Item name="title" label="Title" rules={[{ required: true, whitespace: true, max: 200 }]}>
          <Input />
        </Form.Item>
        <Form.Item name="description" label="Description" rules={[{ required: true, whitespace: true, max: 5000 }]}>
          <Input.TextArea rows={3} />
        </Form.Item>
        <Form.Item name="priority" label="Priority" rules={[{ required: true }]}>
          <Select options={PRIORITIES.map((p) => ({ value: p, label: label(p) }))} />
        </Form.Item>
        <Form.Item
          name="scheduledDate"
          label="Scheduled date"
          rules={[{ required: status === 'SCHEDULED', message: 'Select a date for scheduled work' }]}
        >
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="assignedTechnicianId" label="Technician">
          <Select
            allowClear
            disabled={!effectiveCompany}
            loading={technicians.isLoading}
            placeholder="Unassigned"
            options={(technicians.data ?? []).map((t) => ({ value: t.id, label: t.fullName }))}
          />
        </Form.Item>
        {workOrder && (
          <Form.Item name="status" label="Status">
            <Select options={STATUSES.map((s) => ({ value: s, label: label(s) }))} />
          </Form.Item>
        )}
        {workOrder && status === 'COMPLETED' && (
          <Form.Item name="completionNotes" label="Completion notes" rules={[{ required: true, whitespace: true, message: 'Required to complete' }]}>
            <Input.TextArea rows={3} />
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
}

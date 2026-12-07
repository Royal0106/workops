import { useEffect, useState } from 'react';
import { Alert, App, Button, Card, Col, Descriptions, Form, Input, Result, Row, Skeleton, Space, Steps, Typography } from 'antd';
import { ArrowLeftOutlined, CheckOutlined, EditOutlined, PlayCircleOutlined, SaveOutlined } from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import { errorMessage } from '../api/client';
import { useSave, useWorkOrder } from '../api/hooks';
import { STATUSES, type WorkOrder, type WorkOrderStatus } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { PageHeader } from '../components/PageHeader';
import { formatDate, formatDateTime, label, PriorityTag, StatusTag } from '../components/Tags';
import { WorkOrderFormModal } from './WorkOrderFormModal';

interface ProgressBody { status?: WorkOrderStatus; technicianNotes?: string | null; completionNotes?: string | null }

export function WorkOrderDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const { hasRole } = useAuth();
  const isAdmin = hasRole('CORPORATE_ADMIN', 'COMPANY_ADMIN');
  const { data: wo, isLoading, error } = useWorkOrder(id);
  const [editing, setEditing] = useState(false);
  const [form] = Form.useForm<{ technicianNotes?: string; completionNotes?: string }>();
  const progress = useSave<ProgressBody, WorkOrder>('patch', `/work-orders/${id}/progress`, ['work-orders', 'work-order']);

  useEffect(() => {
    if (wo) form.setFieldsValue({ technicianNotes: wo.technicianNotes ?? '', completionNotes: wo.completionNotes ?? '' });
  }, [wo, form]);

  if (isLoading) return <Skeleton active paragraph={{ rows: 10 }} />;
  if (axios.isAxiosError(error) && error.response?.status === 404) {
    return <Result status="404" title="Work order not found" subTitle="It does not exist or you do not have access to it." extra={<Button onClick={() => navigate('/work-orders')}>Back to list</Button>} />;
  }
  if (error || !wo) return <Alert type="error" showIcon title={errorMessage(error)} />;

  const completed = wo.status === 'COMPLETED';
  const submit = async (body: ProgressBody, success: string) => {
    try {
      await progress.mutateAsync(body);
      message.success(success);
    } catch (e) {
      message.error(errorMessage(e));
    }
  };
  const saveNotes = async () => {
    const { technicianNotes } = await form.validateFields(['technicianNotes']);
    await submit({ technicianNotes: technicianNotes ?? null }, 'Notes saved');
  };
  const start = () => submit({ status: 'IN_PROGRESS', technicianNotes: form.getFieldValue('technicianNotes') || null }, 'Work started');
  const complete = async () => {
    const values = await form.validateFields();
    await submit({ status: 'COMPLETED', technicianNotes: values.technicianNotes || null, completionNotes: values.completionNotes }, 'Work order completed');
  };

  const canStart = !completed && wo.status !== 'IN_PROGRESS';
  const canComplete = wo.status === 'IN_PROGRESS' || (isAdmin && !completed);
  const address = [wo.property.address, wo.property.city, wo.property.state, wo.property.postalCode].filter(Boolean).join(', ');

  return (
    <>
      <PageHeader
        title={
          <Space wrap>
            <Button type="text" icon={<ArrowLeftOutlined />} aria-label="Back" onClick={() => navigate(-1)} />
            {wo.title}
          </Space>
        }
        extra={isAdmin && <Button icon={<EditOutlined />} onClick={() => setEditing(true)}>Edit / assign</Button>}
      />
      <Card style={{ marginBottom: 16 }}>
        <Steps
          size="small"
          current={STATUSES.indexOf(wo.status)}
          status={completed ? 'finish' : 'process'}
          items={STATUSES.map((s) => ({ title: label(s) }))}
          responsive
        />
      </Card>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card title="Details">
            <Descriptions column={{ xs: 1, sm: 2 }} size="small">
              <Descriptions.Item label="Status"><StatusTag status={wo.status} /></Descriptions.Item>
              <Descriptions.Item label="Priority"><PriorityTag priority={wo.priority} /></Descriptions.Item>
              <Descriptions.Item label="Scheduled">{formatDate(wo.scheduledDate)}</Descriptions.Item>
              <Descriptions.Item label="Technician">{wo.assignedTechnician?.fullName ?? 'Unassigned'}</Descriptions.Item>
              <Descriptions.Item label="Property">{wo.property.name}</Descriptions.Item>
              <Descriptions.Item label="Address">{address}</Descriptions.Item>
              <Descriptions.Item label="Customer">{wo.property.customer.fullName}</Descriptions.Item>
              <Descriptions.Item label="Contact">{[wo.property.customer.phone, wo.property.customer.email].filter(Boolean).join(' · ') || '—'}</Descriptions.Item>
              {hasRole('CORPORATE_ADMIN') && <Descriptions.Item label="Company">{wo.company.name}</Descriptions.Item>}
              <Descriptions.Item label="Created by">{wo.createdBy.fullName}</Descriptions.Item>
              <Descriptions.Item label="Created">{formatDateTime(wo.createdAt)}</Descriptions.Item>
              {wo.completedAt && <Descriptions.Item label="Completed">{formatDateTime(wo.completedAt)}</Descriptions.Item>}
            </Descriptions>
            <Typography.Title level={5}>Description</Typography.Title>
            <Typography.Paragraph style={{ whiteSpace: 'pre-wrap' }}>{wo.description}</Typography.Paragraph>
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card title="Field work">
            <Form form={form} layout="vertical" disabled={progress.isPending || (completed && !isAdmin)}>
              <Form.Item name="technicianNotes" label="Technician notes" rules={[{ max: 5000 }]}>
                <Input.TextArea rows={4} placeholder="Findings, parts used, follow-ups…" />
              </Form.Item>
              <Form.Item
                name="completionNotes"
                label="Completion notes"
                rules={[{ max: 5000 }, { required: false }]}
                extra={!completed ? 'Required when completing the work order.' : undefined}
              >
                <Input.TextArea rows={3} placeholder="What was done to resolve the issue" />
              </Form.Item>
              <Space wrap>
                <Button icon={<SaveOutlined />} onClick={saveNotes} loading={progress.isPending}>Save notes</Button>
                {canStart && <Button icon={<PlayCircleOutlined />} onClick={start}>Start work</Button>}
                {canComplete && (
                  <Button
                    type="primary"
                    icon={<CheckOutlined />}
                    onClick={async () => {
                      if (!form.getFieldValue('completionNotes')?.trim()) {
                        form.setFields([{ name: 'completionNotes', errors: ['Completion notes are required'] }]);
                        return;
                      }
                      await complete();
                    }}
                  >
                    Complete
                  </Button>
                )}
              </Space>
            </Form>
            {completed && !isAdmin && <Alert style={{ marginTop: 16 }} type="success" showIcon title="This work order is completed." />}
          </Card>
        </Col>
      </Row>
      {isAdmin && <WorkOrderFormModal open={editing} workOrder={wo} onClose={() => setEditing(false)} />}
    </>
  );
}

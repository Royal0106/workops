import { useState } from 'react';
import { Alert, Card, Col, Empty, List, Progress, Row, Skeleton, Space, Statistic, Typography } from 'antd';
import { AlertOutlined, CheckCircleOutlined, ClockCircleOutlined, HomeOutlined, TeamOutlined, ToolOutlined, UserDeleteOutlined } from '@ant-design/icons';
import { Link } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { useDashboard } from '../api/hooks';
import { PRIORITIES, STATUSES } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { CompanySelect } from '../components/CompanySelect';
import { PageHeader } from '../components/PageHeader';
import { formatDate, label, PriorityTag, StatusTag } from '../components/Tags';

const STATUS_STROKE = { NEW: '#1677ff', SCHEDULED: '#722ed1', IN_PROGRESS: '#fa8c16', COMPLETED: '#52c41a' } as const;

export function DashboardPage() {
  const { user, hasRole } = useAuth();
  const [companyId, setCompanyId] = useState<string>();
  const { data, isLoading, error } = useDashboard(companyId);
  const isAdmin = hasRole('CORPORATE_ADMIN', 'COMPANY_ADMIN');

  return (
    <>
      <PageHeader
        title={`Welcome, ${user?.fullName.split(' ')[0] ?? ''}`}
        extra={<CompanySelect value={companyId} onChange={setCompanyId} />}
      />
      {error && <Alert type="error" showIcon title={errorMessage(error)} style={{ marginBottom: 16 }} />}
      {isLoading || !data ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : (
        <Space orientation="vertical" size={16} style={{ width: '100%' }}>
          <Row gutter={[16, 16]}>
            <Col xs={12} md={8} xl={4}>
              <Card><Statistic title={isAdmin ? 'Work orders' : 'My work orders'} value={data.totalWorkOrders} prefix={<ToolOutlined />} /></Card>
            </Col>
            <Col xs={12} md={8} xl={4}>
              <Card><Statistic title="Open" value={data.totalWorkOrders - data.statusCounts.COMPLETED} prefix={<ClockCircleOutlined />} /></Card>
            </Col>
            <Col xs={12} md={8} xl={4}>
              <Card><Statistic title="Completed" value={data.statusCounts.COMPLETED} prefix={<CheckCircleOutlined />} styles={{ content: { color: '#3f8600' } }} /></Card>
            </Col>
            <Col xs={12} md={8} xl={4}>
              <Card><Statistic title="Overdue" value={data.overdue} prefix={<AlertOutlined />} styles={{ content: { color: data.overdue ? '#cf1322' : undefined } }} /></Card>
            </Col>
            {isAdmin && (
              <>
                <Col xs={12} md={8} xl={4}>
                  <Card><Statistic title="Unassigned" value={data.unassigned} prefix={<UserDeleteOutlined />} /></Card>
                </Col>
                <Col xs={12} md={8} xl={4}>
                  <Card>
                    <Statistic title="Customers / Properties" value={`${data.customers ?? 0} / ${data.properties ?? 0}`} prefix={<><TeamOutlined /> <HomeOutlined /></>} />
                  </Card>
                </Col>
              </>
            )}
          </Row>

          <Row gutter={[16, 16]}>
            <Col xs={24} lg={12}>
              <Card title="Work orders by status" style={{ height: '100%' }}>
                {STATUSES.map((s) => (
                  <div key={s} style={{ marginBottom: 12 }}>
                    <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                      <StatusTag status={s} />
                      <Link to={`/work-orders?status=${s}${companyId ? `&companyId=${encodeURIComponent(companyId)}` : ''}`}>{data.statusCounts[s]}</Link>
                    </Space>
                    <Progress
                      percent={data.totalWorkOrders ? Math.round((data.statusCounts[s] / data.totalWorkOrders) * 100) : 0}
                      strokeColor={STATUS_STROKE[s]}
                      showInfo={false}
                      aria-label={`${label(s)} share`}
                    />
                  </div>
                ))}
                <Typography.Text type="secondary">Open by priority: </Typography.Text>
                <Space wrap size={4}>
                  {PRIORITIES.map((p) => (
                    <span key={p}><PriorityTag priority={p} />{data.openByPriority[p]}</span>
                  ))}
                </Space>
              </Card>
            </Col>
            <Col xs={24} lg={12}>
              <Card title="Upcoming scheduled work" style={{ height: '100%' }}>
                {data.upcoming.length === 0 ? (
                  <Empty description="Nothing scheduled" />
                ) : (
                  <List
                    dataSource={data.upcoming}
                    renderItem={(w) => (
                      <List.Item>
                        <List.Item.Meta
                          title={<Link to={`/work-orders/${w.id}`}>{w.title}</Link>}
                          description={
                            <Space wrap size={4}>
                              <span>{formatDate(w.scheduledDate)}</span>·<span>{w.property.name}</span>·
                              <span>{w.assignedTechnician?.fullName ?? 'Unassigned'}</span>
                              {hasRole('CORPORATE_ADMIN') && <>·<span>{w.company.name}</span></>}
                            </Space>
                          }
                        />
                        <PriorityTag priority={w.priority} />
                      </List.Item>
                    )}
                  />
                )}
              </Card>
            </Col>
          </Row>
        </Space>
      )}
    </>
  );
}

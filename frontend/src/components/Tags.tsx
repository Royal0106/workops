import { Tag } from 'antd';
import type { WorkOrderPriority, WorkOrderStatus } from '../api/types';

const STATUS_COLOR: Record<WorkOrderStatus, string> = { NEW: 'blue', SCHEDULED: 'purple', IN_PROGRESS: 'orange', COMPLETED: 'green' };
const PRIORITY_COLOR: Record<WorkOrderPriority, string> = { LOW: 'default', MEDIUM: 'cyan', HIGH: 'gold', URGENT: 'red' };

export const label = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replace('_', ' ');

export const StatusTag = ({ status }: { status: WorkOrderStatus }) => <Tag color={STATUS_COLOR[status]}>{label(status)}</Tag>;
export const PriorityTag = ({ priority }: { priority: WorkOrderPriority }) => <Tag color={PRIORITY_COLOR[priority]}>{label(priority)}</Tag>;

/** Dates are stored as DATE (no time zone); show them verbatim to avoid off-by-one shifts. */
export const formatDate = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : '—');
export const formatDateTime = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString() : '—');

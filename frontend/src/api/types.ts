export type UserRole = 'CORPORATE_ADMIN' | 'COMPANY_ADMIN' | 'TECHNICIAN';
export type WorkOrderStatus = 'NEW' | 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED';
export type WorkOrderPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export const STATUSES: WorkOrderStatus[] = ['NEW', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED'];
export const PRIORITIES: WorkOrderPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

export interface Ref { id: string; name: string }

export interface CurrentUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  companyId: string | null;
  company: Ref | null;
}

export interface Paginated<T> { items: T[]; total: number; page: number; pageSize: number }

export interface Company { id: string; name: string; description: string | null; isActive: boolean }

export interface Technician { id: string; fullName: string; email: string; companyId: string }

export interface Customer {
  id: string;
  companyId: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  company: Ref;
  _count: { properties: number };
}

export interface Property {
  id: string;
  companyId: string;
  customerId: string;
  name: string;
  address: string;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  description: string | null;
  company: Ref;
  customer: { id: string; fullName: string };
  _count: { workOrders: number };
}

export interface WorkOrder {
  id: string;
  companyId: string;
  propertyId: string;
  assignedTechnicianId: string | null;
  title: string;
  description: string;
  status: WorkOrderStatus;
  priority: WorkOrderPriority;
  scheduledDate: string | null;
  technicianNotes: string | null;
  completionNotes: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  company: Ref;
  property: {
    id: string; name: string; address: string; city: string | null; state: string | null; postalCode: string | null;
    customer: { id: string; fullName: string; phone: string | null; email: string | null };
  };
  assignedTechnician: { id: string; fullName: string; email: string } | null;
  createdBy: { id: string; fullName: string };
}

export interface DashboardSummary {
  totalWorkOrders: number;
  statusCounts: Record<WorkOrderStatus, number>;
  openByPriority: Record<WorkOrderPriority, number>;
  overdue: number;
  unassigned: number;
  customers: number | null;
  properties: number | null;
  upcoming: Array<{
    id: string; title: string; status: WorkOrderStatus; priority: WorkOrderPriority; scheduledDate: string | null;
    property: { name: string }; assignedTechnician: { fullName: string } | null; company: { name: string };
  }>;
}

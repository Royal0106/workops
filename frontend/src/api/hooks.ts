import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, cleanParams } from './client';
import type { Company, Customer, DashboardSummary, Paginated, Property, Technician, WorkOrder } from './types';

export interface ListParams {
  page?: number;
  pageSize?: number;
  search?: string;
  companyId?: string;
  [key: string]: unknown;
}

const get = async <T,>(url: string, params?: Record<string, unknown>) =>
  (await api.get<T>(url, { params: params ? cleanParams(params) : undefined })).data;

export const useCompanies = (enabled = true) =>
  useQuery({ queryKey: ['companies'], queryFn: () => get<Company[]>('/companies'), enabled, staleTime: 5 * 60_000 });

export const useTechnicians = (companyId?: string, enabled = true) =>
  useQuery({
    queryKey: ['technicians', companyId],
    queryFn: () => get<Technician[]>('/users/technicians', { companyId }),
    enabled,
  });

export const useDashboard = (companyId?: string) =>
  useQuery({ queryKey: ['dashboard', companyId], queryFn: () => get<DashboardSummary>('/dashboard', { companyId }) });

export const useCustomers = (params: ListParams, enabled = true) =>
  useQuery({ queryKey: ['customers', params], queryFn: () => get<Paginated<Customer>>('/customers', params), placeholderData: keepPreviousData, enabled });

export const useProperties = (params: ListParams, enabled = true) =>
  useQuery({ queryKey: ['properties', params], queryFn: () => get<Paginated<Property>>('/properties', params), placeholderData: keepPreviousData, enabled });

export const useWorkOrders = (params: ListParams) =>
  useQuery({ queryKey: ['work-orders', params], queryFn: () => get<Paginated<WorkOrder>>('/work-orders', params), placeholderData: keepPreviousData });

export const useWorkOrder = (id: string | undefined) =>
  useQuery({ queryKey: ['work-order', id], queryFn: () => get<WorkOrder>(`/work-orders/${id}`), enabled: !!id });

/** Generic create/update mutation that refreshes the affected lists and the dashboard. */
export function useSave<TBody, TResult = unknown>(
  method: 'post' | 'patch',
  url: string | ((body: TBody) => string),
  invalidate: string[],
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: TBody) => {
      const target = typeof url === 'function' ? url(body) : url;
      return (await api[method]<TResult>(target, body)).data;
    },
    onSuccess: () => Promise.all([...invalidate, 'dashboard'].map((key) => qc.invalidateQueries({ queryKey: [key] }))),
  });
}

export function useDebouncedValue<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}

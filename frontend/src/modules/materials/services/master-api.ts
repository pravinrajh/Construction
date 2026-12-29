import {
  materialPaths,
  vendorPaths,
  type ApiSuccess,
  type MaterialCategory,
  type MaterialInput,
  type MaterialView,
  type Paged,
  type VendorDetail,
  type VendorDocumentType,
  type VendorInput,
  type VendorSummary,
  type VendorView,
} from '@sipl/shared';
import { httpClient } from '@/services/http-client';

const data = <T,>(promise: Promise<{ data: ApiSuccess<T> }>) => promise.then((response) => response.data.data);

export type Similar = { id: string; code: string; description: string; specification: string | null; uom: string };

export const fetchCategories = () =>
  data<{ categories: MaterialCategory[] }>(httpClient.get(materialPaths.categories)).then((result) => result.categories);
export const createCategory = (name: string) =>
  data<{ category: MaterialCategory; existed: boolean }>(httpClient.post(materialPaths.categories, { name }));
export const fetchMaterials = (params: Record<string, string | number>) =>
  data<Paged<MaterialView, 'materials'>>(httpClient.get(materialPaths.collection, { params }));
export const createMaterial = (input: MaterialInput) =>
  data<{ material: MaterialView; similar: Similar[] }>(httpClient.post(materialPaths.collection, input));
export const updateMaterial = (id: string, input: MaterialInput) =>
  data<{ material: MaterialView }>(httpClient.put(materialPaths.byId(id), input));

export const fetchVendors = (params: Record<string, string | number | boolean>) =>
  data<Paged<VendorView, 'vendors'>>(httpClient.get(vendorPaths.collection, { params }));
export const fetchVendorSummary = () => data<VendorSummary>(httpClient.get(vendorPaths.summary));
export const fetchVendor = (id: string) => data<VendorDetail>(httpClient.get(vendorPaths.byId(id)));
export const createVendor = (input: VendorInput) =>
  data<{ vendor: VendorView; panWarnings: Array<{ id: string; code: string; legalName: string }> }>(httpClient.post(vendorPaths.collection, input));
export const updateVendor = (id: string, input: VendorInput) => data<VendorDetail>(httpClient.put(vendorPaths.byId(id), input));
export const submitVendor = (id: string) => data<VendorDetail>(httpClient.post(vendorPaths.submit(id)));
export const decideVendor = (id: string, input: { decision: 'APPROVE' | 'SEND_BACK'; remarks: string | null }) =>
  data<VendorDetail>(httpClient.post(vendorPaths.decision(id), input));
export const blockVendor = (id: string, reason: string) => data<VendorDetail>(httpClient.post(vendorPaths.block(id), { reason }));
export const unblockVendor = (id: string, reason: string) => data<VendorDetail>(httpClient.post(vendorPaths.unblock(id), { reason }));
export const addVendorDocument = (
  id: string,
  input: { docType: VendorDocumentType; docNumber: string | null; validFrom: string | null; validTo: string | null; notes: string | null },
) => data<VendorDetail>(httpClient.post(vendorPaths.documents(id), input));
export const removeVendorDocument = (id: string, documentId: string) => data<VendorDetail>(httpClient.delete(vendorPaths.document(id, documentId)));

import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { CompanyMembership, TenantSummary } from '@/modules/auth/types/auth';

type TenantState = {
  companies: CompanyMembership[];
  activeTenant: TenantSummary | null;
};

const initialState: TenantState = {
  companies: [],
  activeTenant: null,
};

const tenantSlice = createSlice({
  name: 'tenant',
  initialState,
  reducers: {
    tenantsLoaded(
      state,
      action: PayloadAction<{ companies: CompanyMembership[]; activeTenant: TenantSummary | null }>,
    ) {
      state.companies = action.payload.companies;
      state.activeTenant = action.payload.activeTenant;
    },
    tenantsCleared(state) {
      state.companies = [];
      state.activeTenant = null;
    },
  },
});

export const { tenantsLoaded, tenantsCleared } = tenantSlice.actions;
export const tenantReducer = tenantSlice.reducer;

import { configureStore } from '@reduxjs/toolkit';
import { authReducer, sessionCleared } from '@/modules/auth/redux/authSlice';
import { tenantReducer, tenantsCleared } from '@/modules/tenants/redux/tenantSlice';
import { accessCleared, userReducer } from '@/modules/users/redux/userSlice';
import { onAccessTokenChange } from '@/services/access-token';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    tenant: tenantReducer,
    user: userReducer,
  },
});

onAccessTokenChange((token) => {
  if (token === null && store.getState().auth.status === 'authenticated') {
    store.dispatch(sessionCleared());
    store.dispatch(tenantsCleared());
    store.dispatch(accessCleared());
  }
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

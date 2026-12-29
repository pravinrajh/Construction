import { createAsyncThunk } from '@reduxjs/toolkit';
import { sessionCleared, sessionStarted } from '@/modules/auth/redux/authSlice';
import { login, logout, readApiError, register, restoreSession } from '@/modules/auth/services/auth-api';
import type { SessionPayload } from '@/modules/auth/types/auth';
import { tenantsCleared, tenantsLoaded } from '@/modules/tenants/redux/tenantSlice';
import { accessCleared, accessLoaded } from '@/modules/users/redux/userSlice';
import { setAccessToken } from '@/services/access-token';
import type { AppDispatch, RootState } from '@/app/store';

const createAppAsyncThunk = createAsyncThunk.withTypes<{
  state: RootState;
  dispatch: AppDispatch;
}>();

export function applySession(dispatch: AppDispatch, session: SessionPayload): void {
  setAccessToken(session.accessToken);
  dispatch(sessionStarted(session.user));
  dispatch(tenantsLoaded({ companies: session.companies, activeTenant: session.activeTenant }));
  dispatch(accessLoaded({ roles: session.roles, permissions: session.permissions }));
}

export function clearSession(dispatch: AppDispatch): void {
  setAccessToken(null);
  dispatch(sessionCleared());
  dispatch(tenantsCleared());
  dispatch(accessCleared());
}

export const loginThunk = createAppAsyncThunk(
  'auth/login',
  async (input: { email: string; password: string }, { dispatch, rejectWithValue }) => {
    try {
      const session = await login(input);
      applySession(dispatch, session);
      return session;
    } catch (error) {
      return rejectWithValue(readApiError(error, 'Unable to sign in.'));
    }
  },
);

export const registerThunk = createAppAsyncThunk(
  'auth/register',
  async (
    input: { email: string; password: string; firstName: string; lastName: string },
    { dispatch, rejectWithValue },
  ) => {
    try {
      const session = await register(input);
      applySession(dispatch, session);
      return session;
    } catch (error) {
      return rejectWithValue(readApiError(error, 'Unable to create the account.'));
    }
  },
);

export const restoreSessionThunk = createAppAsyncThunk('auth/restore', async (_, { dispatch }) => {
  try {
    const session = await restoreSession();
    applySession(dispatch, session);
    return session;
  } catch {
    clearSession(dispatch);
    dispatch(sessionCleared());
    return null;
  }
});

export const logoutThunk = createAppAsyncThunk('auth/logout', async (_, { dispatch }) => {
  try {
    await logout();
  } finally {
    clearSession(dispatch);
  }
});

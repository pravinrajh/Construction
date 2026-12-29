import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { PublicUser } from '@/modules/auth/types/auth';

export type AuthStatus = 'unknown' | 'authenticated' | 'anonymous';

type AuthState = {
  status: AuthStatus;
  user: PublicUser | null;
};

const initialState: AuthState = {
  status: 'unknown',
  user: null,
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    sessionStarted(state, action: PayloadAction<PublicUser>) {
      state.status = 'authenticated';
      state.user = action.payload;
    },
    sessionCleared(state) {
      state.status = 'anonymous';
      state.user = null;
    },
  },
});

export const { sessionStarted, sessionCleared } = authSlice.actions;
export const authReducer = authSlice.reducer;

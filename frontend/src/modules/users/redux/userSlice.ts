import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

type UserState = {
  roles: string[];
  permissions: string[];
};

const initialState: UserState = {
  roles: [],
  permissions: [],
};

const userSlice = createSlice({
  name: 'user',
  initialState,
  reducers: {
    accessLoaded(state, action: PayloadAction<{ roles: string[]; permissions: string[] }>) {
      state.roles = action.payload.roles;
      state.permissions = action.payload.permissions;
    },
    accessCleared(state) {
      state.roles = [];
      state.permissions = [];
    },
  },
});

export const { accessLoaded, accessCleared } = userSlice.actions;
export const userReducer = userSlice.reducer;

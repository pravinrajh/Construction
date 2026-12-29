import { store } from '@/app/store';
import { theme } from '@/theme';
import { ConfigProvider } from 'antd';
import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';

export function AppProviders({ children }: PropsWithChildren) {
  return (
    <Provider store={store}>
      <ConfigProvider theme={theme}>{children}</ConfigProvider>
    </Provider>
  );
}

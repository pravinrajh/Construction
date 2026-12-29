import type { ThemeConfig } from 'antd';

export const brand = {
  navy: '#0a3a5c',
  navyDeep: '#062a45',
  blue: '#1f8fe0',
  sky: '#5bb8f5',
  gold: '#f6a623',
  green: '#27a844',
  red: '#e5484d',
  ink: '#0f2a3d',
  muted: '#5f7485',
};

export const theme: ThemeConfig = {
  token: {
    colorPrimary: brand.navy,
    colorInfo: brand.blue,
    colorSuccess: brand.green,
    colorWarning: brand.gold,
    colorError: brand.red,
    // Chosen rows and list options: the shade derived from navy is too dark to read on.
    colorPrimaryBg: '#e6f1fb',
    colorPrimaryBgHover: '#d8e9f8',
    controlItemBgActive: '#e6f1fb',
    controlItemBgActiveHover: '#d8e9f8',
    borderRadius: 10,
    fontFamily: "'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif",
  },
  components: {
    Table: {
      headerBg: '#f5f8fb',
      headerColor: brand.ink,
      rowHoverBg: '#f3f8fd',
      rowSelectedBg: '#e6f1fb',
      rowSelectedHoverBg: '#d8e9f8',
      cellPaddingBlock: 12,
    },
    Button: {
      fontWeight: 600,
    },
  },
};

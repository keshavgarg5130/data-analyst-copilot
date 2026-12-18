import {
  BarChart3,
  Database,
  LayoutDashboard,
  MessageSquareText,
  Settings,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { path: '/', label: 'Overview', icon: LayoutDashboard },
  { path: '/copilot', label: 'AI Copilot', icon: MessageSquareText },
  { path: '/datasets', label: 'Datasets', icon: Database },
  { path: '/charts', label: 'Charts & Analytics', icon: BarChart3 },
  { path: '/quality', label: 'Data Quality', icon: ShieldCheck },
  { path: '/settings', label: 'Settings', icon: Settings },
];

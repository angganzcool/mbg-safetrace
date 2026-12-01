export interface UserInfo {
  id: string;
  name: string;
  role: 'kitchen_staff' | 'driver' | 'school_receiver' | 'sppg_manager' | 'supervisor' | 'admin';
  sppg_id?: string | null;
  region_scope?: string | null;
}

export interface SPPG {
  id: string;
  code: string;
  name: string;
  province?: string;
  regency?: string;
  district?: string;
}

export interface School {
  id: string;
  sppg_id: string;
  name: string;
  regency?: string;
}

export interface MenuItem {
  id: string;
  name: string;
  risk_level: number;
  holding_type: 'hot' | 'cold' | 'ambient';
}

export interface BatchEvent {
  id: number;
  batch_id: string;
  event_type: 'COOKED' | 'PACKED' | 'DISPATCHED' | 'RECEIVED' | 'SERVED' | 'NOTE';
  school_id?: string | null;
  server_time: string;
  temperature_c?: number | null;
  photo_key?: string | null;
  note?: string | null;
  prev_hash?: string | null;
  hash: string;
}

export interface TemperatureLog {
  id: number;
  recorded_at: string;
  temperature_c: number;
  gas_ppm?: number | null;
  source: 'manual' | 'sensor';
}

export interface Batch {
  id: string;
  sppg_id: string;
  menu_item_id?: string | null;
  menu_note?: string | null;
  portions: number;
  production_date: string;
  qr_code: string;
  status: string;
  risk_flag: boolean;
  created_at: string;
  sppg_name?: string | null;
  menu_name?: string | null;
  holding_type?: string | null;
  risk_level?: number | null;
  events: BatchEvent[];
  temperature_logs: TemperatureLog[];
  chain_valid?: boolean;
}

export interface AlertItem {
  id: string;
  kind: 'rule_violation' | 'report_cluster' | 'sensor';
  sppg_id?: string | null;
  batch_id?: string | null;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  detail: Record<string, unknown>;
  status: 'open' | 'acknowledged' | 'investigating' | 'resolved' | 'false_alarm';
  created_at: string;
  sppg_name?: string | null;
}

export interface RuleItem {
  id: string;
  code: string;
  description?: string | null;
  params: Record<string, unknown>;
  severity: 'info' | 'warning' | 'critical';
  enabled: boolean;
  updated_at: string;
}

export interface OverviewData {
  total_sppg: number;
  total_batches: number;
  flagged_batches: number;
  open_alerts: number;
  total_reports: number;
  sppg_summary: Array<{
    id: string;
    code: string;
    name: string;
    regency?: string;
    total_batches: number;
    flagged_batches: number;
    open_alerts: number;
    total_reports: number;
    compliance_pct: number;
  }>;
}

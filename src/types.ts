/**
 * Kiểu dữ liệu dùng chung cho cả 4 tab.
 * Một Project duy nhất, có số phiên bản định dạng.
 * Không có API AI nào được gọi: mọi kết quả sinh từ dữ liệu + luật trong code.
 */

export const SCHEMA_VERSION = 1 as const;

export const DISCLAIMER =
  'Bản nháp để học và demo, cần kỹ sư duyệt trước khi dùng thật. Mạch dừng khẩn thật phải được thiết kế bằng phần cứng an toàn.';

export type LocationKind = 'indoor' | 'outdoor';
export type DustLevel = 'low' | 'medium' | 'high';
export type WaterExposure = 'none' | 'splash' | 'spray' | 'submersion';

export interface Environment {
  location: LocationKind;
  tempMin: number;
  tempMax: number;
  humidity: number;
  dust: DustLevel;
  water: WaterExposure;
  corrosive: boolean;
  vibration: boolean;
  explosionRisk: boolean;
}

export type DeviceType =
  | 'sensor'
  | 'button'
  | 'estop'
  | 'motor'
  | 'valve'
  | 'light';

export type SignalType = 'DI' | 'DO' | 'AI' | 'AO';

export type Measurement =
  | 'level'
  | 'temperature'
  | 'pressure'
  | 'presence'
  | 'gas';

export interface DeviceRange {
  min: number;
  max: number;
  unit: string;
}

export type Severity = 'low' | 'medium' | 'high' | 'critical';

export interface AlarmConfig {
  /** Bật sinh cảnh báo cho thiết bị này. */
  enabled: boolean;
  /** Ngưỡng cao (chỉ dùng cho AI). */
  high?: number;
  /** Ngưỡng thấp (chỉ dùng cho AI). */
  low?: number;
  /** Vùng chống nhiễu quanh ngưỡng, cùng đơn vị với thang đo. */
  deadband: number;
  /** Độ trễ trước khi cảnh báo, giây. */
  delaySec: number;
  /** Mức hậu quả nếu cảnh báo bị bỏ qua. */
  consequence: Severity;
  /** Thời gian cần phản ứng, giây. */
  reactionSec: number;
  /** Hậu quả mô tả bằng lời. */
  consequenceText: string;
  /** Thao tác cho người vận hành. */
  action: string;
}

export interface Device {
  id: string;
  /** Tag duy nhất, dùng làm tên biến trong code ST. Ví dụ LS_LOW, PUMP_1. */
  tag: string;
  name: string;
  type: DeviceType;
  signal: SignalType;
  /** Đại lượng đo, chỉ dành cho cảm biến. */
  measurement?: Measurement;
  /** Thang đo, bắt buộc với tín hiệu AI/AO. */
  range?: DeviceRange;
  /** Trạng thái an toàn của đầu ra DO: true = bật, false = tắt. */
  safeState?: boolean;
  /** Giá trị an toàn của đầu ra AO. */
  safeValue?: number;
  /** Hậu quả khi thiết bị hỏng, bằng lời. */
  failConsequence: string;
  /** Cấu hình cảnh báo (tab 4). */
  alarm?: AlarmConfig;
}

export type CompareOp = '>' | '>=' | '<' | '<=' | '==' | '!=';

export type Operand =
  | { kind: 'device'; tag: string }
  | { kind: 'const'; value: number };

export type Condition =
  | {
      kind: 'compare';
      id: string;
      left: Operand;
      op: CompareOp;
      right: Operand;
    }
  | { kind: 'truth'; id: string; tag: string; expected: boolean }
  | { kind: 'and'; id: string; items: Condition[] }
  | { kind: 'or'; id: string; items: Condition[] }
  | { kind: 'not'; id: string; item: Condition };

export interface RuleAction {
  /** Tag thiết bị đầu ra (DO hoặc AO). */
  tag: string;
  /** DO: boolean. AO: number. */
  value: boolean | number;
}

export interface Rule {
  id: string;
  name: string;
  condition: Condition;
  action: RuleAction;
  /** Số càng lớn càng ưu tiên. */
  priority: number;
  /** Thời gian trễ trước khi hành động, mili giây. */
  delayMs: number;
  enabled: boolean;
}

export interface Project {
  schemaVersion: typeof SCHEMA_VERSION;
  id: string;
  name: string;
  updatedAt: string;
  environment: Environment;
  devices: Device[];
  rules: Rule[];
}

/** Giá trị mô phỏng của một thiết bị. */
export interface SimValue {
  on: boolean;
  value: number;
  bad: boolean;
}

export type FaultKind = 'none' | 'stuck' | 'lost';

export interface SimFault {
  kind: FaultKind;
  /** Giá trị bị kẹt tại thời điểm bật lỗi. */
  stuckOn?: boolean;
  stuckValue?: number;
}

export interface SimLogEntry {
  timeMs: number;
  scan: number;
  level: 'info' | 'warn' | 'alarm';
  message: string;
}

/** Bản ghi đầu vào dùng để phát lại một trạng thái lỗi trên tab 2. */
export interface ReplayTrace {
  inputs: Array<{ tag: string; on?: boolean; value?: number }>;
  note: string;
}

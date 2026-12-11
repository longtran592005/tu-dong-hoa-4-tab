import {
  DISCLAIMER,
  type AlarmConfig,
  type Device,
  type Measurement,
  type Severity,
} from '../types';
import { formatNumber } from './expr';

export type Priority = 1 | 2 | 3 | 4;

export const PRIORITY_LABEL: Record<Priority, string> = {
  1: 'Rất cao',
  2: 'Cao',
  3: 'Trung bình',
  4: 'Thấp',
};

export const SEVERITY_LABEL: Record<Severity, string> = {
  low: 'Nhẹ',
  medium: 'Trung bình',
  high: 'Nặng',
  critical: 'Nghiêm trọng',
};

export const SEVERITY_ORDER: Severity[] = ['critical', 'high', 'medium', 'low'];

export const REACTION_BANDS = [
  { maxSec: 2, label: '≤ 2 giây' },
  { maxSec: 10, label: '≤ 10 giây' },
  { maxSec: 60, label: '≤ 60 giây' },
  { maxSec: Number.POSITIVE_INFINITY, label: '> 60 giây' },
];

/** Ma trận mức ưu tiên: hàng là mức hậu quả, cột là thời gian cần phản ứng. */
export const PRIORITY_MATRIX: Record<Severity, Priority[]> = {
  critical: [1, 1, 1, 2],
  high: [1, 1, 2, 2],
  medium: [2, 2, 3, 3],
  low: [3, 3, 4, 4],
};

export function reactionBandIndex(reactionSec: number): number {
  const index = REACTION_BANDS.findIndex((band) => reactionSec <= band.maxSec);
  return index === -1 ? REACTION_BANDS.length - 1 : index;
}

export function alarmPriority(consequence: Severity, reactionSec: number): Priority {
  return PRIORITY_MATRIX[consequence][reactionBandIndex(reactionSec)];
}

export function priorityExplanation(consequence: Severity, reactionSec: number): string {
  return `Hậu quả ${SEVERITY_LABEL[consequence].toLowerCase()} + cần phản ứng ${REACTION_BANDS[
    reactionBandIndex(reactionSec)
  ].label.toLowerCase()} → mức ${alarmPriority(consequence, reactionSec)} (${PRIORITY_LABEL[
    alarmPriority(consequence, reactionSec)
  ]}).`;
}

function actionFor(measurement: Measurement | undefined, type: Device['type']): string {
  if (type === 'estop') {
    return 'Dừng khẩn bằng phần cứng, kiểm tra khu vực, chỉ reset sau khi xác nhận an toàn.';
  }
  switch (measurement) {
    case 'gas':
      return 'Mở thông gió, cấm nguồn lửa, sơ tán người, gọi người có chuyên môn kiểm tra.';
    case 'temperature':
      return 'Kiểm tra nguồn nhiệt, thông gió, giảm tải; báo người phụ trách nếu tiếp tục tăng.';
    case 'pressure':
      return 'Kiểm tra áp kế, đóng van cách ly nếu cần, giảm tải và báo người phụ trách.';
    case 'level':
      return 'Kiểm tra mức thực tế, đóng/mở van phù hợp, tránh tràn hoặc chạy khô.';
    case 'presence':
      return 'Kiểm tra vật kẹt tại cảm biến, dừng dây chuyền nếu cần và xử lý thủ công.';
    default:
      return 'Kiểm tra thiết bị và tình trạng thực tế, báo người phụ trách.';
  }
}

function consequenceTextFor(measurement: Measurement | undefined, type: Device['type']): string {
  if (type === 'estop') {
    return 'Không dừng được máy khi có nguy hiểm cho người hoặc thiết bị.';
  }
  switch (measurement) {
    case 'gas':
      return 'Rò rỉ khí có thể gây ngạt, cháy hoặc nổ.';
    case 'temperature':
      return 'Quá nhiệt có thể làm hỏng thiết bị hoặc gây cháy.';
    case 'pressure':
      return 'Quá áp có thể làm vỡ đường ống hoặc bắn vật liệu.';
    case 'level':
      return 'Mức sai có thể gây tràn bồn hoặc bơm chạy khô.';
    case 'presence':
      return 'Vật kẹt có thể làm hỏng dây chuyền hoặc gây nguy hiểm.';
    default:
      return 'Thiết bị có thể làm việc sai, ảnh hưởng dây chuyền.';
  }
}

export function defaultAlarm(device: Device): AlarmConfig | null {
  if (device.type !== 'sensor' && device.type !== 'estop') return null;
  const span =
    device.range !== undefined ? device.range.max - device.range.min : 0;
  const deadband = span > 0 ? Math.max(0.5, Number((span * 0.03).toFixed(2))) : 0;

  if (device.type === 'estop') {
    return {
      enabled: true,
      deadband: 0,
      delaySec: 0,
      consequence: 'critical',
      reactionSec: 1,
      consequenceText: consequenceTextFor(undefined, 'estop'),
      action: actionFor(undefined, 'estop'),
    };
  }

  const measurement = device.measurement;
  if (device.signal === 'DI') {
    const severity: Severity =
      measurement === 'gas' ? 'critical' : measurement === 'presence' ? 'low' : 'high';
    return {
      enabled: true,
      deadband: 0,
      delaySec: measurement === 'presence' ? 10 : 2,
      consequence: severity,
      reactionSec: measurement === 'gas' ? 2 : 30,
      consequenceText: consequenceTextFor(measurement, device.type),
      action: actionFor(measurement, device.type),
    };
  }

  if (!device.range) return null;
  const range = device.range;
  const high = Number((range.min + span * 0.9).toFixed(2));
  const low = Number((range.min + span * 0.1).toFixed(2));

  switch (measurement) {
    case 'gas':
      return {
        enabled: true,
        high,
        deadband,
        delaySec: 2,
        consequence: 'critical',
        reactionSec: 2,
        consequenceText: consequenceTextFor(measurement, device.type),
        action: actionFor(measurement, device.type),
      };
    case 'temperature':
      return {
        enabled: true,
        high,
        deadband,
        delaySec: 5,
        consequence: 'medium',
        reactionSec: 60,
        consequenceText: consequenceTextFor(measurement, device.type),
        action: actionFor(measurement, device.type),
      };
    case 'pressure':
      return {
        enabled: true,
        high,
        low,
        deadband,
        delaySec: 2,
        consequence: 'high',
        reactionSec: 10,
        consequenceText: consequenceTextFor(measurement, device.type),
        action: actionFor(measurement, device.type),
      };
    case 'level':
      return {
        enabled: true,
        high,
        low,
        deadband,
        delaySec: 5,
        consequence: 'high',
        reactionSec: 30,
        consequenceText: consequenceTextFor(measurement, device.type),
        action: actionFor(measurement, device.type),
      };
    case 'presence':
      return {
        enabled: true,
        high,
        deadband,
        delaySec: 10,
        consequence: 'low',
        reactionSec: 120,
        consequenceText: consequenceTextFor(measurement, device.type),
        action: actionFor(measurement, device.type),
      };
    default:
      return {
        enabled: true,
        high,
        low,
        deadband,
        delaySec: 3,
        consequence: 'medium',
        reactionSec: 30,
        consequenceText: consequenceTextFor(measurement, device.type),
        action: actionFor(measurement, device.type),
      };
  }
}

export interface AlarmRow {
  device: Device;
  config: AlarmConfig;
  priority: Priority;
  conditionText: string;
  thresholdText: string;
  reactionText: string;
  isDefault: boolean;
}

export function alarmConditionText(device: Device, config: AlarmConfig): string {
  if (device.type === 'estop') {
    return `${device.tag}: nút bị nhấn hoặc mất tín hiệu (tiếp điểm NC mở)`;
  }
  if (device.signal === 'DI') {
    return `${device.tag} đang bật (tiếp điểm tác động)`;
  }
  const unit = device.range?.unit ?? '';
  const parts: string[] = [];
  if (config.high !== undefined) parts.push(`${device.tag} ≥ ${formatNumber(config.high)} ${unit}`);
  if (config.low !== undefined) parts.push(`${device.tag} ≤ ${formatNumber(config.low)} ${unit}`);
  if (parts.length === 0) return `${device.tag}: chưa đặt ngưỡng`;
  return parts.join(' hoặc ');
}

export function alarmThresholdText(device: Device, config: AlarmConfig): string {
  const unit = device.range?.unit ?? '';
  if (device.signal === 'DI') {
    return `Bật (deadband ${formatNumber(config.deadband)}, trễ ${config.delaySec} giây)`;
  }
  const parts: string[] = [];
  if (config.high !== undefined) parts.push(`Cao ${formatNumber(config.high)} ${unit}`);
  if (config.low !== undefined) parts.push(`Thấp ${formatNumber(config.low)} ${unit}`);
  if (parts.length === 0) parts.push('Chưa đặt ngưỡng');
  parts.push(`deadband ${formatNumber(config.deadband)} ${unit}`);
  parts.push(`trễ ${config.delaySec} giây`);
  return parts.join('; ');
}

export function buildAlarms(devices: Device[]): AlarmRow[] {
  const rows: AlarmRow[] = [];
  for (const device of devices) {
    if (device.type !== 'sensor' && device.type !== 'estop') continue;
    const isDefault = !device.alarm;
    const config = device.alarm ?? defaultAlarm(device);
    if (!config) continue;
    rows.push({
      device,
      config,
      priority: alarmPriority(config.consequence, config.reactionSec),
      conditionText: alarmConditionText(device, config),
      thresholdText: alarmThresholdText(device, config),
      reactionText: `${config.reactionSec} giây`,
      isDefault,
    });
  }
  return rows;
}

export interface AlarmSummary {
  total: number;
  enabled: number;
  highCount: number;
  warning: boolean;
  warningText: string | null;
  byPriority: Record<Priority, number>;
}

export const HIGH_PRIORITY_SHARE_LIMIT = 0.2;
export const HIGH_PRIORITY_ABSOLUTE_LIMIT = 5;

export function summarizeAlarms(rows: AlarmRow[]): AlarmSummary {
  const enabledRows = rows.filter((row) => row.config.enabled);
  const byPriority: Record<Priority, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const row of enabledRows) byPriority[row.priority] += 1;
  const highCount = byPriority[1];
  const total = enabledRows.length;
  const warning =
    total > 0 &&
    (highCount > HIGH_PRIORITY_ABSOLUTE_LIMIT ||
      highCount / total > HIGH_PRIORITY_SHARE_LIMIT);

  return {
    total,
    enabled: enabledRows.length,
    highCount,
    warning,
    warningText: warning
      ? `Có ${highCount}/${total} cảnh báo ở mức rất cao (${Math.round(
          (highCount / total) * 100,
        )}%). Tham khảo ISA-18.2: quá nhiều cảnh báo ưu tiên cao sẽ làm người vận hành bỏ sót. Hãy giảm mức ưu tiên hoặc gộp cảnh báo.`
      : null,
    byPriority,
  };
}

export function alarmCsv(rows: AlarmRow[]): string {
  const escape = (value: string) => {
    const text = String(value);
    return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const enabled = rows.filter((row) => row.config.enabled);
  const header = [
    'tag',
    'thiet_bi',
    'dieu_kien',
    'nguong_deadband_tre',
    'muc_uu_tien',
    'ten_muc',
    'hau_qua',
    'thoi_gian_phan_ung_giay',
    'thao_tac_nguoi_van_hanh',
    'ghi_chu',
  ];
  const lines = [
    `"${DISCLAIMER.replace(/"/g, '""')}"`,
    header.join(','),
    ...enabled.map((row) =>
      [
        row.device.tag,
        row.device.name,
        row.conditionText,
        row.thresholdText,
        String(row.priority),
        PRIORITY_LABEL[row.priority],
        row.config.consequenceText,
        String(row.config.reactionSec),
        row.config.action,
        row.isDefault
          ? 'Sinh tự động từ thiết bị – chưa sửa tay'
          : 'Cấu hình trong dự án',
      ]
        .map(escape)
        .join(','),
    ),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

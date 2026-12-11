import type { Device, SimFault, SimValue } from '../types';

/**
 * Quy ước an toàn dùng chung cho mô phỏng, ST và bộ kiểm lỗi:
 * - Đầu ra DO thiếu `safeState` mặc định TẮT (FALSE).
 * - Đầu ra AO thiếu `safeValue` mặc định `range.min` (không có thang đo thì 0).
 * - Nút dừng khẩn dùng tiếp điểm thường đóng (NC): tín hiệu TRUE = mạch kín,
 *   bình thường. Nhấn nút hoặc đứt dây/mất tín hiệu → FALSE/không tin cậy → dừng khẩn.
 */
export const DEFAULT_SAFE_DO = false;

export function safeDOValue(device: Device): boolean {
  return device.safeState ?? DEFAULT_SAFE_DO;
}

export function safeAOValue(device: Device): number {
  return device.safeValue ?? device.range?.min ?? 0;
}

export function safeOutputValue(device: Device): boolean | number {
  return device.signal === 'AO' ? safeAOValue(device) : safeDOValue(device);
}

/** Tiếp điểm NC còn đóng và không có lỗi giả lập. */
export function estopHealthy(
  value: SimValue | undefined,
  fault: SimFault | undefined,
): boolean {
  return (fault?.kind ?? 'none') === 'none' && value?.on === true;
}

/** Dừng khẩn tác động khi nút bị nhấn (NC mở) hoặc có bất kỳ lỗi tín hiệu nào. */
export function estopTripped(
  value: SimValue | undefined,
  fault: SimFault | undefined,
): boolean {
  return !estopHealthy(value, fault);
}

import type { Device, SignalType } from '../types';
import { formatNumber } from './expr';

export interface SignalRow {
  tag: string;
  name: string;
  type: string;
  signal: SignalType;
  address: string;
  range: string;
  safe: string;
  description: string;
}

const TYPE_LABEL: Record<string, string> = {
  sensor: 'Cảm biến',
  button: 'Nút nhấn',
  estop: 'Dừng khẩn',
  motor: 'Động cơ',
  valve: 'Van',
  light: 'Đèn',
};

function bitAddress(prefix: 'I' | 'Q', index: number): string {
  return `%${prefix}0.${index}`;
}

/**
 * Địa chỉ được cấp tự động theo thứ tự thiết bị, mỗi tín hiệu một địa chỉ riêng.
 * Nhờ vậy hai thiết bị không thể trùng địa chỉ, kể cả khi người dùng sửa tag.
 */
export function allocateSignals(devices: Device[]): SignalRow[] {
  let di = 0;
  let dout = 0;
  let ai = 0;
  let ao = 0;
  return devices.map((device) => {
    let address = '';
    switch (device.signal) {
      case 'DI':
        address = bitAddress('I', di++);
        break;
      case 'DO':
        address = bitAddress('Q', dout++);
        break;
      case 'AI':
        address = `%IW${ai++}`;
        break;
      case 'AO':
        address = `%QW${ao++}`;
        break;
    }
    const range = device.range
      ? `${formatNumber(device.range.min)}–${formatNumber(device.range.max)} ${device.range.unit}`
      : '—';
    const safe =
      device.signal === 'DO'
        ? `${device.safeState === undefined ? 'TẮT' : device.safeState ? 'BẬT' : 'TẮT'}${
            device.safeState === undefined ? ' (mặc định)' : ''
          }`
        : device.signal === 'AO'
          ? `${formatNumber(device.safeValue ?? device.range?.min ?? 0)} ${
              device.range?.unit ?? ''
            }`.trim() + (device.safeValue === undefined ? ' (mặc định)' : '')
          : device.type === 'estop'
            ? 'NC: TRUE = bình thường'
            : '—';
    return {
      tag: device.tag,
      name: device.name,
      type: TYPE_LABEL[device.type] ?? device.type,
      signal: device.signal,
      address,
      range,
      safe,
      description: device.signal === 'AI' || device.signal === 'AO' ? 'Tương tự' : 'Số',
    };
  });
}

export function assertUniqueAddresses(rows: SignalRow[]): string[] {
  const seen = new Map<string, string>();
  const duplicates: string[] = [];
  for (const row of rows) {
    const found = seen.get(row.address);
    if (found) {
      duplicates.push(`${row.address} dùng cho ${found} và ${row.tag}`);
    } else {
      seen.set(row.address, row.tag);
    }
  }
  return duplicates;
}

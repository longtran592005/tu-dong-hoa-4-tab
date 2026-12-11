import { describe, expect, it } from 'vitest';
import { allocateSignals, assertUniqueAddresses } from './signals';
import {
  analogOutput,
  button,
  digitalOutput,
  sensorAI,
  sensorDI,
} from '../test/fixtures';
import { SAMPLE_CONVEYOR, SAMPLE_FAN, SAMPLE_PUMP } from '../data/samples';

describe('Bảng tín hiệu – địa chỉ duy nhất', () => {
  it('cấp địa chỉ riêng cho từng tín hiệu theo nhóm', () => {
    const devices = [
      button('START'),
      sensorDI('LEVEL_LOW'),
      sensorAI('TEMP'),
      digitalOutput('MOTOR'),
      digitalOutput('LAMP'),
      analogOutput('VALVE'),
    ];
    const rows = allocateSignals(devices);
    expect(rows.map((row) => row.address)).toEqual([
      '%I0.0',
      '%I0.1',
      '%IW0',
      '%Q0.0',
      '%Q0.1',
      '%QW0',
    ]);
    expect(assertUniqueAddresses(rows)).toEqual([]);
  });

  it('không thể trùng địa chỉ kể cả khi có nhiều thiết bị cùng loại', () => {
    const devices = [
      button('A'),
      button('B'),
      button('C'),
      digitalOutput('X', false),
      digitalOutput('Y', false),
      sensorAI('T1'),
      sensorAI('T2'),
      analogOutput('AO1', undefined, 0),
    ];
    const rows = allocateSignals(devices);
    const addresses = rows.map((row) => row.address);
    expect(new Set(addresses).size).toBe(addresses.length);
    expect(assertUniqueAddresses(rows)).toEqual([]);
  });

  it('mọi dự án mẫu đều có địa chỉ duy nhất', () => {
    for (const project of [SAMPLE_PUMP, SAMPLE_CONVEYOR, SAMPLE_FAN]) {
      const rows = allocateSignals(project.devices);
      expect(assertUniqueAddresses(rows)).toEqual([]);
      expect(rows).toHaveLength(project.devices.length);
    }
  });

  it('hiển thị trạng thái an toàn và thang đo đúng', () => {
    const rows = allocateSignals([
      digitalOutput('A', false),
      digitalOutput('B'),
      sensorAI('TEMP', 'temperature', { min: -10, max: 50, unit: '°C' }),
    ]);
    expect(rows[0].safe).toBe('TẮT');
    expect(rows[1].safe).toBe('TẮT (mặc định)');
    expect(rows[2].range).toBe('-10–50 °C');
  });
});

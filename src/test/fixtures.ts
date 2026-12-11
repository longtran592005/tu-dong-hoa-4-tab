import {
  SCHEMA_VERSION,
  type AlarmConfig,
  type CompareOp,
  type Condition,
  type Device,
  type Environment,
  type Measurement,
  type Project,
  type Rule,
} from '../types';

export const TEST_ENV: Environment = {
  location: 'indoor',
  tempMin: 15,
  tempMax: 35,
  humidity: 60,
  dust: 'low',
  water: 'none',
  corrosive: false,
  vibration: false,
  explosionRisk: false,
};

let counter = 0;

export function nextId(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}`;
}

export function button(tag: string): Device {
  return {
    id: nextId('device'),
    tag,
    name: `Nút ${tag}`,
    type: 'button',
    signal: 'DI',
    failConsequence: 'Không nhận được tín hiệu.',
  };
}

export function sensorDI(tag: string, measurement: Measurement = 'level'): Device {
  return {
    id: nextId('device'),
    tag,
    name: `Cảm biến ${tag}`,
    type: 'sensor',
    signal: 'DI',
    measurement,
    failConsequence: 'Không phát hiện đúng trạng thái.',
  };
}

export function sensorAI(
  tag: string,
  measurement: Measurement = 'temperature',
  range = { min: 0, max: 100, unit: '°C' },
): Device {
  return {
    id: nextId('device'),
    tag,
    name: `Cảm biến ${tag}`,
    type: 'sensor',
    signal: 'AI',
    measurement,
    range,
    failConsequence: 'Không đọc được giá trị liên tục.',
  };
}

export function estop(tag = 'ESTOP'): Device {
  return {
    id: nextId('device'),
    tag,
    name: 'Nút dừng khẩn',
    type: 'estop',
    signal: 'DI',
    failConsequence: 'Không dừng khẩn được.',
  };
}

export function digitalOutput(tag = 'OUT', safeState?: boolean): Device {
  const device: Device = {
    id: nextId('device'),
    tag,
    name: `Đầu ra ${tag}`,
    type: 'motor',
    signal: 'DO',
    failConsequence: 'Đầu ra sai trạng thái.',
  };
  if (safeState !== undefined) device.safeState = safeState;
  return device;
}

export function analogOutput(
  tag = 'OUT_A',
  range = { min: 0, max: 100, unit: '%' },
  safeValue?: number,
): Device {
  const device: Device = {
    id: nextId('device'),
    tag,
    name: `Đầu ra ${tag}`,
    type: 'valve',
    signal: 'AO',
    range,
    failConsequence: 'Đầu ra sai giá trị.',
  };
  if (safeValue !== undefined) device.safeValue = safeValue;
  return device;
}

export function truth(tag: string, expected = true): Condition {
  return { kind: 'truth', id: nextId('cond'), tag, expected };
}

export function compare(tag: string, op: CompareOp, value: number): Condition {
  return {
    kind: 'compare',
    id: nextId('cond'),
    left: { kind: 'device', tag },
    op,
    right: { kind: 'const', value },
  };
}

export function and(...items: Condition[]): Condition {
  return { kind: 'and', id: nextId('cond'), items };
}

export function or(...items: Condition[]): Condition {
  return { kind: 'or', id: nextId('cond'), items };
}

export function not(item: Condition): Condition {
  return { kind: 'not', id: nextId('cond'), item };
}

export function makeRule(init: {
  name?: string;
  condition: Condition;
  tag: string;
  value: boolean | number;
  priority?: number;
  delayMs?: number;
  enabled?: boolean;
}): Rule {
  return {
    id: nextId('rule'),
    name: init.name ?? `Luật ${init.tag}`,
    condition: init.condition,
    action: { tag: init.tag, value: init.value },
    priority: init.priority ?? 10,
    delayMs: init.delayMs ?? 0,
    enabled: init.enabled ?? true,
  };
}

export function makeProject(devices: Device[], rules: Rule[]): Project {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: nextId('project'),
    name: 'Dự án kiểm thử',
    updatedAt: '2026-01-01T00:00:00.000Z',
    environment: { ...TEST_ENV },
    devices,
    rules,
  };
}

export function alarmConfig(part: Partial<AlarmConfig> = {}): AlarmConfig {
  return {
    enabled: true,
    deadband: 0,
    delaySec: 0,
    consequence: 'medium',
    reactionSec: 30,
    consequenceText: 'Hậu quả kiểm thử.',
    action: 'Thao tác kiểm thử.',
    ...part,
  };
}

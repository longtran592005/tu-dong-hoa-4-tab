import type {
  Device,
  FaultKind,
  Project,
  ReplayTrace,
  SimFault,
  SimLogEntry,
  SimValue,
} from '../types';
import { evalCondition, type EvalContext } from './expr';
import {
  estopTripped,
  safeAOValue,
  safeDOValue,
  safeOutputValue,
} from './safety';

export interface SimState {
  values: Record<string, SimValue>;
  faults: Record<string, SimFault>;
  outputs: Record<string, boolean | number>;
  timers: Record<string, number>;
  estopLatched: boolean;
  scan: number;
  timeMs: number;
  log: SimLogEntry[];
}

const MAX_LOG = 200;
export const SCAN_MS = 100;

function pushLog(state: SimState, level: SimLogEntry['level'], message: string) {
  state.log.push({ timeMs: state.timeMs, scan: state.scan, level, message });
  if (state.log.length > MAX_LOG) state.log.splice(0, state.log.length - MAX_LOG);
}

function cloneState(state: SimState): SimState {
  const values: Record<string, SimValue> = {};
  for (const [tag, value] of Object.entries(state.values)) values[tag] = { ...value };
  const faults: Record<string, SimFault> = {};
  for (const [tag, fault] of Object.entries(state.faults)) faults[tag] = { ...fault };
  const outputs: Record<string, boolean | number> = { ...state.outputs };
  return {
    values,
    faults,
    outputs,
    timers: { ...state.timers },
    estopLatched: state.estopLatched,
    scan: state.scan,
    timeMs: state.timeMs,
    log: state.log.map((entry) => ({ ...entry })),
  };
}

function inputDefault(device: Device): SimValue {
  if (device.signal === 'AI') {
    return { on: false, value: device.range?.min ?? 0, bad: false };
  }
  // Dừng khẩn dùng tiếp điểm NC: bình thường mạch kín → TRUE.
  return { on: device.type === 'estop', value: 0, bad: false };
}

export function initSim(project: Project): SimState {
  const state: SimState = {
    values: {},
    faults: {},
    outputs: {},
    timers: {},
    estopLatched: false,
    scan: 0,
    timeMs: 0,
    log: [],
  };
  for (const device of project.devices) {
    if (device.signal === 'DI' || device.signal === 'AI') {
      state.values[device.tag] = inputDefault(device);
    } else if (device.signal === 'DO') {
      state.outputs[device.tag] = safeDOValue(device);
    } else {
      state.outputs[device.tag] = safeAOValue(device);
    }
    state.faults[device.tag] = { kind: 'none' };
    state.timers[`${device.tag}`] = 0;
  }
  pushLog(
    state,
    'info',
    'Mô phỏng sẵn sàng. Đầu ra ở trạng thái an toàn (đã khai báo hoặc mặc định TẮT/giá trị nhỏ nhất).',
  );
  return state;
}

function readDevice(project: Project, state: SimState, device: Device): SimValue {
  const fault = state.faults[device.tag] ?? { kind: 'none' };
  const base = state.values[device.tag] ?? inputDefault(device);
  if (fault.kind === 'lost') {
    // Mất tín hiệu: dùng giá trị dự phòng an toàn, không giữ giá trị cũ.
    return {
      on: false,
      value: device.range?.min ?? 0,
      bad: true,
    };
  }
  if (fault.kind === 'stuck') {
    return {
      on: fault.stuckOn ?? base.on,
      value: fault.stuckValue ?? base.value,
      bad: true,
    };
  }
  return base;
}

function outputBool(device: Device, state: SimState): boolean {
  const value = state.outputs[device.tag];
  if (typeof value === 'boolean') return value;
  return typeof value === 'number' ? value > 0 : false;
}

function buildContext(project: Project, state: SimState): EvalContext {
  const byTag = new Map(project.devices.map((d) => [d.tag.toLowerCase(), d]));
  return {
    boolOf: (tag: string) => {
      const device = byTag.get(tag.toLowerCase());
      if (!device) return false;
      if (device.signal === 'DO' || device.signal === 'AO') return outputBool(device, state);
      return readDevice(project, state, device).on;
    },
    numOf: (tag: string) => {
      const device = byTag.get(tag.toLowerCase());
      if (!device) return 0;
      if (device.signal === 'DO') return outputBool(device, state) ? 1 : 0;
      if (device.signal === 'AO') {
        const value = state.outputs[device.tag];
        return typeof value === 'number' ? value : 0;
      }
      return readDevice(project, state, device).value;
    },
  };
}

function forceSafe(project: Project, state: SimState, reason: string) {
  for (const device of project.devices) {
    if (device.signal !== 'DO' && device.signal !== 'AO') continue;
    const safe = safeOutputValue(device);
    const previous = state.outputs[device.tag];
    state.outputs[device.tag] = safe;
    if (previous !== safe) {
      const shown = typeof safe === 'boolean' ? (safe ? 'BẬT' : 'TẮT') : String(safe);
      pushLog(
        state,
        'alarm',
        `${device.tag} về trạng thái an toàn ${shown} (${reason}).`,
      );
    }
  }
}

export function simScan(project: Project, input: SimState, dtMs = SCAN_MS): SimState {
  const state = cloneState(input);
  state.scan += 1;
  state.timeMs += dtMs;

  const estops = project.devices.filter((d) => d.type === 'estop');
  const estopActive = estops.some((device) =>
    estopTripped(state.values[device.tag], state.faults[device.tag]),
  );

  if (estopActive && !state.estopLatched) {
    state.estopLatched = true;
    pushLog(
      state,
      'alarm',
      'DỪNG KHẨN đã tác động (tiếp điểm NC mở hoặc mất tín hiệu). Mọi luật bị vô hiệu, đầu ra về an toàn.',
    );
  }
  if (state.estopLatched) {
    state.timers = {};
    forceSafe(project, state, 'dừng khẩn');
    return state;
  }

  const byTag = new Map(project.devices.map((d) => [d.tag.toLowerCase(), d]));
  const ctx = buildContext(project, state);
  const active: Array<{ ruleIndex: number; priority: number; action: boolean | number; tag: string; name: string }> = [];

  project.rules.forEach((rule, index) => {
    if (!rule.enabled) return;
    const isTrue = evalCondition(rule.condition, ctx, byTag);
    const timerKey = rule.id;
    if (!isTrue) {
      state.timers[timerKey] = 0;
      return;
    }
    const next = (state.timers[timerKey] ?? 0) + dtMs;
    state.timers[timerKey] = next;
    if (next >= rule.delayMs) {
      active.push({
        ruleIndex: index,
        priority: rule.priority,
        action: rule.action.value,
        tag: rule.action.tag,
        name: rule.name,
      });
    }
  });

  active.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return a.ruleIndex - b.ruleIndex;
  });

  const winners = new Map<string, (typeof active)[number]>();
  for (const command of active) {
    const key = command.tag.toLowerCase();
    if (!winners.has(key)) winners.set(key, command);
  }

  for (const [key, command] of winners) {
    const device = byTag.get(key);
    if (!device) continue;
    if (device.signal === 'DO') {
      const next = command.action === true;
      const previous = outputBool(device, state);
      state.outputs[device.tag] = next;
      if (previous !== next) {
        pushLog(
          state,
          'info',
          `${device.tag}: ${previous ? 'BẬT' : 'TẮT'} → ${next ? 'BẬT' : 'TẮT'} (luật "${command.name}", ưu tiên ${command.priority}).`,
        );
      }
    } else if (device.signal === 'AO' && typeof command.action === 'number') {
      const previous = state.outputs[device.tag];
      state.outputs[device.tag] = command.action;
      if (previous !== command.action) {
        pushLog(
          state,
          'info',
          `${device.tag}: ${String(previous)} → ${command.action} (luật "${command.name}", ưu tiên ${command.priority}).`,
        );
      }
    }
  }

  return state;
}

export function setSimInput(
  project: Project,
  input: SimState,
  tag: string,
  next: { on?: boolean; value?: number },
): SimState {
  const state = cloneState(input);
  const device = project.devices.find((d) => d.tag.toLowerCase() === tag.toLowerCase());
  if (!device || (device.signal !== 'DI' && device.signal !== 'AI')) return state;
  const fault = state.faults[device.tag];
  if (fault && fault.kind !== 'none') {
    pushLog(state, 'warn', `${device.tag} đang bị lỗi giả lập, không đổi được giá trị.`);
    return state;
  }
  const current = state.values[device.tag] ?? inputDefault(device);
  if (device.signal === 'DI') {
    const on = next.on ?? current.on;
    state.values[device.tag] = { ...current, on };
    pushLog(state, 'info', `${device.tag}: ${on ? 'BẬT' : 'TẮT'}.`);
    if (device.type === 'estop' && !on && !state.estopLatched) {
      state.estopLatched = true;
      pushLog(
        state,
        'alarm',
        'DỪNG KHẨN đã tác động: tiếp điểm NC mở. Đầu ra về an toàn. Nhả nút không tự chạy lại, phải bấm Reset.',
      );
      forceSafe(project, state, 'dừng khẩn');
    }
    if (device.type === 'estop' && on && state.estopLatched) {
      pushLog(
        state,
        'warn',
        'Tiếp điểm NC đã đóng lại (nút đã nhả). Đầu ra vẫn ở trạng thái an toàn cho đến khi bấm Reset.',
      );
    }
  } else {
    const min = device.range?.min ?? 0;
    const max = device.range?.max ?? 100;
    const value = Math.min(max, Math.max(min, next.value ?? current.value));
    state.values[device.tag] = { ...current, value };
    pushLog(state, 'info', `${device.tag}: ${value} ${device.range?.unit ?? ''}`.trim());
  }
  return state;
}

export function setSimFault(
  project: Project,
  input: SimState,
  tag: string,
  kind: FaultKind,
): SimState {
  const state = cloneState(input);
  const device = project.devices.find((d) => d.tag.toLowerCase() === tag.toLowerCase());
  if (!device) return state;
  const current = state.values[device.tag] ?? inputDefault(device);
  if (kind === 'stuck') {
    state.faults[device.tag] = {
      kind,
      stuckOn: current.on,
      stuckValue: current.value,
    };
    pushLog(state, 'warn', `${device.tag}: giả lập kẹt giá trị hiện tại.`);
  } else if (kind === 'lost') {
    state.faults[device.tag] = { kind };
    pushLog(
      state,
      'alarm',
      `${device.tag}: giả lập mất tín hiệu. DI đọc FALSE, AI đọc giá trị nhỏ nhất; với dừng khẩn NC, mất tín hiệu bị coi là nguy hiểm và chốt dừng khẩn.`,
    );
  } else {
    state.faults[device.tag] = { kind: 'none' };
    pushLog(state, 'info', `${device.tag}: đã bỏ lỗi giả lập.`);
  }
  return state;
}

export function resetEstop(project: Project, input: SimState): SimState {
  const state = cloneState(input);
  const estops = project.devices.filter((d) => d.type === 'estop');
  const stillActive = estops.some((device) =>
    estopTripped(state.values[device.tag], state.faults[device.tag]),
  );
  if (stillActive) {
    pushLog(
      state,
      'warn',
      'Chưa thể Reset: nút dừng khẩn còn nhấn hoặc tín hiệu còn lỗi. Phải xử lý lỗi và nhả nút trước.',
    );
    return state;
  }
  if (!state.estopLatched) {
    pushLog(state, 'info', 'Không có dừng khẩn nào đang chốt.');
    return state;
  }
  state.estopLatched = false;
  state.timers = {};
  pushLog(
    state,
    'warn',
    'Đã Reset dừng khẩn. Đầu ra giữ an toàn đến chu kỳ quét tiếp theo; kiểm tra an toàn trước khi chạy.',
  );
  return state;
}

export function replaySim(project: Project, trace: ReplayTrace): SimState {
  let state = initSim(project);
  state.log = [];
  pushLog(state, 'warn', `Phát lại: ${trace.note}`);
  for (const input of trace.inputs) {
    state = setSimInput(project, state, input.tag, {
      on: input.on,
      value: input.value,
    });
  }
  state = simScan(project, state);
  return state;
}

import { describe, expect, it } from 'vitest';
import {
  initSim,
  resetEstop,
  replaySim,
  SCAN_MS,
  setSimFault,
  setSimInput,
  simScan,
} from './sim';
import {
  button,
  compare,
  digitalOutput,
  estop,
  makeProject,
  makeRule,
  sensorAI,
  truth,
} from '../test/fixtures';

function pumpProject() {
  const x = button('X');
  const out = digitalOutput('OUT', false);
  return makeProject(
    [x, out, estop()],
    [
      makeRule({ condition: truth('X'), tag: 'OUT', value: true }),
      makeRule({ condition: truth('X', false), tag: 'OUT', value: false }),
    ],
  );
}

describe('Máy ảo – mô phỏng cơ bản', () => {
  it('quét áp dụng luật theo đầu vào', () => {
    const project = pumpProject();
    let state = initSim(project);
    expect(state.outputs.OUT).toBe(false);
    state = setSimInput(project, state, 'X', { on: true });
    state = simScan(project, state);
    expect(state.outputs.OUT).toBe(true);
    expect(state.scan).toBe(1);
    expect(state.timeMs).toBe(SCAN_MS);
    state = setSimInput(project, state, 'X', { on: false });
    state = simScan(project, state);
    expect(state.outputs.OUT).toBe(false);
  });

  it('tôn trọng thời gian trễ của luật', () => {
    const x = button('X');
    const out = digitalOutput('OUT', false);
    const project = makeProject(
      [x, out, estop()],
      [
        makeRule({
          condition: truth('X'),
          tag: 'OUT',
          value: true,
          delayMs: 200,
        }),
      ],
    );
    let state = initSim(project);
    state = setSimInput(project, state, 'X', { on: true });
    state = simScan(project, state, 100);
    expect(state.outputs.OUT).toBe(false);
    state = simScan(project, state, 100);
    expect(state.outputs.OUT).toBe(true);
  });
});

describe('Máy ảo – dừng khẩn', () => {
  it('dừng khẩn thắng mọi luật và đưa đầu ra về trạng thái an toàn', () => {
    const project = pumpProject();
    let state = initSim(project);
    state = setSimInput(project, state, 'X', { on: true });
    state = simScan(project, state);
    expect(state.outputs.OUT).toBe(true);

    state = setSimInput(project, state, 'ESTOP', { on: false });
    expect(state.estopLatched).toBe(true);
    expect(state.outputs.OUT).toBe(false);

    // Luật vẫn đúng nhưng bị vô hiệu trong khi chốt dừng khẩn.
    state = simScan(project, state);
    expect(state.outputs.OUT).toBe(false);
  });

  it('không reset được khi nút dừng khẩn còn đang nhấn', () => {
    const project = pumpProject();
    let state = initSim(project);
    state = setSimInput(project, state, 'ESTOP', { on: false });
    state = resetEstop(project, state);
    expect(state.estopLatched).toBe(true);
  });

  it('nhả nút không tự chạy lại; phải reset rồi quét tiếp', () => {
    const project = pumpProject();
    let state = initSim(project);
    state = setSimInput(project, state, 'X', { on: true });
    state = setSimInput(project, state, 'ESTOP', { on: false });
    state = setSimInput(project, state, 'ESTOP', { on: true });
    expect(state.estopLatched).toBe(true);
    state = simScan(project, state);
    expect(state.outputs.OUT).toBe(false);

    state = resetEstop(project, state);
    expect(state.estopLatched).toBe(false);
    // Đầu ra giữ an toàn cho tới chu kỳ quét kế tiếp.
    expect(state.outputs.OUT).toBe(false);
    state = simScan(project, state);
    expect(state.outputs.OUT).toBe(true);
  });
});

describe('Máy ảo – lỗi giả lập', () => {
  it('mất tín hiệu dùng giá trị dự phòng an toàn rồi phục hồi được', () => {
    const temp = sensorAI('TEMP');
    const out = digitalOutput('OUT', false);
    const project = makeProject(
      [temp, out, estop()],
      [
        makeRule({ condition: compare('TEMP', '>', 50), tag: 'OUT', value: true }),
        makeRule({ condition: compare('TEMP', '<=', 50), tag: 'OUT', value: false }),
      ],
    );
    let state = initSim(project);
    state = setSimInput(project, state, 'TEMP', { value: 80 });
    state = simScan(project, state);
    expect(state.outputs.OUT).toBe(true);

    state = setSimFault(project, state, 'TEMP', 'lost');
    expect(state.faults.TEMP.kind).toBe('lost');
    state = simScan(project, state);
    expect(state.outputs.OUT).toBe(false);

    state = setSimFault(project, state, 'TEMP', 'none');
    state = simScan(project, state);
    expect(state.outputs.OUT).toBe(true);
  });

  it('kẹt giá trị giữ nguyên trạng thái và chặn thay đổi đầu vào', () => {
    const project = pumpProject();
    let state = initSim(project);
    state = setSimInput(project, state, 'X', { on: true });
    state = setSimFault(project, state, 'X', 'stuck');
    state = setSimInput(project, state, 'X', { on: false });
    expect(state.values.X.on).toBe(true);
    state = simScan(project, state);
    expect(state.outputs.OUT).toBe(true);
  });

  it('giới hạn giá trị tương tự trong thang đo', () => {
    const temp = sensorAI('TEMP');
    const out = digitalOutput('OUT', false);
    const project = makeProject([temp, out, estop()], []);
    let state = initSim(project);
    state = setSimInput(project, state, 'TEMP', { value: 150 });
    expect(state.values.TEMP.value).toBe(100);
    state = setSimInput(project, state, 'TEMP', { value: -10 });
    expect(state.values.TEMP.value).toBe(0);
  });
});

describe('Máy ảo – phát lại lỗi', () => {
  it('phát lại áp dụng đúng chuỗi đầu vào', () => {
    const project = pumpProject();
    const trace = {
      inputs: [
        { tag: 'X', on: true },
        { tag: 'ESTOP', on: false },
      ],
      note: 'Mô phỏng dừng khẩn.',
    };
    const state = replaySim(project, trace);
    expect(state.estopLatched).toBe(true);
    expect(state.outputs.OUT).toBe(false);
    expect(state.log[0].message).toContain('Phát lại');
  });
});

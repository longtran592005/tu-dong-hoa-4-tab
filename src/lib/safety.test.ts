import { describe, expect, it } from 'vitest';
import {
  initSim,
  resetEstop,
  setSimFault,
  setSimInput,
  simScan,
} from './sim';
import { generateST } from './stcodegen';
import { analyzeProject } from './lint';
import { SAMPLE_CONVEYOR, SAMPLE_FAN, SAMPLE_PUMP } from '../data/samples';
import { createStMachine } from '../test/stInterpreter';
import {
  analogOutput,
  button,
  digitalOutput,
  estop,
  makeProject,
  makeRule,
  truth,
} from '../test/fixtures';
import type { Project } from '../types';

function runProject(): Project {
  return makeProject(
    [button('X'), digitalOutput('OUT'), estop('ESTOP')],
    [makeRule({ condition: truth('X'), tag: 'OUT', value: true })],
  );
}

function latchWithFault(kind: 'lost' | 'stuck') {
  const project = runProject();
  let state = initSim(project);
  state = setSimInput(project, state, 'X', { on: true });
  state = simScan(project, state);
  expect(state.outputs.OUT).toBe(true);

  state = setSimFault(project, state, 'ESTOP', kind);
  state = simScan(project, state);
  expect(state.estopLatched).toBe(true);
  expect(state.outputs.OUT).toBe(false);

  state = resetEstop(project, state);
  expect(state.estopLatched).toBe(true);

  state = setSimFault(project, state, 'ESTOP', 'none');
  state = resetEstop(project, state);
  expect(state.estopLatched).toBe(false);
  return { project, state };
}

describe('An toàn 1 – dừng khẩn tiếp điểm thường đóng (NC)', () => {
  it('khởi động với tiếp điểm NC đóng (tín hiệu TRUE), chưa chốt', () => {
    const project = runProject();
    const state = initSim(project);
    expect(state.values.ESTOP.on).toBe(true);
    expect(state.estopLatched).toBe(false);
  });

  it('mất tín hiệu dừng khẩn phải chốt dừng khẩn và không cho Reset khi còn lỗi', () => {
    latchWithFault('lost');
  });

  it('kẹt giá trị dừng khẩn cũng phải chốt và chặn Reset cho tới khi hết lỗi', () => {
    latchWithFault('stuck');
  });

  it('code ST dùng tiếp điểm NC: EStop_Pressed := NOT (ESTOP)', () => {
    const st = generateST(runProject());
    expect(st).toContain('EStop_Pressed := NOT (ESTOP);');
    expect(st).toContain('Tiếp điểm thường đóng (NC)');
  });

  it('cả 3 dự án mẫu khởi động an toàn và mất tín hiệu dừng khẩn đều chốt', () => {
    for (const project of [SAMPLE_PUMP, SAMPLE_CONVEYOR, SAMPLE_FAN]) {
      const estopDevice = project.devices.find((device) => device.type === 'estop');
      expect(estopDevice, project.name).toBeDefined();
      let state = initSim(project);
      expect(state.values[estopDevice!.tag].on, project.name).toBe(true);
      expect(state.estopLatched, project.name).toBe(false);
      state = setSimFault(project, state, estopDevice!.tag, 'lost');
      state = simScan(project, state);
      expect(state.estopLatched, project.name).toBe(true);
      state = resetEstop(project, state);
      expect(state.estopLatched, project.name).toBe(true);
    }
  });

  it('bộ kiểm lỗi coi dừng khẩn bình thường là tiếp điểm NC đóng, không đánh luật là không bao giờ xảy ra', () => {
    const project = makeProject(
      [digitalOutput('OUT'), estop('ESTOP')],
      [makeRule({ condition: truth('ESTOP'), tag: 'OUT', value: true })],
    );
    const kinds = analyzeProject(project).findings.map((finding) => finding.kind);
    expect(kinds).not.toContain('unreachable');
  });
});

describe('An toàn 2 – ST xóa lệnh cũ khi dừng khẩn', () => {
  it('giá trị khởi tạo cmd_ khớp mặc định an toàn của mô phỏng', () => {
    const project = makeProject(
      [digitalOutput('OUT'), analogOutput('VALVE', { min: 20, max: 80, unit: '%' }), estop()],
      [],
    );
    const st = generateST(project);
    expect(st).toContain('cmd_OUT : BOOL := FALSE;');
    expect(st).toContain('cmd_VALVE : REAL := 20.0;');
  });

  it('khi EStop_Latched, mọi cmd_ được đặt về giá trị an toàn trước khi ghi đầu ra', () => {
    const project = makeProject(
      [digitalOutput('OUT'), analogOutput('VALVE', { min: 20, max: 80, unit: '%' }), estop()],
      [],
    );
    const st = generateST(project);
    expect(st).toMatch(
      /IF EStop_Latched THEN\s+cmd_OUT := FALSE;\s+OUT := FALSE;\s+ELSE\s+OUT := cmd_OUT;/,
    );
    expect(st).toMatch(
      /IF EStop_Latched THEN\s+cmd_VALVE := 20\.0;\s+VALVE_PV := 20\.0;/,
    );
  });

  it('mô phỏng và ST cho cùng kết quả qua chạy → dừng khẩn → nhả → Reset', () => {
    const project = runProject();
    const machine = createStMachine(generateST(project), project);
    let sim = initSim(project);

    const compare = (label: string) => {
      expect(machine.outputs(project), label).toEqual({ OUT: sim.outputs.OUT });
    };

    sim = simScan(project, sim);
    machine.scan({ X: false, ESTOP: true });
    compare('khởi động');
    expect(sim.outputs.OUT).toBe(false);

    sim = setSimInput(project, sim, 'X', { on: true });
    sim = simScan(project, sim);
    machine.scan({ X: true, ESTOP: true });
    compare('đang chạy');
    expect(sim.outputs.OUT).toBe(true);

    sim = setSimInput(project, sim, 'ESTOP', { on: false });
    sim = simScan(project, sim);
    machine.scan({ X: true, ESTOP: false });
    compare('dừng khẩn');
    expect(sim.estopLatched).toBe(true);
    expect(machine.scope.EStop_Latched).toBe(true);
    expect(sim.outputs.OUT).toBe(false);

    sim = setSimInput(project, sim, 'ESTOP', { on: true });
    sim = simScan(project, sim);
    machine.scan({ X: true, ESTOP: true });
    compare('nhả nút, còn chốt');
    expect(sim.estopLatched).toBe(true);
    expect(sim.outputs.OUT).toBe(false);

    // Trong lúc còn chốt, đầu vào mất điều kiện chạy. Sau Reset, lệnh cũ
    // không được khôi phục: cả mô phỏng và ST đều phải giữ đầu ra an toàn.
    sim = setSimInput(project, sim, 'X', { on: false });
    sim = simScan(project, sim);
    machine.scan({ X: false, ESTOP: true });
    compare('mất điều kiện khi đang chốt');

    sim = resetEstop(project, sim);
    sim = simScan(project, sim);
    machine.scan({ X: false, ESTOP: true }, true);
    compare('sau Reset');
    expect(sim.estopLatched).toBe(false);
    expect(machine.scope.EStop_Latched).toBe(false);
    expect(sim.outputs.OUT).toBe(false);
  });
});

describe('An toàn 3 – mặc định trạng thái an toàn khi thiếu khai báo', () => {
  it('mô phỏng khởi tạo DO = FALSE và AO = range.min, dừng khẩn ép về đúng mặc định', () => {
    const project = makeProject(
      [
        button('X'),
        digitalOutput('OUT'),
        analogOutput('VALVE', { min: 20, max: 80, unit: '%' }),
        estop(),
      ],
      [
        makeRule({ condition: truth('X'), tag: 'OUT', value: true }),
        makeRule({ condition: truth('X'), tag: 'VALVE', value: 75 }),
      ],
    );
    let state = initSim(project);
    expect(state.outputs.OUT).toBe(false);
    expect(state.outputs.VALVE).toBe(20);

    state = setSimInput(project, state, 'X', { on: true });
    state = simScan(project, state);
    expect(state.outputs.OUT).toBe(true);
    expect(state.outputs.VALVE).toBe(75);

    state = setSimInput(project, state, 'ESTOP', { on: false });
    state = simScan(project, state);
    expect(state.outputs.OUT).toBe(false);
    expect(state.outputs.VALVE).toBe(20);
  });

  it('code ST dùng cùng mặc định FALSE/range.min', () => {
    const project = makeProject(
      [digitalOutput('OUT'), analogOutput('VALVE', { min: 20, max: 80, unit: '%' }), estop()],
      [],
    );
    const st = generateST(project);
    expect(st).toContain('cmd_OUT : BOOL := FALSE;');
    expect(st).toContain('cmd_VALVE : REAL := 20.0;');
    expect(st).toContain('OUT := FALSE;');
    expect(st).toContain('VALVE_PV := 20.0;');
  });

  it('bộ kiểm lỗi áp dụng mặc định, không báo thiếu trạng thái an toàn', () => {
    const project = makeProject([digitalOutput('OUT'), estop()], []);
    const kinds = analyzeProject(project).findings.map((finding) => finding.kind);
    expect(kinds).not.toContain('estop-unsafe');
  });
});

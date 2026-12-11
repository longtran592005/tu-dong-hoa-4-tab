import type { Device, Project, Rule } from '../types';
import { DISCLAIMER } from '../types';
import {
  conditionToST,
  describeCondition,
  describeRule,
  deviceTagMap,
  formatNumber,
  isAnalog,
} from './expr';
import { allocateSignals } from './signals';
import { safeAOValue, safeDOValue } from './safety';

function stBool(value: boolean): string {
  return value ? 'TRUE' : 'FALSE';
}

function stReal(value: number): string {
  return Number.isInteger(value) ? `${value}.0` : String(value);
}

function safeDO(device: Device): boolean {
  return safeDOValue(device);
}

function safeAO(device: Device): number {
  return safeAOValue(device);
}

/**
 * Sinh code Structured Text từ đúng mô hình luật mà bộ mô phỏng dùng:
 * - mỗi luật có timer TON theo delayMs;
 * - chọn lệnh theo ưu tiên lớn hơn, cùng ưu tiên thì luật đứng trước thắng;
 * - dừng khẩn được chốt và thắng mọi luật;
 * - đầu ra không có lệnh mới thì giữ giá trị cũ (giống mô phỏng).
 */
export function generateST(project: Project): string {
  const devices = deviceTagMap(project.devices);
  const signals = allocateSignals(project.devices);
  const estops = project.devices.filter((d) => d.type === 'estop');
  const outputs = project.devices.filter((d) => d.signal === 'DO' || d.signal === 'AO');
  const rulesByOutput = new Map<string, Rule[]>();
  for (const rule of project.rules) {
    if (!rule.enabled) continue;
    const key = rule.action.tag.toLowerCase();
    const list = rulesByOutput.get(key) ?? [];
    list.push(rule);
    rulesByOutput.set(key, list);
  }

  const lines: string[] = [];
  lines.push('(*');
  lines.push('  MÃ NHÁP SINH TỰ ĐỘNG – CHƯA PHẢI CHƯƠNG TRÌNH CHẠY THẬT');
  lines.push(`  Dự án: ${project.name}`);
  lines.push(`  ${DISCLAIMER}`);
  lines.push('  Code dùng để học và demo. Cần kỹ sư PLC kiểm tra, hiệu chuẩn và tuân thủ tiêu chuẩn an toàn.');
  lines.push('  Mã hóa file: UTF-8.');
  lines.push('*)');
  lines.push('');
  lines.push('PROGRAM Main');
  lines.push('VAR');
  lines.push('  (* ===== ĐẦU VÀO ===== *)');

  const inputDevices = project.devices.filter((d) => d.signal === 'DI' || d.signal === 'AI');
  if (inputDevices.length === 0) lines.push('  (* Chưa có đầu vào *)');
  for (const device of inputDevices) {
    const signal = signals.find((s) => s.tag === device.tag);
    const comment = `  (* ${device.name} *)`;
    if (device.signal === 'DI') {
      lines.push(`  ${device.tag} AT ${signal?.address}: BOOL;${comment}`);
    } else {
      lines.push(`  ${device.tag} AT ${signal?.address}: INT;${comment}`);
      lines.push(`  ${device.tag}_PV : REAL; (* giá trị sau hiệu chuẩn *)`);
    }
  }

  lines.push('  (* ===== ĐẦU RA ===== *)');
  if (outputs.length === 0) lines.push('  (* Chưa có đầu ra *)');
  for (const device of outputs) {
    const signal = signals.find((s) => s.tag === device.tag);
    const comment = `  (* ${device.name} *)`;
    if (device.signal === 'DO') {
      lines.push(`  ${device.tag} AT ${signal?.address}: BOOL;${comment}`);
      lines.push(`  cmd_${device.tag} : BOOL := ${stBool(safeDO(device))};`);
      lines.push(`  prio_${device.tag} : INT := -1;`);
    } else {
      lines.push(`  ${device.tag} AT ${signal?.address}: INT;${comment}`);
      lines.push(`  ${device.tag}_PV : REAL := ${stReal(safeAO(device))};`);
      lines.push(`  cmd_${device.tag} : REAL := ${stReal(safeAO(device))};`);
      lines.push(`  prio_${device.tag} : INT := -1;`);
    }
  }

  lines.push('  (* ===== TRẠNG THÁI AN TOÀN ===== *)');
  lines.push('  EStop_Pressed : BOOL;');
  lines.push('  EStop_Latched : BOOL := FALSE;');
  lines.push('  Reset_EStop : BOOL; (* nối với nút reset riêng; chưa có trong danh sách thiết bị *)');
  for (const rule of project.rules) {
    if (rule.enabled && rule.delayMs > 0) {
      lines.push(`  TON_${rule.id.replace(/[^A-Za-z0-9_]/g, '_')} : TON;`);
    }
  }
  lines.push('END_VAR');
  lines.push('');

  lines.push('(* ===== ĐỌC ĐẦU VÀO TƯƠNG TỰ ===== *)');
  if (inputDevices.some((d) => d.signal === 'AI')) {
    lines.push('(* TODO: hiệu chuẩn theo tài liệu cảm biến. Ví dụ dưới đây coi giá trị thô = giá trị kỹ thuật. *)');
    for (const device of inputDevices.filter((d) => d.signal === 'AI')) {
      lines.push(`${device.tag}_PV := INT_TO_REAL(${device.tag});`);
    }
  } else {
    lines.push('(* Không có đầu vào tương tự. *)');
  }
  lines.push('');

  lines.push('(* ===== DỪNG KHẨN: CHỐT VÀ CHỈ RESET KHI ĐÃ NHẢ NÚT ===== *)');
  lines.push(
    '(* Tiếp điểm thường đóng (NC): TRUE = mạch kín/bình thường; FALSE = nhấn hoặc đứt dây → dừng khẩn. *)',
  );
  if (estops.length > 0) {
    lines.push(
      `EStop_Pressed := NOT (${estops.map((d) => d.tag).join(' AND ')});`,
    );
  } else {
    lines.push('EStop_Pressed := FALSE; (* CẢNH BÁO: dự án chưa có thiết bị dừng khẩn! *)');
  }
  lines.push('IF EStop_Pressed THEN');
  lines.push('  EStop_Latched := TRUE;');
  lines.push('END_IF;');
  lines.push('IF Reset_EStop AND NOT EStop_Pressed THEN');
  lines.push('  EStop_Latched := FALSE;');
  lines.push('END_IF;');
  lines.push('');

  lines.push('(* ===== XỬ LÝ LUẬT ===== *)');
  for (const output of outputs) {
    const rules = rulesByOutput.get(output.tag.toLowerCase()) ?? [];
    lines.push('');
    lines.push(`(* ----- Đầu ra ${output.tag} (${output.name}) ----- *)`);
    lines.push(`prio_${output.tag} := -1;`);
    if (rules.length === 0) {
      lines.push(`(* Không có luật nào điều khiển ${output.tag}. *)`);
    }
    for (const rule of rules) {
      const condition = conditionToST(rule.condition, devices);
      const timerName = `TON_${rule.id.replace(/[^A-Za-z0-9_]/g, '_')}`;
      lines.push('');
      lines.push(`(* ${rule.name} | ${describeCondition(rule.condition)} *)`);
      if (rule.delayMs > 0) {
        lines.push(
          `${timerName}(IN := (NOT EStop_Latched) AND ${condition}, PT := T#${rule.delayMs}ms);`,
        );
        lines.push(`IF ${timerName}.Q THEN`);
      } else {
        lines.push(`IF (NOT EStop_Latched) AND ${condition} THEN`);
      }
      lines.push(`  IF ${rule.priority} > prio_${output.tag} THEN`);
      if (output.signal === 'DO') {
        lines.push(`    cmd_${output.tag} := ${stBool(rule.action.value === true)};`);
      } else {
        const value =
          typeof rule.action.value === 'number' ? rule.action.value : safeAO(output);
        lines.push(`    cmd_${output.tag} := ${stReal(value)};`);
      }
      lines.push(`    prio_${output.tag} := ${rule.priority};`);
      lines.push('  END_IF;');
      lines.push('END_IF;');
    }
    lines.push('');
    lines.push(`(* Ghi đầu ra; dừng khẩn thắng mọi luật và xóa lệnh cũ *)`);
    if (output.signal === 'DO') {
      lines.push('IF EStop_Latched THEN');
      lines.push(`  cmd_${output.tag} := ${stBool(safeDO(output))};`);
      lines.push(`  ${output.tag} := ${stBool(safeDO(output))};`);
      lines.push('ELSE');
      lines.push(`  ${output.tag} := cmd_${output.tag};`);
      lines.push('END_IF;');
    } else {
      lines.push('IF EStop_Latched THEN');
      lines.push(`  cmd_${output.tag} := ${stReal(safeAO(output))};`);
      lines.push(`  ${output.tag}_PV := ${stReal(safeAO(output))};`);
      lines.push('ELSE');
      lines.push(`  ${output.tag}_PV := cmd_${output.tag};`);
      lines.push('END_IF;');
      lines.push(
        `${output.tag} := REAL_TO_INT(${output.tag}_PV); (* hiệu chuẩn thô tương ứng với thang đo *)`,
      );
    }
  }

  lines.push('');
  lines.push('END_PROGRAM');
  lines.push('');
  lines.push('(* ===== BẢNG TÍN HIỆU THAM KHẢO ===== *)');
  for (const row of signals) {
    lines.push(`(* ${row.signal} ${row.address} | ${row.tag} | ${row.name} | an toàn: ${row.safe} *)`);
  }
  lines.push('');
  lines.push('(* ===== LUẬT ĐANG TẮT ===== *)');
  const disabled = project.rules.filter((r) => !r.enabled);
  if (disabled.length === 0) lines.push('(* Không có *)');
  for (const rule of disabled) {
    lines.push(`(* ${rule.id}: ${describeRule(rule, project.devices)} *)`);
  }
  lines.push('');
  lines.push(`(* ${DISCLAIMER} *)`);
  return lines.join('\n');
}

export interface OutputDiagram {
  device: Device;
  onRules: Rule[];
  offRules: Rule[];
  analogActions: Array<{ rule: Rule; value: number }>;
}

export function outputDiagrams(project: Project): OutputDiagram[] {
  return project.devices
    .filter((d) => d.signal === 'DO')
    .map((device) => {
      const target = project.rules.filter(
        (r) => r.action.tag.toLowerCase() === device.tag.toLowerCase(),
      );
      return {
        device,
        onRules: target.filter((r) => r.action.value === true),
        offRules: target.filter((r) => r.action.value === false),
        analogActions: [],
      };
    });
}

export function analogActions(project: Project): Array<{ device: Device; rules: Rule[] }> {
  return project.devices
    .filter((d) => d.signal === 'AO')
    .map((device) => ({
      device,
      rules: project.rules.filter(
        (r) => r.action.tag.toLowerCase() === device.tag.toLowerCase(),
      ),
    }));
}

export function signalCsv(project: Project): string {
  const rows = allocateSignals(project.devices);
  const header = [
    'tag',
    'ten',
    'loai',
    'tin_hieu',
    'dia_chi',
    'thang_do',
    'trang_thai_an_toan',
  ];
  const escape = (value: string) => {
    const text = String(value);
    return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [
    `"${DISCLAIMER.replace(/"/g, '""')}"`,
    header.join(','),
    ...rows.map((r) =>
      [r.tag, r.name, r.type, r.signal, r.address, r.range, r.safe]
        .map(escape)
        .join(','),
    ),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

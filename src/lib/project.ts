import {
  DISCLAIMER,
  SCHEMA_VERSION,
  type AlarmConfig,
  type Condition,
  type Device,
  type DeviceType,
  type Environment,
  type Measurement,
  type Project,
  type Rule,
  type Severity,
  type SignalType,
} from '../types';

export const STORAGE_KEY = 'tu-dong-hoa-4-tab.project.v1';

const DEVICE_TYPES: DeviceType[] = [
  'sensor',
  'button',
  'estop',
  'motor',
  'valve',
  'light',
];
const SIGNALS: SignalType[] = ['DI', 'DO', 'AI', 'AO'];
const MEASUREMENTS: Measurement[] = [
  'level',
  'temperature',
  'pressure',
  'presence',
  'gas',
];
const SEVERITIES: Severity[] = ['low', 'medium', 'high', 'critical'];

export interface ValidationIssue {
  path: string;
  message: string;
}

export type ValidationResult =
  | { ok: true; project: Project }
  | { ok: false; errors: ValidationIssue[] };

export function newId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);
  return `${prefix}-${rand}`;
}

export function createEmptyProject(): Project {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: newId('project'),
    name: 'Dự án mới',
    updatedAt: new Date().toISOString(),
    environment: {
      location: 'indoor',
      tempMin: 15,
      tempMax: 35,
      humidity: 60,
      dust: 'low',
      water: 'none',
      corrosive: false,
      vibration: false,
      explosionRisk: false,
    },
    devices: [],
    rules: [],
  };
}

export function cloneProject(project: Project): Project {
  return JSON.parse(JSON.stringify(project)) as Project;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function listOfStrings(value: unknown): string {
  return Array.isArray(value) ? value.join(', ') : String(value);
}

export function validateProject(input: unknown): ValidationResult {
  const errors: ValidationIssue[] = [];

  if (!isRecord(input)) {
    return {
      ok: false,
      errors: [{ path: 'project', message: 'Dữ liệu phải là một đối tượng JSON.' }],
    };
  }

  if (input.schemaVersion !== SCHEMA_VERSION) {
    errors.push({
      path: 'schemaVersion',
      message: `Phiên bản dữ liệu phải là ${SCHEMA_VERSION}. Nhận được: ${String(input.schemaVersion)}.`,
    });
  }
  if (typeof input.id !== 'string' || input.id.trim() === '') {
    errors.push({ path: 'id', message: 'Thiếu id dự án.' });
  }
  if (typeof input.name !== 'string' || input.name.trim() === '') {
    errors.push({ path: 'name', message: 'Tên dự án không được để trống.' });
  }
  if (typeof input.updatedAt !== 'string') {
    errors.push({ path: 'updatedAt', message: 'Thiếu thời gian cập nhật (updatedAt).' });
  }

  const environment = input.environment;
  if (!isRecord(environment)) {
    errors.push({ path: 'environment', message: 'Thiếu thông tin môi trường.' });
  } else {
    validateEnvironment(environment, errors);
  }

  const devices: Device[] = [];
  if (!Array.isArray(input.devices)) {
    errors.push({ path: 'devices', message: 'Danh sách thiết bị phải là mảng.' });
  } else {
    const seenIds = new Set<string>();
    const seenTags = new Set<string>();
    input.devices.forEach((raw, index) => {
      const device = validateDevice(raw, index, errors);
      if (!device) return;
      if (seenIds.has(device.id)) {
        errors.push({
          path: `devices[${index}].id`,
          message: `Id thiết bị bị trùng: ${device.id}.`,
        });
      }
      const tagKey = device.tag.toLowerCase();
      if (seenTags.has(tagKey)) {
        errors.push({
          path: `devices[${index}].tag`,
          message: `Tag bị trùng (không phân biệt hoa thường): ${device.tag}.`,
        });
      }
      seenIds.add(device.id);
      seenTags.add(tagKey);
      devices.push(device);
    });
  }

  const deviceByTag = new Map(devices.map((d) => [d.tag.toLowerCase(), d]));
  const rules: Rule[] = [];
  if (!Array.isArray(input.rules)) {
    errors.push({ path: 'rules', message: 'Danh sách luật phải là mảng.' });
  } else {
    const seenRuleIds = new Set<string>();
    input.rules.forEach((raw, index) => {
      const rule = validateRule(raw, index, errors, deviceByTag);
      if (!rule) return;
      if (seenRuleIds.has(rule.id)) {
        errors.push({
          path: `rules[${index}].id`,
          message: `Id luật bị trùng: ${rule.id}.`,
        });
      }
      seenRuleIds.add(rule.id);
      rules.push(rule);
    });
  }

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    project: {
      ...(input as unknown as Project),
      schemaVersion: SCHEMA_VERSION,
      environment: environment as Environment,
      devices,
      rules,
    },
  };
}

function validateEnvironment(env: Record<string, unknown>, errors: ValidationIssue[]) {
  if (env.location !== 'indoor' && env.location !== 'outdoor') {
    errors.push({
      path: 'environment.location',
      message: 'Vị trí phải là "indoor" (trong nhà) hoặc "outdoor" (ngoài trời).',
    });
  }
  if (!isFiniteNumber(env.tempMin)) {
    errors.push({ path: 'environment.tempMin', message: 'Nhiệt độ tối thiểu phải là số.' });
  }
  if (!isFiniteNumber(env.tempMax)) {
    errors.push({ path: 'environment.tempMax', message: 'Nhiệt độ tối đa phải là số.' });
  }
  if (isFiniteNumber(env.tempMin) && isFiniteNumber(env.tempMax) && env.tempMin > env.tempMax) {
    errors.push({
      path: 'environment.tempMin',
      message: 'Nhiệt độ tối thiểu không được lớn hơn nhiệt độ tối đa.',
    });
  }
  if (!isFiniteNumber(env.humidity) || env.humidity < 0 || env.humidity > 100) {
    errors.push({
      path: 'environment.humidity',
      message: 'Độ ẩm phải là số từ 0 đến 100 (%).',
    });
  }
  if (env.dust !== 'low' && env.dust !== 'medium' && env.dust !== 'high') {
    errors.push({ path: 'environment.dust', message: 'Mức bụi không hợp lệ.' });
  }
  if (
    env.water !== 'none' &&
    env.water !== 'splash' &&
    env.water !== 'spray' &&
    env.water !== 'submersion'
  ) {
    errors.push({ path: 'environment.water', message: 'Mức nước không hợp lệ.' });
  }
  for (const key of ['corrosive', 'vibration', 'explosionRisk'] as const) {
    if (typeof env[key] !== 'boolean') {
      errors.push({
        path: `environment.${key}`,
        message: `Trường ${key} phải là true hoặc false.`,
      });
    }
  }
}

function validateDevice(
  raw: unknown,
  index: number,
  errors: ValidationIssue[],
): Device | null {
  const path = `devices[${index}]`;
  if (!isRecord(raw)) {
    errors.push({ path, message: 'Thiết bị phải là một đối tượng.' });
    return null;
  }
  let ok = true;
  const missing = (field: string) => {
    errors.push({ path: `${path}.${field}`, message: `Thiếu trường ${field}.` });
    ok = false;
  };

  if (typeof raw.id !== 'string' || raw.id.trim() === '') missing('id');
  if (typeof raw.tag !== 'string' || raw.tag.trim() === '') {
    missing('tag');
  } else if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(raw.tag)) {
    errors.push({
      path: `${path}.tag`,
      message:
        'Tag chỉ được gồm chữ, số, dấu gạch dưới; bắt đầu bằng chữ hoặc dấu gạch dưới (ví dụ LS_LOW).',
    });
    ok = false;
  }
  if (typeof raw.name !== 'string' || raw.name.trim() === '') missing('name');
  if (!DEVICE_TYPES.includes(raw.type as DeviceType)) {
    errors.push({
      path: `${path}.type`,
      message: `Loại thiết bị không hợp lệ. Chọn một trong: ${DEVICE_TYPES.join(', ')}.`,
    });
    ok = false;
  }
  if (!SIGNALS.includes(raw.signal as SignalType)) {
    errors.push({
      path: `${path}.signal`,
      message: `Kiểu tín hiệu không hợp lệ. Chọn một trong: ${SIGNALS.join(', ')}.`,
    });
    ok = false;
  }
  if (typeof raw.failConsequence !== 'string') {
    errors.push({
      path: `${path}.failConsequence`,
      message: 'Cần mô tả hậu quả khi thiết bị hỏng (có thể để trống nhưng phải là chuỗi).',
    });
    ok = false;
  }

  const type = raw.type as DeviceType;
  const signal = raw.signal as SignalType;
  const isOutput = signal === 'DO' || signal === 'AO';
  const isInput = signal === 'DI' || signal === 'AI';

  if (DEVICE_TYPES.includes(type) && SIGNALS.includes(signal)) {
    if ((type === 'button' || type === 'estop') && signal !== 'DI') {
      errors.push({
        path: `${path}.signal`,
        message: 'Nút nhấn và nút dừng khẩn phải dùng tín hiệu DI.',
      });
      ok = false;
    }
    if (type === 'sensor' && !isInput) {
      errors.push({
        path: `${path}.signal`,
        message: 'Cảm biến phải dùng tín hiệu vào DI hoặc AI.',
      });
      ok = false;
    }
    if ((type === 'motor' || type === 'valve' || type === 'light') && !isOutput) {
      errors.push({
        path: `${path}.signal`,
        message: 'Động cơ, van và đèn phải dùng tín hiệu ra DO hoặc AO.',
      });
      ok = false;
    }
  }

  if (raw.measurement !== undefined) {
    if (!MEASUREMENTS.includes(raw.measurement as Measurement)) {
      errors.push({ path: `${path}.measurement`, message: 'Đại lượng đo không hợp lệ.' });
      ok = false;
    }
  }
  if (type === 'sensor' && raw.measurement === undefined) {
    errors.push({ path: `${path}.measurement`, message: 'Cảm biến cần chọn đại lượng đo.' });
    ok = false;
  }

  if (signal === 'AI' || signal === 'AO') {
    const range = raw.range;
    if (!isRecord(range)) {
      errors.push({ path: `${path}.range`, message: 'Tín hiệu AI/AO cần thang đo.' });
      ok = false;
    } else {
      if (!isFiniteNumber(range.min)) {
        errors.push({ path: `${path}.range.min`, message: 'Thang đo min phải là số.' });
        ok = false;
      }
      if (!isFiniteNumber(range.max)) {
        errors.push({ path: `${path}.range.max`, message: 'Thang đo max phải là số.' });
        ok = false;
      }
      if (isFiniteNumber(range.min) && isFiniteNumber(range.max) && range.min >= range.max) {
        errors.push({
          path: `${path}.range`,
          message: 'Thang đo phải có min nhỏ hơn max.',
        });
        ok = false;
      }
      if (typeof range.unit !== 'string' || range.unit.trim() === '') {
        errors.push({ path: `${path}.range.unit`, message: 'Thang đo cần đơn vị.' });
        ok = false;
      }
    }
  }

  if (raw.safeState !== undefined && typeof raw.safeState !== 'boolean') {
    errors.push({
      path: `${path}.safeState`,
      message: 'Trạng thái an toàn của DO phải là true hoặc false.',
    });
    ok = false;
  }
  if (raw.safeValue !== undefined && !isFiniteNumber(raw.safeValue)) {
    errors.push({
      path: `${path}.safeValue`,
      message: 'Giá trị an toàn của AO phải là số.',
    });
    ok = false;
  }

  if (raw.alarm !== undefined) {
    if (!validateAlarm(raw.alarm, `${path}.alarm`, errors)) ok = false;
  }

  if (!ok) return null;
  return raw as unknown as Device;
}

function validateAlarm(
  raw: unknown,
  path: string,
  errors: ValidationIssue[],
): boolean {
  if (!isRecord(raw)) {
    errors.push({ path, message: 'Cấu hình cảnh báo phải là một đối tượng.' });
    return false;
  }
  let ok = true;
  if (typeof raw.enabled !== 'boolean') {
    errors.push({ path: `${path}.enabled`, message: 'Trường enabled phải là true/false.' });
    ok = false;
  }
  if (raw.high !== undefined && !isFiniteNumber(raw.high)) {
    errors.push({ path: `${path}.high`, message: 'Ngưỡng cao phải là số.' });
    ok = false;
  }
  if (raw.low !== undefined && !isFiniteNumber(raw.low)) {
    errors.push({ path: `${path}.low`, message: 'Ngưỡng thấp phải là số.' });
    ok = false;
  }
  if (!isFiniteNumber(raw.deadband) || raw.deadband < 0) {
    errors.push({ path: `${path}.deadband`, message: 'Deadband phải là số không âm.' });
    ok = false;
  }
  if (!isFiniteNumber(raw.delaySec) || raw.delaySec < 0) {
    errors.push({ path: `${path}.delaySec`, message: 'Độ trễ phải là số không âm.' });
    ok = false;
  }
  if (!isFiniteNumber(raw.reactionSec) || raw.reactionSec < 0) {
    errors.push({
      path: `${path}.reactionSec`,
      message: 'Thời gian cần phản ứng phải là số không âm.',
    });
    ok = false;
  }
  if (!SEVERITIES.includes(raw.consequence as Severity)) {
    errors.push({
      path: `${path}.consequence`,
      message: `Mức hậu quả phải là một trong: ${SEVERITIES.join(', ')}.`,
    });
    ok = false;
  }
  if (typeof raw.consequenceText !== 'string') {
    errors.push({
      path: `${path}.consequenceText`,
      message: 'Cần mô tả hậu quả bằng lời.',
    });
    ok = false;
  }
  if (typeof raw.action !== 'string') {
    errors.push({ path: `${path}.action`, message: 'Cần thao tác cho người vận hành.' });
    ok = false;
  }
  return ok;
}

function validateCondition(
  raw: unknown,
  path: string,
  errors: ValidationIssue[],
  deviceByTag: Map<string, Device>,
  depth = 0,
): boolean {
  if (depth > 20) {
    errors.push({ path, message: 'Điều kiện lồng quá sâu (tối đa 20 lớp).' });
    return false;
  }
  if (!isRecord(raw)) {
    errors.push({ path, message: 'Điều kiện phải là một đối tượng.' });
    return false;
  }
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    errors.push({ path: `${path}.id`, message: 'Điều kiện cần id.' });
    return false;
  }
  const kind = raw.kind;
  if (kind === 'truth') {
    let ok = true;
    if (typeof raw.tag !== 'string') {
      errors.push({ path: `${path}.tag`, message: 'Thiếu tag thiết bị.' });
      ok = false;
    } else if (!deviceByTag.has(raw.tag.toLowerCase())) {
      errors.push({
        path: `${path}.tag`,
        message: `Điều kiện tham chiếu thiết bị không tồn tại: ${raw.tag}.`,
      });
      ok = false;
    }
    if (typeof raw.expected !== 'boolean') {
      errors.push({
        path: `${path}.expected`,
        message: 'Trạng thái mong đợi phải là true/false.',
      });
      ok = false;
    }
    return ok;
  }
  if (kind === 'compare') {
    let ok = true;
    const checkOperand = (operand: unknown, opPath: string): boolean => {
      if (!isRecord(operand)) {
        errors.push({ path: opPath, message: 'Toán hạng không hợp lệ.' });
        return false;
      }
      if (operand.kind === 'device') {
        if (typeof operand.tag !== 'string') {
          errors.push({ path: `${opPath}.tag`, message: 'Thiếu tag thiết bị.' });
          return false;
        }
        if (!deviceByTag.has(operand.tag.toLowerCase())) {
          errors.push({
            path: `${opPath}.tag`,
            message: `Tham chiếu thiết bị không tồn tại: ${operand.tag}.`,
          });
          return false;
        }
        return true;
      }
      if (operand.kind === 'const') {
        if (!isFiniteNumber(operand.value)) {
          errors.push({ path: `${opPath}.value`, message: 'Hằng số phải là số.' });
          return false;
        }
        return true;
      }
      errors.push({
        path: opPath,
        message: 'Toán hạng phải là thiết bị (device) hoặc hằng số (const).',
      });
      return false;
    };
    if (!checkOperand(raw.left, `${path}.left`)) ok = false;
    if (
      raw.op !== '>' &&
      raw.op !== '>=' &&
      raw.op !== '<' &&
      raw.op !== '<=' &&
      raw.op !== '==' &&
      raw.op !== '!='
    ) {
      errors.push({ path: `${path}.op`, message: 'Phép so sánh không hợp lệ.' });
      ok = false;
    }
    if (!checkOperand(raw.right, `${path}.right`)) ok = false;
    return ok;
  }
  if (kind === 'and' || kind === 'or') {
    if (!Array.isArray(raw.items) || raw.items.length === 0) {
      errors.push({
        path: `${path}.items`,
        message: 'Nhóm AND/OR cần ít nhất một điều kiện.',
      });
      return false;
    }
    let ok = true;
    raw.items.forEach((item, i) => {
      if (!validateCondition(item, `${path}.items[${i}]`, errors, deviceByTag, depth + 1)) {
        ok = false;
      }
    });
    return ok;
  }
  if (kind === 'not') {
    return validateCondition(raw.item, `${path}.item`, errors, deviceByTag, depth + 1);
  }
  errors.push({
    path: `${path}.kind`,
    message: 'Kiểu điều kiện phải là compare, truth, and, or hoặc not.',
  });
  return false;
}

function validateRule(
  raw: unknown,
  index: number,
  errors: ValidationIssue[],
  deviceByTag: Map<string, Device>,
): Rule | null {
  const path = `rules[${index}]`;
  if (!isRecord(raw)) {
    errors.push({ path, message: 'Luật phải là một đối tượng.' });
    return null;
  }
  let ok = true;
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    errors.push({ path: `${path}.id`, message: 'Thiếu id luật.' });
    ok = false;
  }
  if (typeof raw.name !== 'string') {
    errors.push({ path: `${path}.name`, message: 'Tên luật phải là chuỗi.' });
    ok = false;
  }
  if (!isNonNegativeInteger(raw.priority) || raw.priority > 999) {
    errors.push({
      path: `${path}.priority`,
      message: 'Độ ưu tiên phải là số nguyên từ 0 đến 999.',
    });
    ok = false;
  }
  if (!isNonNegativeInteger(raw.delayMs) || raw.delayMs > 86_400_000) {
    errors.push({
      path: `${path}.delayMs`,
      message: 'Thời gian trễ phải là số nguyên mili giây từ 0 đến 86400000.',
    });
    ok = false;
  }
  if (typeof raw.enabled !== 'boolean') {
    errors.push({ path: `${path}.enabled`, message: 'Trường enabled phải là true/false.' });
    ok = false;
  }
  if (!validateCondition(raw.condition, `${path}.condition`, errors, deviceByTag)) {
    ok = false;
  }

  if (!isRecord(raw.action)) {
    errors.push({ path: `${path}.action`, message: 'Thiếu hành động của luật.' });
    ok = false;
  } else {
    const tag = raw.action.tag;
    if (typeof tag !== 'string') {
      errors.push({ path: `${path}.action.tag`, message: 'Hành động cần tag thiết bị.' });
      ok = false;
    } else {
      const target = deviceByTag.get(tag.toLowerCase());
      if (!target) {
        errors.push({
          path: `${path}.action.tag`,
          message: `Thiết bị nhận lệnh không tồn tại: ${tag}.`,
        });
        ok = false;
      } else if (target.signal === 'DO') {
        if (typeof raw.action.value !== 'boolean') {
          errors.push({
            path: `${path}.action.value`,
            message: `Thiết bị ${target.tag} là DO nên giá trị phải là true/false.`,
          });
          ok = false;
        }
      } else if (target.signal === 'AO') {
        if (!isFiniteNumber(raw.action.value)) {
          errors.push({
            path: `${path}.action.value`,
            message: `Thiết bị ${target.tag} là AO nên giá trị phải là số.`,
          });
          ok = false;
        }
      } else {
        errors.push({
          path: `${path}.action.tag`,
          message: `Chỉ được ra lệnh cho đầu ra DO/AO, không ra lệnh cho ${target.tag} (${target.signal}).`,
        });
        ok = false;
      }
    }
  }

  if (!ok) return null;
  return raw as unknown as Rule;
}

/** Nhận cả file bọc { project: ... } lẫn file Project thuần. */
export function parseProjectJson(text: string): ValidationResult {
  let data: unknown;
  try {
    data = JSON.parse(text) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      errors: [{ path: 'JSON', message: `File không phải JSON hợp lệ: ${message}` }],
    };
  }
  if (isRecord(data) && 'project' in data) {
    return validateProject(data.project);
  }
  return validateProject(data);
}

export function serializeProject(project: Project): string {
  return JSON.stringify(
    {
      meta: {
        format: 'tu-dong-hoa-4-tab',
        schemaVersion: SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        disclaimer: DISCLAIMER,
      },
      project,
    },
    null,
    2,
  );
}

export function loadStoredProject(): { project: Project | null; error: string | null } {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return { project: null, error: 'Trình duyệt không cho phép truy cập localStorage.' };
  }
  if (!raw) return { project: null, error: null };
  const result = parseProjectJson(raw);
  if (!result.ok) {
    return {
      project: null,
      error:
        'Dữ liệu đã lưu bị lỗi nên chưa được tải. Chi tiết: ' +
        result.errors
          .slice(0, 5)
          .map((e) => `${e.path}: ${e.message}`)
          .join(' | '),
    };
  }
  return { project: result.project, error: null };
}

export function saveStoredProject(project: Project): { ok: boolean; error?: string } {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
    return { ok: true };
  } catch {
    return {
      ok: false,
      error:
        'Không lưu được vào localStorage (có thể đầy bộ nhớ hoặc trình duyệt chặn). Hãy xuất file JSON để giữ dữ liệu.',
    };
  }
}

export function removeStoredProject(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Không cần xử lý: người dùng vẫn có thể tải lại trang.
  }
}

export function describeErrors(errors: ValidationIssue[]): string {
  return errors
    .slice(0, 12)
    .map((e) => `• ${e.path}: ${e.message}`)
    .join('\n');
}

export function signalSummary(devices: Device[]): string {
  const counts: Record<string, number> = { DI: 0, DO: 0, AI: 0, AO: 0 };
  for (const d of devices) counts[d.signal] = (counts[d.signal] ?? 0) + 1;
  return SIGNALS.map((s) => `${s}: ${counts[s]}`).join(', ') + ` – ${listOfStrings(
    devices.map((d) => d.tag),
  )}`;
}

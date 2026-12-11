import { useMemo, useState } from 'react';
import type {
  Device,
  DeviceType,
  Measurement,
  SignalType,
} from '../types';
import { newId } from '../lib/project';
import { Term } from './Term';

interface Props {
  initial: Device | null;
  devices: Device[];
  onSave: (device: Device) => void;
  onCancel: () => void;
}

const TYPE_OPTIONS: Array<{ value: DeviceType; label: string }> = [
  { value: 'sensor', label: 'Cảm biến' },
  { value: 'button', label: 'Nút nhấn' },
  { value: 'estop', label: 'Dừng khẩn' },
  { value: 'motor', label: 'Động cơ' },
  { value: 'valve', label: 'Van' },
  { value: 'light', label: 'Đèn' },
];

const MEASUREMENT_OPTIONS: Array<{ value: Measurement; label: string }> = [
  { value: 'level', label: 'Mức (nước, vật liệu)' },
  { value: 'temperature', label: 'Nhiệt độ' },
  { value: 'pressure', label: 'Áp suất' },
  { value: 'presence', label: 'Phát hiện vật' },
  { value: 'gas', label: 'Khí' },
];

function signalsFor(type: DeviceType): SignalType[] {
  if (type === 'sensor') return ['DI', 'AI'];
  if (type === 'button' || type === 'estop') return ['DI'];
  return ['DO', 'AO'];
}

function blankDevice(): Device {
  return {
    id: newId('device'),
    tag: '',
    name: '',
    type: 'sensor',
    signal: 'DI',
    measurement: 'level',
    failConsequence: '',
  };
}

export function DeviceForm({ initial, devices, onSave, onCancel }: Props) {
  const [draft, setDraft] = useState<Device>(() =>
    initial ? { ...initial, range: initial.range ? { ...initial.range } : undefined } : blankDevice(),
  );
  const [errors, setErrors] = useState<string[]>([]);
  const allowedSignals = useMemo(() => signalsFor(draft.type), [draft.type]);

  const patch = (part: Partial<Device>) => setDraft((current) => ({ ...current, ...part }));

  const changeType = (type: DeviceType) => {
    const signals = signalsFor(type);
    let signal = draft.signal;
    if (!signals.includes(signal)) signal = signals[0];
    const next: Partial<Device> = { type, signal };
    if (type === 'sensor' && !draft.measurement) next.measurement = 'level';
    if (signal === 'AI' || signal === 'AO') {
      if (!draft.range) next.range = { min: 0, max: 100, unit: '' };
    }
    if (signal === 'DO') {
      next.safeState = draft.safeState ?? false;
    }
    if (signal === 'AO') {
      next.safeValue = draft.safeValue ?? draft.range?.min ?? 0;
    }
    patch(next);
  };

  const changeSignal = (signal: SignalType) => {
    const next: Partial<Device> = { signal };
    if (signal === 'AI' || signal === 'AO') {
      if (!draft.range) next.range = { min: 0, max: 100, unit: '' };
    }
    if (signal === 'DO') {
      next.safeState = draft.safeState ?? false;
    }
    if (signal === 'AO') {
      next.safeValue = draft.safeValue ?? draft.range?.min ?? 0;
    }
    patch(next);
  };

  const submit = () => {
    const list: string[] = [];
    const tag = draft.tag.trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(tag)) {
      list.push('Tag chỉ gồm chữ, số, gạch dưới; bắt đầu bằng chữ hoặc gạch dưới (ví dụ PUMP_1).');
    } else if (
      devices.some(
        (device) =>
          device.id !== draft.id && device.tag.toLowerCase() === tag.toLowerCase(),
      )
    ) {
      list.push(`Tag "${tag}" đã được dùng cho thiết bị khác.`);
    }
    if (draft.name.trim() === '') list.push('Cần nhập tên thiết bị.');
    if (draft.failConsequence.trim() === '') {
      list.push('Cần mô tả hậu quả khi thiết bị hỏng.');
    }
    if (draft.type === 'sensor' && !draft.measurement) {
      list.push('Cảm biến cần chọn đại lượng đo.');
    }
    if (draft.signal === 'AI' || draft.signal === 'AO') {
      if (!draft.range) {
        list.push('Tín hiệu AI/AO cần thang đo.');
      } else {
        if (!Number.isFinite(draft.range.min) || !Number.isFinite(draft.range.max)) {
          list.push('Thang đo phải là số.');
        } else if (draft.range.min >= draft.range.max) {
          list.push('Thang đo phải có min nhỏ hơn max.');
        }
        if (draft.range.unit.trim() === '') list.push('Thang đo cần đơn vị (ví dụ °C, %).');
      }
    }
    if (draft.signal === 'AO') {
      if (draft.safeValue === undefined || !Number.isFinite(draft.safeValue)) {
        list.push('Đầu ra AO cần giá trị an toàn.');
      } else if (
        draft.range &&
        (draft.safeValue < draft.range.min || draft.safeValue > draft.range.max)
      ) {
        list.push('Giá trị an toàn AO phải nằm trong thang đo.');
      }
    }
    if (draft.signal === 'DO' && draft.safeState === undefined) {
      list.push('Đầu ra DO cần trạng thái an toàn (BẬT hoặc TẮT).');
    }
    if (list.length > 0) {
      setErrors(list);
      return;
    }

    const device: Device = {
      id: draft.id,
      tag,
      name: draft.name.trim(),
      type: draft.type,
      signal: draft.signal,
      failConsequence: draft.failConsequence.trim(),
      ...(draft.type === 'sensor' && draft.measurement
        ? { measurement: draft.measurement }
        : {}),
      ...(draft.signal === 'AI' || draft.signal === 'AO'
        ? {
            range: {
              min: draft.range?.min ?? 0,
              max: draft.range?.max ?? 100,
              unit: draft.range?.unit.trim() ?? '',
            },
          }
        : {}),
      ...(draft.signal === 'DO' ? { safeState: draft.safeState ?? false } : {}),
      ...(draft.signal === 'AO'
        ? { safeValue: draft.safeValue ?? draft.range?.min ?? 0 }
        : {}),
      ...(draft.alarm ? { alarm: draft.alarm } : {}),
    };
    onSave(device);
  };

  return (
    <section className="card form-card" aria-label="Form thiết bị">
      <div className="card-head">
        <h2>{initial ? 'Sửa thiết bị' : 'Thêm thiết bị'}</h2>
        <p className="muted small">
          Tag là tên tín hiệu, không trùng. Đổi tag sẽ tự cập nhật các luật đang dùng tag đó.
        </p>
      </div>
      <div className="grid grid-3">
        <label className="field">
          <span>Tag</span>
          <input
            value={draft.tag}
            onChange={(e) => patch({ tag: e.target.value })}
            placeholder="PUMP_1"
            autoFocus
          />
        </label>
        <label className="field">
          <span>Tên thiết bị</span>
          <input
            value={draft.name}
            onChange={(e) => patch({ name: e.target.value })}
            placeholder="Bơm cấp nước"
          />
        </label>
        <label className="field">
          <span>Loại</span>
          <select
            value={draft.type}
            onChange={(e) => changeType(e.target.value as DeviceType)}
          >
            {TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Kiểu tín hiệu</span>
          <select
            value={draft.signal}
            onChange={(e) => changeSignal(e.target.value as SignalType)}
          >
            {allowedSignals.map((signal) => (
              <option key={signal} value={signal}>
                {signal}
              </option>
            ))}
          </select>
        </label>
        {draft.type === 'sensor' && (
          <label className="field">
            <span>Đại lượng đo</span>
            <select
              value={draft.measurement ?? 'level'}
              onChange={(e) =>
                patch({ measurement: e.target.value as Measurement })
              }
            >
              {MEASUREMENT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {draft.signal === 'DO' && (
          <label className="field">
            <span>Trạng thái an toàn (khi dừng khẩn)</span>
            <select
              value={draft.safeState === true ? 'true' : 'false'}
              onChange={(e) => patch({ safeState: e.target.value === 'true' })}
            >
              <option value="false">TẮT (khuyến nghị cho động cơ/van)</option>
              <option value="true">BẬT</option>
            </select>
          </label>
        )}
        {draft.signal === 'AO' && (
          <label className="field">
            <span>Giá trị an toàn (khi dừng khẩn)</span>
            <input
              type="number"
              value={draft.safeValue ?? 0}
              onChange={(e) => patch({ safeValue: Number(e.target.value) })}
            />
          </label>
        )}
      </div>

      {(draft.signal === 'AI' || draft.signal === 'AO') && (
        <div className="grid grid-3">
          <label className="field">
            <span>Thang đo nhỏ nhất</span>
            <input
              type="number"
              value={draft.range?.min ?? 0}
              onChange={(e) =>
                patch({
                  range: {
                    min: Number(e.target.value),
                    max: draft.range?.max ?? 100,
                    unit: draft.range?.unit ?? '',
                  },
                })
              }
            />
          </label>
          <label className="field">
            <span>Thang đo lớn nhất</span>
            <input
              type="number"
              value={draft.range?.max ?? 100}
              onChange={(e) =>
                patch({
                  range: {
                    min: draft.range?.min ?? 0,
                    max: Number(e.target.value),
                    unit: draft.range?.unit ?? '',
                  },
                })
              }
            />
          </label>
          <label className="field">
            <span>Đơn vị</span>
            <input
              value={draft.range?.unit ?? ''}
              onChange={(e) =>
                patch({
                  range: {
                    min: draft.range?.min ?? 0,
                    max: draft.range?.max ?? 100,
                    unit: e.target.value,
                  },
                })
              }
              placeholder="°C, %, bar…"
            />
          </label>
        </div>
      )}

      <label className="field">
        <span>Hậu quả khi thiết bị hỏng</span>
        <textarea
          rows={2}
          value={draft.failConsequence}
          onChange={(e) => patch({ failConsequence: e.target.value })}
          placeholder="Ví dụ: không phát hiện mức cao, bồn tràn."
        />
      </label>
      <p className="muted small">
        Đầu ra DO/AO cần trạng thái an toàn để <Term name="estop" /> đưa về khi có sự cố.
        Thiếu khai báo, DO mặc định TẮT và AO mặc định về giá trị nhỏ nhất của thang đo.
      </p>
      {draft.type === 'estop' && (
        <p className="muted small">
          Nút dừng khẩn dùng tiếp điểm thường đóng (NC): tín hiệu TRUE là bình thường,
          FALSE (nhấn nút hoặc đứt dây) là dừng khẩn. Mô phỏng, code ST và bộ kiểm lỗi
          dùng cùng quy ước này.
        </p>
      )}

      {errors.length > 0 && (
        <div className="inline-error" role="alert">
          {errors.map((error) => (
            <div key={error}>{error}</div>
          ))}
        </div>
      )}

      <div className="form-actions">
        <button type="button" className="btn btn-primary" onClick={submit}>
          Lưu thiết bị
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Hủy
        </button>
      </div>
    </section>
  );
}

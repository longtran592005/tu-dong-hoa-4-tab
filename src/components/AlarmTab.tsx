import { useMemo, useState } from 'react';
import type { AlarmConfig, Device, Project, Severity } from '../types';
import {
  alarmCsv,
  alarmPriority,
  buildAlarms,
  defaultAlarm,
  PRIORITY_LABEL,
  priorityExplanation,
  REACTION_BANDS,
  SEVERITY_LABEL,
  SEVERITY_ORDER,
  summarizeAlarms,
  type AlarmRow,
  type Priority,
} from '../lib/alarms';
import { downloadText, slugifyFilename } from '../lib/download';
import { Term } from './Term';
import { Disclaimer } from './Disclaimer';

interface Props {
  project: Project;
  onUpdateDevice: (device: Device) => void;
  onGoToSim: () => void;
}

function priorityChipClass(priority: Priority): string {
  if (priority === 1) return 'chip chip-high';
  if (priority === 2) return 'chip chip-medium';
  if (priority === 3) return 'chip chip-low';
  return 'chip';
}

function AlarmEditor({
  row,
  onSave,
  onCancel,
}: {
  row: AlarmRow;
  onSave: (config: AlarmConfig) => void;
  onCancel: () => void;
}) {
  const [config, setConfig] = useState<AlarmConfig>(() => ({ ...row.config }));
  const [errors, setErrors] = useState<string[]>([]);
  const isAnalog = row.device.signal === 'AI';

  const patch = (part: Partial<AlarmConfig>) =>
    setConfig((current) => ({ ...current, ...part }));

  const submit = () => {
    const list: string[] = [];
    if (!Number.isFinite(config.deadband) || config.deadband < 0) {
      list.push('Deadband phải là số không âm.');
    }
    if (!Number.isFinite(config.delaySec) || config.delaySec < 0) {
      list.push('Độ trễ phải là số không âm.');
    }
    if (!Number.isFinite(config.reactionSec) || config.reactionSec < 0) {
      list.push('Thời gian cần phản ứng phải là số không âm.');
    }
    if (config.consequenceText.trim() === '') list.push('Cần mô tả hậu quả.');
    if (config.action.trim() === '') list.push('Cần thao tác cho người vận hành.');
    if (isAnalog) {
      if (config.high === undefined && config.low === undefined) {
        list.push('Cảm biến tương tự cần ít nhất một ngưỡng cao hoặc thấp.');
      }
      if (
        config.high !== undefined &&
        config.low !== undefined &&
        config.high <= config.low
      ) {
        list.push('Ngưỡng cao phải lớn hơn ngưỡng thấp.');
      }
      const range = row.device.range;
      if (range) {
        if (config.high !== undefined && (config.high < range.min || config.high > range.max)) {
          list.push('Ngưỡng cao phải nằm trong thang đo.');
        }
        if (config.low !== undefined && (config.low < range.min || config.low > range.max)) {
          list.push('Ngưỡng thấp phải nằm trong thang đo.');
        }
      }
    }
    if (list.length > 0) {
      setErrors(list);
      return;
    }
    onSave({
      ...config,
      high: isAnalog ? config.high : undefined,
      low: isAnalog ? config.low : undefined,
      consequenceText: config.consequenceText.trim(),
      action: config.action.trim(),
    });
  };

  return (
    <div className="alarm-editor">
      <div className="grid grid-3">
        <label className="field">
          <span>Bật cảnh báo</span>
          <select
            value={config.enabled ? 'true' : 'false'}
            onChange={(e) => patch({ enabled: e.target.value === 'true' })}
          >
            <option value="true">Có</option>
            <option value="false">Không</option>
          </select>
        </label>
        {row.device.signal === 'AI' && (
          <>
            <label className="field">
              <span>Ngưỡng cao ({row.device.range?.unit})</span>
              <input
                type="number"
                value={config.high ?? ''}
                onChange={(e) =>
                  patch({ high: e.target.value === '' ? undefined : Number(e.target.value) })
                }
              />
            </label>
            <label className="field">
              <span>Ngưỡng thấp ({row.device.range?.unit})</span>
              <input
                type="number"
                value={config.low ?? ''}
                onChange={(e) =>
                  patch({ low: e.target.value === '' ? undefined : Number(e.target.value) })
                }
              />
            </label>
          </>
        )}
        <label className="field">
          <span>Deadband ({row.device.range?.unit ?? 'đơn vị'})</span>
          <input
            type="number"
            min={0}
            value={config.deadband}
            onChange={(e) => patch({ deadband: Number(e.target.value) })}
          />
        </label>
        <label className="field">
          <span>Độ trễ (giây)</span>
          <input
            type="number"
            min={0}
            value={config.delaySec}
            onChange={(e) => patch({ delaySec: Number(e.target.value) })}
          />
        </label>
        <label className="field">
          <span>Mức hậu quả</span>
          <select
            value={config.consequence}
            onChange={(e) => patch({ consequence: e.target.value as Severity })}
          >
            {SEVERITY_ORDER.map((severity) => (
              <option key={severity} value={severity}>
                {SEVERITY_LABEL[severity]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Thời gian cần phản ứng (giây)</span>
          <input
            type="number"
            min={0}
            value={config.reactionSec}
            onChange={(e) => patch({ reactionSec: Number(e.target.value) })}
          />
        </label>
      </div>
      <label className="field">
        <span>Hậu quả nếu bỏ qua cảnh báo</span>
        <textarea
          rows={2}
          value={config.consequenceText}
          onChange={(e) => patch({ consequenceText: e.target.value })}
        />
      </label>
      <label className="field">
        <span>Thao tác cho người vận hành</span>
        <textarea
          rows={2}
          value={config.action}
          onChange={(e) => patch({ action: e.target.value })}
        />
      </label>
      <p className="muted small">
        {priorityExplanation(config.consequence, config.reactionSec)} Mức ưu tiên được tính
        tự động từ ma trận, không cần nhập tay.
      </p>
      {errors.length > 0 && (
        <div className="inline-error" role="alert">
          {errors.map((error) => (
            <div key={error}>{error}</div>
          ))}
        </div>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn-primary" onClick={submit}>
          Lưu cảnh báo
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Hủy
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const defaults = defaultAlarm(row.device);
            if (defaults) setConfig({ ...defaults });
          }}
        >
          Tạo lại mặc định
        </button>
      </div>
    </div>
  );
}

export function AlarmTab({ project, onUpdateDevice, onGoToSim }: Props) {
  const [editingTag, setEditingTag] = useState<string | null>(null);
  const rows = useMemo(() => buildAlarms(project.devices), [project.devices]);
  const summary = useMemo(() => summarizeAlarms(rows), [rows]);
  const eligible = project.devices.filter(
    (device) => device.type === 'sensor' || device.type === 'estop',
  );

  const matrixCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of rows) {
      if (!row.config.enabled) continue;
      const bandIndex = REACTION_BANDS.findIndex(
        (band) => row.config.reactionSec <= band.maxSec,
      );
      const key = `${row.config.consequence}-${bandIndex === -1 ? REACTION_BANDS.length - 1 : bandIndex}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [rows]);

  if (eligible.length === 0) {
    return (
      <div className="tab-page">
        <div className="page-head">
          <div>
            <h1>Tab 4 · Cảnh báo</h1>
            <p className="muted">
              Sinh cảnh báo từ cảm biến và nút dừng khẩn của tab 2, tính ưu tiên bằng ma
              trận hậu quả × thời gian phản ứng.
            </p>
          </div>
        </div>
        <section className="card empty-state">
          <h2>Chưa có dữ liệu cảnh báo</h2>
          <p>
            Tab 4 đọc thiết bị từ tab 2. Hãy thêm ít nhất một cảm biến hoặc nút dừng khẩn
            để sinh cảnh báo.
          </p>
          <button type="button" className="btn btn-primary" onClick={onGoToSim}>
            Sang tab 2 · Máy ảo
          </button>
        </section>
        <Disclaimer />
      </div>
    );
  }

  return (
    <div className="tab-page">
      <div className="page-head">
        <div>
          <h1>Tab 4 · Cảnh báo</h1>
          <p className="muted">
            Sinh cảnh báo từ thiết bị tab 2 với tag, điều kiện, ngưỡng,{' '}
            <Term name="deadband" />, độ trễ, ưu tiên, hậu quả và thao tác. Ưu tiên tính
            từ ma trận hậu quả × thời gian cần phản ứng.
          </p>
        </div>
      </div>

      <div className="banner banner-info">
        Cách tiếp cận tham khảo ISA-18.2 (quản lý cảnh báo), nhưng web này{' '}
        <strong>không tuyên bố đạt chuẩn ISA-18.2</strong>. Cần rà soát và phê duyệt bởi
        kỹ sư vận hành.
      </div>

      <div className="stats">
        <div className="stat">
          <span className="stat-value">{summary.enabled}</span>
          <span className="stat-label">cảnh báo đang bật</span>
        </div>
        <div className="stat">
          <span className="stat-value">{summary.highCount}</span>
          <span className="stat-label">mức rất cao (1)</span>
        </div>
        <div className="stat">
          <span className="stat-value">{rows.length}</span>
          <span className="stat-label">thiết bị có cảnh báo</span>
        </div>
        <div className="stat">
          <span className="stat-value">{project.devices.length}</span>
          <span className="stat-label">thiết bị trong dự án</span>
        </div>
      </div>

      {summary.warning && (
        <div className="banner banner-danger" role="alert">
          <strong>Cảnh báo quá nhiều mức cao nhất.</strong> {summary.warningText}
        </div>
      )}

      <section className="card">
        <div className="card-head">
          <h2>Ma trận ưu tiên</h2>
          <p className="muted small">
            Hàng là mức hậu quả, cột là thời gian cần phản ứng. Ô ghi mức ưu tiên 1–4 và
            số cảnh báo hiện tại (trong ngoặc).
          </p>
        </div>
        <div className="table-wrap">
          <table className="matrix">
            <thead>
              <tr>
                <th>Hậu quả \ Phản ứng</th>
                {REACTION_BANDS.map((band) => (
                  <th key={band.label}>{band.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SEVERITY_ORDER.map((severity) => (
                <tr key={severity}>
                  <th>{SEVERITY_LABEL[severity]}</th>
                  {REACTION_BANDS.map((band, bandIndex) => {
                    const count = matrixCounts.get(`${severity}-${bandIndex}`) ?? 0;
                    const basePriority = alarmPriority(
                      severity,
                      bandIndex === 0 ? 1 : bandIndex === 1 ? 5 : bandIndex === 2 ? 30 : 120,
                    );
                    return (
                      <td
                        key={band.label}
                        className={`matrix-cell matrix-p${basePriority} ${
                          count > 0 ? 'matrix-used' : ''
                        }`}
                      >
                        <strong>{basePriority}</strong>
                        <span>{count > 0 ? `(${count})` : '—'}</span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="legend">
          <span><span className="chip chip-high">1</span> Rất cao</span>
          <span><span className="chip chip-medium">2</span> Cao</span>
          <span><span className="chip chip-low">3</span> Trung bình</span>
          <span><span className="chip">4</span> Thấp</span>
          <span className="muted small">
            Cảnh báo bị coi là quá nhiều khi mức 1 &gt; 20% hoặc &gt; 5 mục.
          </span>
        </div>
      </section>

      <section className="card">
        <div className="card-head row-between">
          <div>
            <h2>Danh sách cảnh báo</h2>
            <p className="muted small">
              Cảnh báo mặc định được sinh tự động từ thiết bị; có thể sửa tay từng mục.
              CSV chỉ gồm cảnh báo đang bật.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              downloadText(
                `${slugifyFilename(project.name)}-canh-bao.csv`,
                alarmCsv(rows),
                'text/csv;charset=utf-8',
              )
            }
          >
            Xuất CSV cảnh báo
          </button>
        </div>

        <div className="alarm-list">
          {rows.map((row) => (
            <article className="alarm-item" key={row.device.id}>
              <div className="alarm-head">
                <div className="alarm-title">
                  <code>{row.device.tag}</code>
                  <strong>{row.device.name}</strong>
                  <span className={priorityChipClass(row.priority)}>
                    Mức {row.priority} · {PRIORITY_LABEL[row.priority]}
                  </span>
                  {!row.config.enabled && <span className="chip">đang tắt</span>}
                  {row.isDefault && <span className="chip chip-warn">sinh tự động</span>}
                </div>
                <div className="control-row">
                  <button
                    type="button"
                    className="btn btn-tiny"
                    onClick={() =>
                      onUpdateDevice({
                        ...row.device,
                        alarm: { ...row.config, enabled: !row.config.enabled },
                      })
                    }
                  >
                    {row.config.enabled ? 'Tắt' : 'Bật'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-tiny"
                    onClick={() =>
                      setEditingTag(
                        editingTag === row.device.tag ? null : row.device.tag,
                      )
                    }
                  >
                    {editingTag === row.device.tag ? 'Đóng sửa' : 'Sửa'}
                  </button>
                </div>
              </div>

              <div className="alarm-grid">
                <div>
                  <span className="alarm-label">Điều kiện</span>
                  <span>{row.conditionText}</span>
                </div>
                <div>
                  <span className="alarm-label">Ngưỡng / deadband / trễ</span>
                  <span>{row.thresholdText}</span>
                </div>
                <div>
                  <span className="alarm-label">Thời gian phản ứng</span>
                  <span>{row.reactionText}</span>
                </div>
                <div>
                  <span className="alarm-label">Hậu quả</span>
                  <span>
                    {SEVERITY_LABEL[row.config.consequence]} – {row.config.consequenceText}
                  </span>
                </div>
                <div className="alarm-action">
                  <span className="alarm-label">Thao tác người vận hành</span>
                  <span>{row.config.action}</span>
                </div>
              </div>

              <p className="muted small">
                {priorityExplanation(row.config.consequence, row.config.reactionSec)}
              </p>

              {editingTag === row.device.tag && (
                <AlarmEditor
                  row={row}
                  onSave={(config) => {
                    onUpdateDevice({ ...row.device, alarm: config });
                    setEditingTag(null);
                  }}
                  onCancel={() => setEditingTag(null)}
                />
              )}
            </article>
          ))}
        </div>
      </section>

      <Disclaimer />
    </div>
  );
}

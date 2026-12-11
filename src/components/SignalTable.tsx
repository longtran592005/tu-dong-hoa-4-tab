import type { SignalRow } from '../lib/signals';

export function SignalTable({ rows }: { rows: SignalRow[] }) {
  if (rows.length === 0) {
    return <p className="muted">Chưa có thiết bị nên chưa có bảng tín hiệu.</p>;
  }
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Tag</th>
            <th>Tên</th>
            <th>Loại</th>
            <th>Tín hiệu</th>
            <th>Địa chỉ</th>
            <th>Thang đo</th>
            <th>An toàn</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.tag}>
              <td>
                <code>{row.tag}</code>
              </td>
              <td>{row.name}</td>
              <td>{row.type}</td>
              <td>
                <span className={`chip chip-${row.signal.toLowerCase()}`}>{row.signal}</span>
              </td>
              <td>
                <code>{row.address}</code>
              </td>
              <td>{row.range}</td>
              <td className={row.safe.includes('mặc định') ? 'muted' : ''}>
                {row.safe}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StateDiagram({ project }: { project: import('../types').Project }) {
  const outputs = project.devices.filter((d) => d.signal === 'DO');
  const estops = project.devices.filter((d) => d.type === 'estop');
  if (outputs.length === 0) {
    return <p className="muted">Chưa có đầu ra số (DO) để vẽ sơ đồ trạng thái.</p>;
  }
  return (
    <div className="state-diagrams">
      <div className="state-safety">
        <div className="state-node state-node-normal">Bình thường</div>
        <div className="state-arrow">
          nút dừng khẩn nhấn (NC mở) hoặc mất tín hiệu → chốt an toàn, mọi đầu ra về an toàn
        </div>
        <div className="state-node state-node-danger">Dừng khẩn đã chốt</div>
        <div className="state-arrow">
          bấm Reset khi tiếp điểm NC đã đóng lại và hết lỗi tín hiệu → quay lại quét bình thường
        </div>
      </div>
      {estops.length === 0 && (
        <p className="inline-error">Chưa có thiết bị dừng khẩn. Sơ đồ an toàn không đầy đủ.</p>
      )}
      {outputs.map((output) => {
        const rules = project.rules.filter(
          (rule) => rule.action.tag.toLowerCase() === output.tag.toLowerCase() && rule.enabled,
        );
        const onRules = rules.filter((rule) => rule.action.value === true);
        const offRules = rules.filter((rule) => rule.action.value === false);
        return (
          <div className="state-card" key={output.id}>
            <div className="state-card-head">
              <strong>{output.tag}</strong>
              <span className="muted small">{output.name}</span>
            </div>
            <div className="state-machine">
              <div className="state-node state-node-on">BẬT</div>
              <div className="state-edges">
                <div className="state-edge state-edge-right">
                  <span className="arrow">→</span>
                  <span>
                    <strong>về TẮT khi:</strong>{' '}
                    {offRules.length === 0
                      ? 'không có luật tắt (nguy hiểm)'
                      : offRules.map((rule) => rule.name).join('; ')}
                  </span>
                </div>
                <div className="state-edge state-edge-left">
                  <span className="arrow">←</span>
                  <span>
                    <strong>về BẬT khi:</strong>{' '}
                    {onRules.length === 0
                      ? 'không có luật bật'
                      : onRules.map((rule) => rule.name).join('; ')}
                  </span>
                </div>
              </div>
              <div className="state-node state-node-off">TẮT</div>
            </div>
            <p className="muted small">
              Đầu ra giữ trạng thái cũ nếu không có luật nào tác động. Dừng khẩn luôn
              thắng và đưa về trạng thái an toàn đã khai báo (hoặc mặc định TẮT/giá trị nhỏ nhất).
            </p>
          </div>
        );
      })}
    </div>
  );
}

import type { Project } from '../types';
import { DISCLAIMER } from '../types';
import { SAMPLE_PROJECTS } from '../data/samples';
import { Term } from './Term';
import { Disclaimer } from './Disclaimer';

interface Props {
  project: Project;
  onOpenSample: (sample: Project) => void;
  onGoTo: (tab: 'selector' | 'sim' | 'lint' | 'alarms') => void;
}

function summaryOf(project: Project): string {
  const sensors = project.devices.filter(
    (device) => device.type === 'sensor',
  ).length;
  return `${project.devices.length} thiết bị · ${sensors} cảm biến · ${project.rules.length} luật`;
}

export function HomeTab({ project, onOpenSample, onGoTo }: Props) {
  const hasEstop = project.devices.some((device) => device.type === 'estop');
  const hasOutputs = project.devices.some(
    (device) => device.signal === 'DO' || device.signal === 'AO',
  );

  return (
    <div className="tab-page">
      <section className="hero">
        <span className="hero-kicker">Học tự động hóa bằng cách làm thật</span>
        <h1>Web tự động hóa 4 tab</h1>
        <p>
          Nhập môi trường và mô tả máy, web sinh tài liệu chọn thiết bị, code{' '}
          <Term name="PLC" />, mô phỏng, báo cáo lỗi logic và danh sách cảnh báo. Mọi
          thuật ngữ đều có chú thích tiếng Việt đơn giản.
        </p>
        <div className="hero-badges">
          <span className="chip chip-ok">Không gọi AI</span>
          <span className="chip chip-ok">Chạy hoàn toàn trên trình duyệt</span>
          <span className="chip chip-ok">Cùng đầu vào → cùng đầu ra</span>
          <span className="chip chip-warn">Bản nháp để học</span>
        </div>
        <div className="banner banner-warn">{DISCLAIMER}</div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Hướng dẫn 3 bước</h2>
          <p className="muted small">Bắt đầu từ ví dụ có sẵn hoặc tự nhập dự án mới.</p>
        </div>
        <div className="steps">
          <div className="step">
            <span className="step-number">1</span>
            <span>
              <strong>Chọn thiết bị</strong>
              <span>
                Nhập môi trường, đại lượng cần đo. Xem 2–3 phương án cảm biến, mã{' '}
                <Term name="IP" />, vật liệu và lý do.
              </span>
            </span>
            <button type="button" className="step-go" onClick={() => onGoTo('selector')}>
              Mở tab 1 →
            </button>
          </div>
          <div className="step">
            <span className="step-number">2</span>
            <span>
              <strong>Dựng máy ảo</strong>
              <span>
                Thêm thiết bị, viết luật bằng form, chạy mô phỏng theo{' '}
                <Term name="scan" />. Sinh bảng tín hiệu, code <Term name="ST" />, sơ đồ
                trạng thái.
              </span>
            </span>
            <button type="button" className="step-go" onClick={() => onGoTo('sim')}>
              Mở tab 2 →
            </button>
          </div>
          <div className="step">
            <span className="step-number">3</span>
            <span>
              <strong>Kiểm lỗi & cảnh báo</strong>
              <span>
                Duyệt <Term name="stateSpace" /> để tìm lỗi logic; sinh cảnh báo và ưu
                tiên theo ma trận hậu quả × thời gian phản ứng.
              </span>
            </span>
            <button type="button" className="step-go" onClick={() => onGoTo('lint')}>
              Mở tab 3 →
            </button>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>3 dự án mẫu bấm là chạy</h2>
          <p className="muted small">
            Mở dự án mẫu sẽ thay dự án hiện tại. Dữ liệu được lưu tự động trong trình
            duyệt.
          </p>
        </div>
        <div className="sample-grid">
          {SAMPLE_PROJECTS.map((sample) => (
            <article className="sample-card" key={sample.id}>
              <h3>{sample.name}</h3>
              <p className="muted small">
                {sample.environment.location === 'indoor' ? 'Trong nhà' : 'Ngoài trời'} ·{' '}
                {sample.environment.tempMin}–{sample.environment.tempMax} °C ·{' '}
                {sample.environment.dust === 'low'
                  ? 'bụi thấp'
                  : sample.environment.dust === 'medium'
                    ? 'bụi trung bình'
                    : 'bụi cao'}
              </p>
              <p>{summaryOf(sample)}</p>
              <p className="sample-devices">
                {sample.devices
                  .slice(0, 5)
                  .map((device) => device.tag)
                  .join(' · ')}
                {sample.devices.length > 5 ? ' …' : ''}
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onOpenSample(sample)}
              >
                Mở dự án mẫu
              </button>
            </article>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card-head row-between">
          <div>
            <h2>Dự án hiện tại</h2>
            <p className="muted small">
              {project.name} · {summaryOf(project)}
            </p>
          </div>
          <span className="chip">{project.environment.location === 'indoor' ? 'Trong nhà' : 'Ngoài trời'}</span>
        </div>
        <div className="project-status">
          <span className={project.devices.length > 0 ? 'status-ok' : 'status-missing'}>
            {project.devices.length > 0 ? '✓ Có thiết bị' : '• Chưa có thiết bị'}
          </span>
          <span className={hasOutputs ? 'status-ok' : 'status-missing'}>
            {hasOutputs ? '✓ Có đầu ra' : '• Chưa có đầu ra DO/AO'}
          </span>
          <span className={hasEstop ? 'status-ok' : 'status-missing'}>
            {hasEstop ? '✓ Có dừng khẩn' : '• Chưa có dừng khẩn'}
          </span>
          <span className={project.rules.length > 0 ? 'status-ok' : 'status-missing'}>
            {project.rules.length > 0 ? '✓ Có luật' : '• Chưa có luật'}
          </span>
        </div>
        <div className="control-row">
          <button type="button" className="btn" onClick={() => onGoTo('selector')}>
            Tab 1 · Chọn thiết bị
          </button>
          <button type="button" className="btn" onClick={() => onGoTo('sim')}>
            Tab 2 · Máy ảo
          </button>
          <button type="button" className="btn" onClick={() => onGoTo('lint')}>
            Tab 3 · Kiểm lỗi
          </button>
          <button type="button" className="btn" onClick={() => onGoTo('alarms')}>
            Tab 4 · Cảnh báo
          </button>
        </div>
      </section>

      <Disclaimer />
    </div>
  );
}

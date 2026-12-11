import { useMemo, useState } from 'react';
import type { Environment, Measurement } from '../types';
import { evaluateSelector } from '../data/selectorRules';
import { EnvironmentForm } from './EnvironmentForm';
import { Disclaimer } from './Disclaimer';
import { Term } from './Term';

interface Props {
  environment: Environment;
  onChangeEnvironment: (environment: Environment) => void;
}

const MEASUREMENTS: Array<{ value: Measurement; label: string; hint: string }> = [
  { value: 'level', label: 'Mức', hint: 'mức nước, mức vật liệu trong bồn/silo' },
  { value: 'temperature', label: 'Nhiệt độ', hint: 'nhiệt độ không khí, chất lỏng, bề mặt' },
  { value: 'pressure', label: 'Áp suất', hint: 'áp suất đường ống, bồn, chênh áp lọc' },
  { value: 'presence', label: 'Phát hiện vật', hint: 'vật trên băng tải, vật cản, vị trí' },
  { value: 'gas', label: 'Khí', hint: 'khí dễ cháy hoặc khí độc' },
];

function SourceBadge({ source }: { source: { label: string; note: string; verified: boolean } }) {
  return (
    <div className="source">
      <span className={source.verified ? 'chip chip-ok' : 'chip chip-warn'}>
        {source.verified ? 'Đã kiểm chứng' : 'Chưa kiểm chứng'}
      </span>
      <span>{source.label}</span>
      <span className="muted small">{source.note}</span>
    </div>
  );
}

export function SelectorTab({ environment, onChangeEnvironment }: Props) {
  const [measurement, setMeasurement] = useState<Measurement>('level');
  const result = useMemo(
    () => evaluateSelector(environment, measurement),
    [environment, measurement],
  );

  return (
    <div className="tab-page">
      <div className="page-head">
        <div>
          <h1>Tab 1 · Chọn thiết bị</h1>
          <p className="muted">
            Nhập môi trường và đại lượng cần đo. Web đề xuất 2–3 phương án cảm biến, cấp
            bảo vệ <Term name="IP" /> tối thiểu, vật liệu vỏ, kiểu tín hiệu và lý do. Mọi
            luật nằm trong file dữ liệu riêng, không gọi AI.
          </p>
        </div>
      </div>

      <EnvironmentForm environment={environment} onChange={onChangeEnvironment} />

      <section className="card">
        <div className="card-head">
          <h2>Đại lượng cần đo</h2>
          <p className="muted small">Chọn một đại lượng để xem gợi ý.</p>
        </div>
        <div className="segmented">
          {MEASUREMENTS.map((item) => (
            <button
              key={item.value}
              type="button"
              className={measurement === item.value ? 'segmented-item active' : 'segmented-item'}
              onClick={() => setMeasurement(item.value)}
            >
              <strong>{item.label}</strong>
              <span>{item.hint}</span>
            </button>
          ))}
        </div>
      </section>

      {result.blocked ? (
        <section className="card blocked-card" role="alert">
          <h2>Không đề xuất thiết bị</h2>
          <p>{result.warning}</p>
          <div className="banner banner-danger">
            Nguy cơ cháy nổ cần kỹ sư chuyên môn, đánh giá phân vùng và thiết bị có chứng
            nhận phòng nổ. Web này không đủ điều kiện để chọn thiết bị cho môi trường đó.
          </div>
        </section>
      ) : (
        <>
          {result.warning && (
            <div className="banner banner-danger">{result.warning}</div>
          )}

          <div className="grid grid-2">
            <section className="card">
              <div className="card-head">
                <h2>Cấp bảo vệ tối thiểu: {result.ip.code}</h2>
                <p className="muted small">
                  Mã <Term name="IP" /> tham khảo theo bụi, nước và vị trí.
                </p>
              </div>
              <ul className="reasons">
                {result.ip.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
              <SourceBadge source={result.ip.source} />
            </section>

            <section className="card">
              <div className="card-head">
                <h2>Vật liệu vỏ gợi ý</h2>
                <p className="muted small">Chọn theo hóa chất, nước, nắng và rung.</p>
              </div>
              <p className="material-label">{result.material.label}</p>
              <ul className="reasons">
                {result.material.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
              <SourceBadge source={result.material.source} />
            </section>
          </div>

          <section className="card">
            <div className="card-head">
              <h2>Phương án cảm biến được chọn ({result.selected.length})</h2>
              <p className="muted small">
                Xếp theo điểm phù hợp với môi trường. Không có giá hay mã sản phẩm; cần
                đối chiếu datasheet thật.
              </p>
            </div>
            <div className="option-list">
              {result.selected.map(({ option, score, envNotes }, index) => (
                <article className="option-card" key={option.id}>
                  <div className="option-head">
                    <span className="option-rank">Phương án {index + 1}</span>
                    <span className="chip">{option.signalType}</span>
                    <span className="muted small">điểm phù hợp: {Math.round(score)}</span>
                  </div>
                  <h3>{option.label}</h3>
                  <p>{option.principle}</p>
                  <div className="option-cols">
                    <div>
                      <h4>Lý do chọn</h4>
                      <ul className="reasons">
                        {option.strengths.map((reason) => (
                          <li key={reason}>{reason}</li>
                        ))}
                        {envNotes.length === 0 && (
                          <li>Không có điểm trừ lớn theo môi trường đã nhập.</li>
                        )}
                        {envNotes.map((note) => (
                          <li key={note} className="warn-text">
                            {note}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h4>Cần lưu ý</h4>
                      <ul className="reasons">
                        {option.cautions.map((caution) => (
                          <li key={caution}>{caution}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <SourceBadge source={option.source} />
                </article>
              ))}
            </div>
          </section>

          {result.rejected.length > 0 && (
            <section className="card">
              <div className="card-head">
                <h2>Phương án không chọn</h2>
                <p className="muted small">
                  Vẫn có thể dùng nếu có lý do kỹ thuật khác; đây chỉ là so sánh tự động.
                </p>
              </div>
              <ul className="rejected-list">
                {result.rejected.map(({ option, reason, score }) => (
                  <li key={option.id}>
                    <strong>{option.label}</strong> — điểm {Math.round(score)}.
                    <span> Lý do loại: {reason}</span>
                    <SourceBadge source={option.source} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card">
            <div className="card-head">
              <h2>Nguồn tham khảo và giới hạn</h2>
              <p className="muted small">
                Không có nguồn nào được bịa. Nhãn “Chưa kiểm chứng” nghĩa là nội dung chưa
                được đối chiếu đầy đủ trong bản nháp này.
              </p>
            </div>
            <div className="source-list">
              {result.sources.map((source) => (
                <SourceBadge key={source.label} source={source} />
              ))}
            </div>
            <ul className="reasons">
              {result.generalNotes.map((note) => (
                <li key={note}>{note}</li>
              ))}
              <li>
                Nhiệt độ môi trường: {environment.tempMin}–{environment.tempMax} °C. Cần
                kiểm tra dải làm việc của thiết bị thật.
              </li>
            </ul>
          </section>
        </>
      )}

      <Disclaimer />
    </div>
  );
}

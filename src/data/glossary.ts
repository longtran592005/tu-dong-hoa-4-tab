export interface GlossaryEntry {
  term: string;
  short: string;
  definition: string;
}

export const GLOSSARY: Record<string, GlossaryEntry> = {
  PLC: {
    term: 'PLC',
    short: 'Bộ điều khiển lập trình',
    definition:
      'PLC là bộ điều khiển công nghiệp chạy chương trình logic lặp đi lặp lại để đọc cảm biến và điều khiển thiết bị. Trong web này, PLC được mô phỏng bằng phần mềm.',
  },
  DI: {
    term: 'DI',
    short: 'Đầu vào số',
    definition:
      'DI (Digital Input) là tín hiệu vào chỉ có hai trạng thái: bật hoặc tắt. Ví dụ: nút nhấn, phao báo mức, công tắc.',
  },
  DO: {
    term: 'DO',
    short: 'Đầu ra số',
    definition:
      'DO (Digital Output) là tín hiệu ra chỉ có hai trạng thái: bật hoặc tắt. Ví dụ: bật/tắt động cơ, van, đèn.',
  },
  AI: {
    term: 'AI',
    short: 'Đầu vào tương tự',
    definition:
      'AI (Analog Input) là tín hiệu vào có giá trị liên tục trong một thang đo. Ví dụ: nhiệt độ 0–100 °C, mức nước 0–100 %.',
  },
  AO: {
    term: 'AO',
    short: 'Đầu ra tương tự',
    definition:
      'AO (Analog Output) là tín hiệu ra có giá trị liên tục trong một thang đo. Ví dụ: điều khiển tốc độ quạt 0–100 %.',
  },
  IP: {
    term: 'IP',
    short: 'Cấp bảo vệ',
    definition:
      'IP là mã cấp bảo vệ vỏ thiết bị. Hai chữ số lần lượt nói về chống bụi và chống nước. Ví dụ IP65: kín bụi, chống tia nước. Mã càng cao thường càng kín nhưng không tự động phù hợp mọi môi trường.',
  },
  ST: {
    term: 'ST',
    short: 'Structured Text',
    definition:
      'ST (Structured Text) là ngôn ngữ lập trình dạng chữ theo tiêu chuẩn IEC 61131-3, dùng cho PLC. Code trong web là bản nháp để học, cần kỹ sư kiểm tra.',
  },
  estop: {
    term: 'Dừng khẩn',
    short: 'E-stop',
    definition:
      'Dừng khẩn là chức năng dừng ngay khi có nguy hiểm. Trong web, nút dừng khẩn dùng tiếp điểm thường đóng (NC): TRUE = mạch kín/bình thường, FALSE = nhấn hoặc đứt dây → dừng khẩn. Nhả nút không tự chạy lại. Trong đời thật, mạch dừng khẩn phải dùng phần cứng an toàn, không chỉ dựa vào phần mềm.',
  },
  deadband: {
    term: 'Deadband',
    short: 'Vùng chống nhiễu',
    definition:
      'Deadband là một vùng nhỏ quanh ngưỡng cảnh báo để tránh cảnh báo bật/tắt liên tục khi giá trị dao động sát ngưỡng.',
  },
  scan: {
    term: 'Chu kỳ quét',
    short: 'Scan cycle',
    definition:
      'Chu kỳ quét là một vòng lặp của PLC: đọc đầu vào, xử lý logic, ghi đầu ra. Web mô phỏng mỗi bước là 100 mili giây.',
  },
  tag: {
    term: 'Tag',
    short: 'Tên tín hiệu',
    definition:
      'Tag là tên ngắn và duy nhất của một thiết bị/tín hiệu, ví dụ LS_LOW, PUMP_1. Tag được dùng làm tên biến trong code ST.',
  },
  stateSpace: {
    term: 'Không gian trạng thái',
    short: 'State space',
    definition:
      'Không gian trạng thái là tập hợp mọi tổ hợp đầu vào có thể có. Web duyệt các tổ hợp này (có giới hạn) để tìm lỗi logic.',
  },
  latch: {
    term: 'Chốt trạng thái',
    short: 'Latch',
    definition:
      'Chốt trạng thái là giữ nguyên một trạng thái cho đến khi có lệnh thay đổi. Dừng khẩn trong web được chốt: nhả nút không tự chạy lại, phải bấm reset.',
  },
};

export const TERM_KEYS = Object.keys(GLOSSARY);
